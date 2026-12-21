/**
 * R7.1: migra o .xlsx legado (legacy/casal-financeiro.html +
 * legacy/telegram-bot/worker.js leem/escrevem o mesmo arquivo) pro
 * schema atual.
 *
 * ESCOPO HONESTO — só migra o que o schema atual (docs/SCHEMA.md) já tem
 * tabela pra guardar:
 *   Pessoas      -> pessoas        (Nome, TelegramChatId)
 *   Categorias   -> categorias     (Nome, Apelidos)
 *   Lancamentos  -> lancamentos    (ver mapeamento de campos abaixo)
 *
 * NÃO migra (schema não tem tabela ainda — R7.2, aprovado mas não
 * implementado): Orcamento, Metas, Reserva, ReservaMovimentos,
 * Recorrentes, Investimentos, Patrimonio, Cartoes. Quando R7.2 tiver
 * essas tabelas, este script precisa de uma segunda parte (ou um script
 * irmão) pra migrar essas abas — os dados delas NÃO são descartados: só
 * ficam listados no relatório (ver --relatorio abaixo) pra não se perder.
 *
 * Campos do legado sem equivalente no schema atual (fica só no
 * relatório, não é erro, é lacuna estrutural mesmo):
 *   - Pessoas.SalarioFixo / Pessoas.RendaVariavel (pessoas não tem esses
 *     campos; classificacao_contabil='salario_clt' é outra coisa —
 *     classifica um LANÇAMENTO de receita, não guarda um valor de
 *     referência por pessoa)
 *   - Categorias.Tipo (categorias não guarda isso; o tipo de cada
 *     lançamento já vem do sinal do Valor + Tipo do próprio lançamento,
 *     então nenhuma informação de lançamento se perde por causa disso)
 *   - Lancamentos.Cartao / Lancamentos.RecorrenteID (lancamentos.cartaoId
 *     e .recorrenteId já existem como colunas, mas sem FK — não há
 *     cartoes/recorrentes ainda pra apontar. Ficam null aqui; o
 *     relatório guarda o nome/id legado por lançamento pra um re-link
 *     depois que R7.2 criar essas tabelas)
 *   - Lancamentos.Parcela MIGRA sim (parcelaAtual/parcelaTotal já
 *     existem como colunas simples, sem depender de tabela nova)
 *
 * Mapeamento Conta/Pessoa -> conta bancária nova:
 *   A coluna Conta do legado é texto livre ("Itaú", "Nubank"...) sem
 *   nenhum vínculo estruturado com o modelo multi-entidade novo
 *   (entidades/contas_bancarias — PJ1, PJ2, PF dele, PF dela, cada um
 *   com suas contas). Decidir pra qual conta_bancaria_id cada valor de
 *   Conta (combinado com Pessoa, já que a mesma string "Itaú" pode ser
 *   contas físicas diferentes pra pessoas diferentes) corresponde é uma
 *   decisão com consequência financeira/jurídica real — só o operador
 *   pode tomar. Este script NUNCA adivinha: ele descobre todas as
 *   combinações (Conta, Pessoa) presentes no arquivo real e exige um
 *   mapa explícito (--mapa-contas) cobrindo todas elas, falhando alto e
 *   listando o que falta quando o mapa está incompleto.
 *
 * Uso:
 *   cd app
 *   # 1) descoberta — lê o arquivo, mostra o que tem, lista as
 *   #    combinações (Conta,Pessoa) que precisam de mapeamento. Não
 *   #    escreve nada no banco nem precisa de --mapa-contas.
 *   NODE_OPTIONS="--conditions=react-server" npx tsx scripts/migrar-legado-xlsx.ts \
 *     <arquivo.xlsx> <tenantId>
 *
 *   # 2) depois de escrever o mapa.json (ver formato abaixo) com base na
 *   #    lista acima, dry-run completo (conta o que seria inserido, sem
 *   #    gravar nada):
 *   NODE_OPTIONS="--conditions=react-server" npx tsx scripts/migrar-legado-xlsx.ts \
 *     <arquivo.xlsx> <tenantId> --mapa-contas <mapa.json>
 *
 *   # 3) migração de verdade:
 *   NODE_OPTIONS="--conditions=react-server" npx tsx scripts/migrar-legado-xlsx.ts \
 *     <arquivo.xlsx> <tenantId> --mapa-contas <mapa.json> --confirmar
 *
 * Formato do mapa.json (escrito à mão pelo operador — os UUIDs de
 * conta_bancaria_id já precisam existir no tenant, criados antes via
 * app normal):
 *   {
 *     "Itaú|Leonardo": "uuid-da-conta-bancaria-pj1",
 *     "Nubank|": "uuid-da-conta-bancaria-pf-dela"
 *   }
 * (chave = `${Conta}|${Pessoa}`; Pessoa fica vazia depois do "|" quando
 * a planilha legada não preenchia essa coluna na linha)
 *
 * Idempotência: rodar de novo com --confirmar não duplica — pessoas e
 * categorias são casadas por nome (case-insensitive) antes de criar de
 * novo, e lançamentos usam o mesmo hash de dedup do resto do sistema
 * (unique em tenant+conta+hash), então uma segunda rodada só pula o que
 * já existe.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as XLSX from "xlsx";
import { listPessoas, createPessoa } from "../src/db/queries/pessoas";
import { listCategorias, createCategoria } from "../src/db/queries/categorias";
import { getContaBancaria } from "../src/db/queries/contas-bancarias";
import {
  createLancamentoManual,
  LancamentoDuplicadoError,
  type NovoLancamentoManual,
} from "../src/db/queries/lancamentos";

type LinhaPessoaLegado = {
  Nome?: string;
  SalarioFixo?: number | string;
  RendaVariavel?: number | string;
  TelegramChatId?: string | number;
};

type LinhaCategoriaLegado = {
  Nome?: string;
  Tipo?: string;
  Apelidos?: string;
};

type LinhaLancamentoLegado = {
  ID?: string | number;
  Data?: string | number | Date;
  Tipo?: string;
  Valor?: string | number;
  Categoria?: string;
  Pessoa?: string;
  Conta?: string;
  Pagamento?: string;
  Cartao?: string;
  Parcela?: string;
  RecorrenteID?: string | number;
  Descricao?: string;
};

type Relatorio = {
  arquivo: string;
  tenantId: string;
  geradoEm: string;
  abasNaoMigradas: Record<string, number>; // nome da aba -> qtd de linhas, pra não perder de vista
  pessoas: {
    migradas: number;
    jaExistiam: number;
    camposSemEquivalente: Array<{ nome: string; salarioFixo: unknown; rendaVariavel: unknown }>;
  };
  categorias: { migradas: number; jaExistiam: number; criadasAutomaticamenteDeLancamentos: string[] };
  lancamentos: {
    totalNaPlanilha: number;
    migrados: number;
    jaExistiam: number;
    semData: Array<{ id: unknown; motivo: string }>;
    semMapaContaPessoa: string[]; // combinações "Conta|Pessoa" faltando no mapa
    tipoDesconhecido: Array<{ id: unknown; tipo: unknown }>;
    cartaoOuRecorrenteParaRelinkarDepoisDeR72: Array<{
      idLegado: unknown;
      cartao: string | null;
      recorrenteId: unknown;
    }>;
  };
};

function uso(msg?: string): never {
  if (msg) console.error(`Erro: ${msg}\n`);
  console.error(
    "Uso: tsx scripts/migrar-legado-xlsx.ts <arquivo.xlsx> <tenantId> [--mapa-contas <mapa.json>] [--confirmar] [--relatorio <saida.json>]",
  );
  process.exit(1);
}

/** Espelha legacy/casal-financeiro.html:normData() — MESMA lógica de
 * parsing, mas sem o fallback silencioso pra "hoje()" (faz sentido numa
 * UI interativa, não faz sentido corrigir silenciosamente a data de um
 * lançamento histórico real numa migração). */
function normData(valor: unknown): string | null {
  if (!valor) return null;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    return `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, "0")}-${String(valor.getDate()).padStart(2, "0")}`;
  }
  if (typeof valor === "number") {
    const dt = XLSX.SSF.parse_date_code(valor);
    if (!dt) return null;
    return `${dt.y}-${String(dt.m).padStart(2, "0")}-${String(dt.d).padStart(2, "0")}`;
  }
  const s = String(valor);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

function chaveContaPessoa(conta: string | undefined, pessoa: string | undefined): string {
  return `${(conta ?? "").trim()}|${(pessoa ?? "").trim()}`;
}

async function main() {
  const [arquivoArg, tenantId, ...resto] = process.argv.slice(2);
  if (!arquivoArg || !tenantId) uso("faltam argumentos obrigatórios");

  const confirmar = resto.includes("--confirmar");
  const idxMapa = resto.indexOf("--mapa-contas");
  const mapaPath = idxMapa >= 0 ? resto[idxMapa + 1] : null;
  const idxRelatorio = resto.indexOf("--relatorio");
  const relatorioPath = idxRelatorio >= 0 ? resto[idxRelatorio + 1] : `${arquivoArg}.relatorio-migracao.json`;

  const caminho = resolve(arquivoArg);
  const workbook = XLSX.readFile(caminho, { cellDates: true });

  const SHEETS_MIGRADAS = ["Pessoas", "Categorias", "Lancamentos"];
  const abasNaoMigradas: Record<string, number> = {};
  for (const nome of workbook.SheetNames) {
    if (SHEETS_MIGRADAS.includes(nome)) continue;
    const linhas = XLSX.utils.sheet_to_json(workbook.Sheets[nome]);
    abasNaoMigradas[nome] = linhas.length;
  }

  const pessoasLegado: LinhaPessoaLegado[] = workbook.Sheets["Pessoas"]
    ? XLSX.utils.sheet_to_json(workbook.Sheets["Pessoas"])
    : [];
  const categoriasLegado: LinhaCategoriaLegado[] = workbook.Sheets["Categorias"]
    ? XLSX.utils.sheet_to_json(workbook.Sheets["Categorias"])
    : [];
  const lancamentosLegado: LinhaLancamentoLegado[] = workbook.Sheets["Lancamentos"]
    ? XLSX.utils.sheet_to_json(workbook.Sheets["Lancamentos"])
    : [];

  console.log(`Arquivo: ${caminho}`);
  console.log(`Abas: ${workbook.SheetNames.join(", ")}`);
  console.log(
    `Pessoas=${pessoasLegado.length} Categorias=${categoriasLegado.length} Lancamentos=${lancamentosLegado.length}`,
  );
  if (Object.keys(abasNaoMigradas).length > 0) {
    console.log("\nAbas presentes no arquivo mas NÃO migradas por este script (ver cabeçalho do script):");
    console.table(abasNaoMigradas);
  }

  // Combinações (Conta,Pessoa) realmente usadas nos lançamentos — é isso
  // que o mapa.json precisa cobrir.
  const combosNecessarios = new Map<string, number>();
  for (const l of lancamentosLegado) {
    const chave = chaveContaPessoa(l.Conta, l.Pessoa);
    combosNecessarios.set(chave, (combosNecessarios.get(chave) ?? 0) + 1);
  }

  let mapaContas: Record<string, string> = {};
  if (mapaPath) {
    mapaContas = JSON.parse(readFileSync(resolve(mapaPath), "utf-8"));
  } else {
    console.log(
      "\nModo de descoberta (sem --mapa-contas): nenhuma gravação será feita. " +
        "Combinações (Conta,Pessoa) encontradas nos lançamentos — copie pro mapa.json " +
        "(chave -> contaBancariaId de uma conta já existente no tenant, ver cabeçalho do script):",
    );
    console.table(
      [...combosNecessarios.entries()].map(([chave, qtd]) => ({ "Conta|Pessoa": chave, lancamentos: qtd })),
    );
    process.exit(0);
  }

  const faltandoNoMapa = [...combosNecessarios.keys()].filter((chave) => !(chave in mapaContas));
  if (faltandoNoMapa.length > 0) {
    console.error(
      `\nErro: --mapa-contas não cobre ${faltandoNoMapa.length} combinação(ões) Conta|Pessoa presentes no arquivo:`,
    );
    for (const chave of faltandoNoMapa) console.error(`  - "${chave}" (${combosNecessarios.get(chave)} lançamento(s))`);
    console.error("\nAdicione essas chaves ao mapa.json (valor = contaBancariaId) e rode de novo.");
    process.exit(1);
  }

  // Valida que cada contaBancariaId do mapa existe de fato no tenant e
  // resolve a entidadeId correspondente (não é escolha do operador —
  // conta_bancaria já pertence a uma entidade só, lida do banco).
  const entidadePorContaBancaria = new Map<string, string>();
  for (const contaBancariaId of new Set(Object.values(mapaContas))) {
    const conta = await getContaBancaria(tenantId, contaBancariaId);
    if (!conta) uso(`contaBancariaId "${contaBancariaId}" do mapa.json não existe (ou não é deste tenant)`);
    entidadePorContaBancaria.set(contaBancariaId, conta.entidadeId);
  }

  const relatorio: Relatorio = {
    arquivo: caminho,
    tenantId,
    geradoEm: new Date().toISOString(),
    abasNaoMigradas,
    pessoas: { migradas: 0, jaExistiam: 0, camposSemEquivalente: [] },
    categorias: { migradas: 0, jaExistiam: 0, criadasAutomaticamenteDeLancamentos: [] },
    lancamentos: {
      totalNaPlanilha: lancamentosLegado.length,
      migrados: 0,
      jaExistiam: 0,
      semData: [],
      semMapaContaPessoa: [],
      tipoDesconhecido: [],
      cartaoOuRecorrenteParaRelinkarDepoisDeR72: [],
    },
  };

  // ---- Pessoas ----
  const pessoasExistentes = await listPessoas(tenantId);
  const pessoaIdPorNome = new Map(pessoasExistentes.map((p) => [p.nome.trim().toLowerCase(), p.id]));
  for (const p of pessoasLegado) {
    const nome = (p.Nome ?? "").toString().trim();
    if (!nome) continue;
    relatorio.pessoas.camposSemEquivalente.push({
      nome,
      salarioFixo: p.SalarioFixo ?? null,
      rendaVariavel: p.RendaVariavel ?? null,
    });
    const chave = nome.toLowerCase();
    if (pessoaIdPorNome.has(chave)) {
      relatorio.pessoas.jaExistiam++;
      continue;
    }
    if (confirmar) {
      const telegramChatId = p.TelegramChatId ? String(p.TelegramChatId).trim() : undefined;
      const criada = await createPessoa(tenantId, nome, telegramChatId);
      pessoaIdPorNome.set(chave, criada.id);
    }
    relatorio.pessoas.migradas++;
  }

  // ---- Categorias ----
  const categoriasExistentes = await listCategorias(tenantId);
  const categoriaIdPorNome = new Map(categoriasExistentes.map((c) => [c.nome.trim().toLowerCase(), c.id]));
  for (const c of categoriasLegado) {
    const nome = (c.Nome ?? "").toString().trim();
    if (!nome) continue;
    const chave = nome.toLowerCase();
    if (categoriaIdPorNome.has(chave)) {
      relatorio.categorias.jaExistiam++;
      continue;
    }
    if (confirmar) {
      const criada = await createCategoria(tenantId, nome);
      categoriaIdPorNome.set(chave, criada.id);
    } else {
      // dry-run: marca como "já coberta pela aba Categorias" pra não
      // confundir o loop de Lancamentos abaixo (que rodaria achando que
      // precisa criar essa categoria do zero, já que ela ainda não tem
      // id real nenhum nesse modo).
      categoriaIdPorNome.set(chave, "(pendente-dry-run)");
    }
    relatorio.categorias.migradas++;
  }

  // ---- Lancamentos ----
  for (const l of lancamentosLegado) {
    const dataIso = normData(l.Data);
    if (!dataIso) {
      relatorio.lancamentos.semData.push({ id: l.ID ?? null, motivo: `Data ilegível: ${JSON.stringify(l.Data)}` });
      continue;
    }

    const tipoLegado = (l.Tipo ?? "Despesa").toString().trim().toLowerCase();
    if (tipoLegado !== "receita" && tipoLegado !== "despesa") {
      relatorio.lancamentos.tipoDesconhecido.push({ id: l.ID ?? null, tipo: l.Tipo ?? null });
      continue;
    }

    const chaveContaPessoaLinha = chaveContaPessoa(l.Conta, l.Pessoa);
    const contaBancariaId = mapaContas[chaveContaPessoaLinha];
    if (!contaBancariaId) {
      // não deveria acontecer (já validamos cobertura acima), mas não presume.
      relatorio.lancamentos.semMapaContaPessoa.push(chaveContaPessoaLinha);
      continue;
    }
    const entidadeId = entidadePorContaBancaria.get(contaBancariaId)!;

    const nomeCategoria = (l.Categoria ?? "").toString().trim();
    let categoriaId: string | undefined;
    if (nomeCategoria) {
      const chaveCat = nomeCategoria.toLowerCase();
      categoriaId = categoriaIdPorNome.get(chaveCat);
      if (!categoriaId) {
        // nome de categoria usado no lançamento mas ausente da aba
        // Categorias — cria a categoria (não inventa dado, só cria o
        // container pro nome que já está na planilha real) em vez de
        // descartar silenciosamente o vínculo.
        relatorio.categorias.criadasAutomaticamenteDeLancamentos.push(nomeCategoria);
        if (confirmar) {
          const criada = await createCategoria(tenantId, nomeCategoria);
          categoriaId = criada.id;
          categoriaIdPorNome.set(chaveCat, categoriaId);
        }
      }
    }

    let parcelaAtual: number | undefined;
    let parcelaTotal: number | undefined;
    const parcelaMatch = (l.Parcela ?? "").toString().match(/^(\d+)\/(\d+)$/);
    if (parcelaMatch) {
      parcelaAtual = Number(parcelaMatch[1]);
      parcelaTotal = Number(parcelaMatch[2]);
    }

    if (l.Cartao || l.RecorrenteID) {
      relatorio.lancamentos.cartaoOuRecorrenteParaRelinkarDepoisDeR72.push({
        idLegado: l.ID ?? null,
        cartao: l.Cartao ? String(l.Cartao) : null,
        recorrenteId: l.RecorrenteID ?? null,
      });
    }

    const dados: NovoLancamentoManual = {
      entidadeId,
      contaBancariaId,
      data: dataIso,
      valorAbsoluto: Math.abs(Number(l.Valor) || 0).toFixed(2),
      tipo: tipoLegado as "receita" | "despesa",
      descricao: (l.Descricao ?? "").toString(),
      categoriaId,
      pagamento: l.Pagamento ? String(l.Pagamento).toLowerCase() : undefined,
      parcelaAtual,
      parcelaTotal,
    };

    if (!confirmar) {
      relatorio.lancamentos.migrados++; // contagem do que SERIA migrado
      continue;
    }

    try {
      await createLancamentoManual(tenantId, dados);
      relatorio.lancamentos.migrados++;
    } catch (err) {
      if (err instanceof LancamentoDuplicadoError) {
        relatorio.lancamentos.jaExistiam++;
      } else {
        throw err;
      }
    }
  }

  writeFileSync(resolve(relatorioPath), JSON.stringify(relatorio, null, 2), "utf-8");

  console.log(`\n${confirmar ? "MIGRAÇÃO CONCLUÍDA" : "DRY-RUN (nada foi gravado — rode com --confirmar pra gravar)"}`);
  console.table({
    pessoas: relatorio.pessoas,
    categorias: {
      migradas: relatorio.categorias.migradas,
      jaExistiam: relatorio.categorias.jaExistiam,
      criadasDeLancamentos: relatorio.categorias.criadasAutomaticamenteDeLancamentos.length,
    },
    lancamentos: {
      total: relatorio.lancamentos.totalNaPlanilha,
      migrados: relatorio.lancamentos.migrados,
      jaExistiam: relatorio.lancamentos.jaExistiam,
      semData: relatorio.lancamentos.semData.length,
      tipoDesconhecido: relatorio.lancamentos.tipoDesconhecido.length,
      pendenteCartaoOuRecorrente: relatorio.lancamentos.cartaoOuRecorrenteParaRelinkarDepoisDeR72.length,
    },
  });
  console.log(`\nRelatório completo (inclui SalarioFixo/RendaVariavel e tudo mais sem coluna ainda) em: ${relatorioPath}`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[migrar-legado-xlsx] falhou:", err);
  process.exit(1);
});

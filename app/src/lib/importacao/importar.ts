import "server-only";
import { createHash } from "node:crypto";
import { createImportacao, finalizarImportacao, getImportacaoPorHash } from "@/db/queries/importacoes";
import { createLancamentoImportado } from "@/db/queries/lancamentos";
import { findOrCreateContraparte } from "@/db/queries/contrapartes";

type RespostaParse = {
  banco_detectado: string | null;
  banco_nome: string | null;
  formato: string;
  periodo: { inicio: string | null; fim: string | null };
  saldos: { inicial: number | null; final: number | null };
  saldo_conferido: boolean;
  lancamentos: Array<{
    data: string;
    descricao_original: string;
    valor: number;
    contraparte: { nome: string; documento: string } | null;
    pagamento: string | null;
    hash_parcial: string;
  }>;
  nao_reconhecidas: unknown[];
};

type RespostaErro422 = { erro: string; banco_detectado: string | null; amostra: string[] };

export type ResultadoImportacao =
  | { sucesso: true; importados: number; duplicados: number; total: number }
  | { sucesso: false; erro: string; amostra: string[] }
  | { sucesso: false; erro: "arquivo_ja_importado" };

/**
 * R2.1/R2.5/R2.6: manda o arquivo pro microsserviço parser/ (fronteira
 * única definida em docs/API_CONTRACT.md), registra a importação em
 * `importacoes`, e grava cada lançamento com dedup real (hash_dedup).
 * Nunca decide classificação nem entidade além da que o usuário escolheu
 * pra conta bancária — isso é trabalho de R3/R4 depois.
 */
export async function importarArquivo(
  tenantId: string,
  dados: {
    entidadeId: string;
    contaBancariaId: string;
    arquivo: File;
    formato: "pdf" | "ofx" | "csv";
    bancoHint?: string;
  },
): Promise<ResultadoImportacao> {
  const parserUrl = process.env.PARSER_URL;
  if (!parserUrl) {
    throw new Error("PARSER_URL não configurada — ver app/.env.example");
  }

  const bytes = Buffer.from(await dados.arquivo.arrayBuffer());
  const arquivoHash = createHash("sha256").update(bytes).digest("hex");

  // checa ANTES de chamar o parser — evita reprocessar e, principalmente,
  // evita a violação de unique(tenant_id, conta_bancaria_id, arquivo_hash)
  // que acontecia aqui antes (achado rodando este fluxo contra um banco de
  // verdade: reimportar o mesmo arquivo duas vezes derrubava com 500).
  const jaImportado = await getImportacaoPorHash(tenantId, dados.contaBancariaId, arquivoHash);
  if (jaImportado) {
    return { sucesso: false, erro: "arquivo_ja_importado" };
  }

  const formData = new FormData();
  formData.append("arquivo", new Blob([bytes]), dados.arquivo.name);
  formData.append("formato", dados.formato);
  if (dados.bancoHint) formData.append("banco_hint", dados.bancoHint);

  const resposta = await fetch(`${parserUrl}/parse`, { method: "POST", body: formData });

  if (resposta.status === 422) {
    const corpo = (await resposta.json()) as RespostaErro422;
    return { sucesso: false, erro: corpo.erro, amostra: corpo.amostra };
  }
  if (!resposta.ok) {
    throw new Error(`Parser respondeu ${resposta.status} inesperado.`);
  }

  const corpo = (await resposta.json()) as RespostaParse;

  const importacao = await createImportacao(tenantId, {
    contaBancariaId: dados.contaBancariaId,
    arquivoNome: dados.arquivo.name,
    arquivoHash,
    formato: dados.formato,
    bancoDetectado: corpo.banco_detectado,
    periodoInicio: corpo.periodo.inicio,
    periodoFim: corpo.periodo.fim,
    saldoInicialLido: corpo.saldos.inicial,
    saldoFinalLido: corpo.saldos.final,
    saldoConferido: corpo.saldo_conferido,
  });

  let importados = 0;
  let duplicados = 0;

  for (const l of corpo.lancamentos) {
    const contraparte = l.contraparte
      ? await findOrCreateContraparte(tenantId, { nome: l.contraparte.nome, documento: l.contraparte.documento })
      : null;

    const criado = await createLancamentoImportado(tenantId, {
      entidadeId: dados.entidadeId,
      contaBancariaId: dados.contaBancariaId,
      importacaoId: importacao.id,
      data: l.data,
      valor: l.valor,
      descricaoOriginal: l.descricao_original,
      hashParcial: l.hash_parcial,
      contraparteId: contraparte?.id ?? null,
      pagamento: l.pagamento,
    });

    if (criado) importados++;
    else duplicados++;
  }

  await finalizarImportacao(tenantId, importacao.id, {
    qtdLida: corpo.lancamentos.length,
    qtdImportada: importados,
    qtdDuplicada: duplicados,
  });

  return { sucesso: true, importados, duplicados, total: corpo.lancamentos.length };
}

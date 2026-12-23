import "server-only";
import { and, desc, eq, gte, lte, or, isNull, lt } from "drizzle-orm";
import { withTenant } from "@/db/tenant";
import { lancamentos, contrapartes, type classificacaoContabil } from "@/db/schema";
import { hashDedup, hashParcial, valorEmCentavos } from "@/lib/dedup/normalizar";
import { LIMIAR_CONFIANCA } from "@/lib/classificacao/engine";
import { decifrarDocumento } from "@/lib/criptografia/documento";

/** Sinal vem de `tipo` (valor sempre chega positivo) + hash_dedup — usado
 * tanto por lançamento manual quanto por lançamento gerado de recorrente
 * (mesma regra de dedup nos dois, ver createLancamentoManual/
 * createLancamentoRecorrente). */
function valorComSinalEHash(
  contaBancariaId: string,
  data: string,
  valorAbsoluto: string,
  tipo: "receita" | "despesa",
  descricaoParaHash: string,
) {
  const valorComSinal = tipo === "despesa" ? -Math.abs(Number(valorAbsoluto)) : Math.abs(Number(valorAbsoluto));
  const parcial = hashParcial(data, valorEmCentavos(valorComSinal), descricaoParaHash);
  const hash = hashDedup(contaBancariaId, parcial);
  return { valorComSinal, hash };
}

/**
 * O driver postgres.js lança um PostgresError com `.code` de verdade, mas o
 * Drizzle 0.45 embrulha isso num DrizzleQueryError cujo `.code` próprio não
 * existe — o code real fica em `.cause.code` (confirmado rodando contra
 * Postgres real, não mock: ver scripts/migrar-legado-xlsx.ts). Checar só
 * `"code" in err` no erro de fora nunca bate, e a detecção de duplicata
 * (R2.5 e a UI de lançamento manual) cairia sempre no `throw err` do catch
 * em vez de tratar a duplicata — por isso olha os dois níveis.
 */
function eViolacaoDeUnicidade(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: string }).code ?? (err.cause as { code?: string } | undefined)?.code;
  return code === "23505";
}

export async function listLancamentos(tenantId: string, entidadeId?: string) {
  const condicoes = entidadeId
    ? and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.entidadeId, entidadeId))
    : eq(lancamentos.tenantId, tenantId);

  return withTenant(tenantId, (tx) => tx.select().from(lancamentos).where(condicoes).orderBy(desc(lancamentos.data)));
}

/** Lançamentos ainda não classificados (classificacao='nao_classificado'), com a
 * contraparte (se houver) pra alimentar o motor de regras (R3.2). */
export async function listParaClassificar(tenantId: string) {
  const linhas = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: lancamentos.id,
        entidadeId: lancamentos.entidadeId,
        valor: lancamentos.valor,
        descricaoOriginal: lancamentos.descricaoOriginal,
        contraparteDocumentoCifrado: contrapartes.documentoCifrado,
      })
      .from(lancamentos)
      .leftJoin(contrapartes, eq(lancamentos.contraparteId, contrapartes.id))
      .where(and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.classificacao, "nao_classificado"))),
  );
  return linhas.map(({ contraparteDocumentoCifrado, ...resto }) => ({
    ...resto,
    contraparteDocumento: contraparteDocumentoCifrado ? decifrarDocumento(contraparteDocumentoCifrado) : null,
  }));
}

/** Igual a listParaClassificar, mas pra UM lançamento específico, independente
 * da classificação atual — usado pra re-derivar qual regra o classificou
 * (ver lib/classificacao/aplicar.ts:confirmarComAprendizado). */
export async function getLancamentoParaClassificar(tenantId: string, lancamentoId: string) {
  const [lanc] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: lancamentos.id,
        entidadeId: lancamentos.entidadeId,
        valor: lancamentos.valor,
        descricaoOriginal: lancamentos.descricaoOriginal,
        contraparteDocumentoCifrado: contrapartes.documentoCifrado,
        classificacaoAtual: lancamentos.classificacao,
        categoriaIdAtual: lancamentos.categoriaId,
      })
      .from(lancamentos)
      .leftJoin(contrapartes, eq(lancamentos.contraparteId, contrapartes.id))
      .where(and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.id, lancamentoId)))
      .limit(1),
  );
  if (!lanc) return lanc;
  const { contraparteDocumentoCifrado, ...resto } = lanc;
  return {
    ...resto,
    contraparteDocumento: contraparteDocumentoCifrado ? decifrarDocumento(contraparteDocumentoCifrado) : null,
  };
}

export async function aplicarClassificacao(
  tenantId: string,
  lancamentoId: string,
  resultado: {
    classificacao: (typeof classificacaoContabil.enumValues)[number];
    categoriaId: string | null;
    confianca: number;
  },
) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(lancamentos)
      .set({
        classificacao: resultado.classificacao,
        categoriaId: resultado.categoriaId,
        confianca: resultado.confianca.toFixed(2),
        updatedAt: new Date(),
      })
      .where(and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.id, lancamentoId))),
  );
}

/** R3.4: fila de revisão — não classificado, ou classificado com confiança
 * abaixo do limiar, e que ninguém confirmou/corrigiu ainda (revisado=false). */
export async function listFilaRevisao(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(lancamentos)
      .where(
        and(
          eq(lancamentos.tenantId, tenantId),
          eq(lancamentos.revisado, false),
          or(
            eq(lancamentos.classificacao, "nao_classificado"),
            isNull(lancamentos.confianca),
            lt(lancamentos.confianca, LIMIAR_CONFIANCA.toFixed(2)),
          ),
        ),
      )
      .orderBy(desc(lancamentos.data)),
  );
}

export async function confirmarClassificacao(
  tenantId: string,
  lancamentoId: string,
  dados: { classificacao: (typeof classificacaoContabil.enumValues)[number]; categoriaId: string | null },
) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(lancamentos)
      .set({
        classificacao: dados.classificacao,
        categoriaId: dados.categoriaId,
        revisado: true,
        confianca: "1.00", // confirmado por humano = confiança máxima
        updatedAt: new Date(),
      })
      .where(and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.id, lancamentoId))),
  );
}

export type NovoLancamentoImportado = {
  entidadeId: string;
  contaBancariaId: string;
  importacaoId: string;
  data: string;
  valor: number; // já com sinal, como o parser devolve (ver docs/API_CONTRACT.md)
  descricaoOriginal: string;
  hashParcial: string; // calculado pelo parser — o app só compõe o hash final
  contraparteId: string | null;
  pagamento: string | null;
};

/** R2.1/R2.5: insere um lançamento vindo do parser (origem='pdf'). Mesma
 * regra de dedup que o manual, mas o hash_parcial já vem pronto do parser
 * em vez de ser recalculado aqui — ver docs/API_CONTRACT.md. */
export async function createLancamentoImportado(tenantId: string, dados: NovoLancamentoImportado) {
  const hash = hashDedup(dados.contaBancariaId, dados.hashParcial);
  try {
    const [criado] = await withTenant(tenantId, (tx) =>
      tx
        .insert(lancamentos)
        .values({
          tenantId,
          entidadeId: dados.entidadeId,
          contaBancariaId: dados.contaBancariaId,
          data: dados.data,
          dataCompetencia: dados.data,
          valor: dados.valor.toFixed(2),
          tipo: dados.valor >= 0 ? "receita" : "despesa",
          origem: "pdf",
          hashDedup: hash,
          descricao: dados.descricaoOriginal,
          descricaoOriginal: dados.descricaoOriginal,
          contraparteId: dados.contraparteId,
          pagamento: dados.pagamento,
          importacaoId: dados.importacaoId,
        })
        .returning(),
    );
    return criado;
  } catch (err: unknown) {
    if (eViolacaoDeUnicidade(err)) {
      return null; // duplicata — contador de qtd_duplicada no caller
    }
    throw err;
  }
}

export async function getLancamento(tenantId: string, lancamentoId: string) {
  const [lanc] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(lancamentos)
      .where(and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.id, lancamentoId)))
      .limit(1),
  );
  return lanc;
}

export type NovoLancamentoManual = {
  entidadeId: string;
  contaBancariaId: string;
  data: string; // ISO yyyy-mm-dd
  valorAbsoluto: string; // sempre positivo, o sinal vem de `tipo`
  tipo: "receita" | "despesa";
  descricao: string;
  categoriaId?: string;
  pagamento?: string;
  // parcela ("1/3" etc.) não depende de nenhuma tabela ainda inexistente
  // (diferente de cartaoId/recorrenteId, que ficam null até R7.2) — por
  // isso dá pra migrar isso já no R7.1 (ver scripts/migrar-legado-xlsx.ts).
  parcelaAtual?: number;
  parcelaTotal?: number;
};

export class LancamentoDuplicadoError extends Error {
  constructor() {
    super("Já existe um lançamento idêntico (mesma data, valor e descrição) nesta conta.");
    this.name = "LancamentoDuplicadoError";
  }
}

/**
 * Lançamento manual (origem='manual'). Calcula o mesmo hash_dedup que um
 * lançamento vindo do parser (R2.5) usando a mesma função normalizar(),
 * pra pegar duplicata mesmo entre os dois caminhos de entrada.
 */
export async function createLancamentoManual(tenantId: string, dados: NovoLancamentoManual) {
  const { valorComSinal, hash } = valorComSinalEHash(
    dados.contaBancariaId,
    dados.data,
    dados.valorAbsoluto,
    dados.tipo,
    dados.descricao,
  );

  try {
    const [criado] = await withTenant(tenantId, (tx) =>
      tx
        .insert(lancamentos)
        .values({
          tenantId,
          entidadeId: dados.entidadeId,
          contaBancariaId: dados.contaBancariaId,
          data: dados.data,
          dataCompetencia: dados.data,
          valor: valorComSinal.toFixed(2),
          tipo: dados.tipo,
          categoriaId: dados.categoriaId || null,
          origem: "manual",
          hashDedup: hash,
          descricao: dados.descricao,
          descricaoOriginal: dados.descricao,
          pagamento: dados.pagamento || null,
          parcelaAtual: dados.parcelaAtual ?? null,
          parcelaTotal: dados.parcelaTotal ?? null,
        })
        .returning(),
    );
    return criado;
  } catch (err: unknown) {
    if (eViolacaoDeUnicidade(err)) {
      throw new LancamentoDuplicadoError();
    }
    throw err;
  }
}

export type NovoLancamentoRecorrente = {
  entidadeId: string;
  contaBancariaId: string;
  recorrenteId: string;
  data: string; // ISO yyyy-mm-dd — dia já resolvido pelo chamador (ver gerar-lancamentos-recorrentes.ts)
  valorAbsoluto: string;
  tipo: "receita" | "despesa";
  descricao: string;
  categoriaId: string | null;
};

/**
 * R7.2: lançamento gerado automaticamente a partir de uma recorrente
 * (origem='recorrente'). Mesma regra de dedup das outras origens — se
 * app/scripts/gerar-lancamentos-recorrentes.ts rodar duas vezes no mesmo
 * mês, a segunda tentativa bate no hash_dedup e retorna null (a checagem
 * de "já existe lançamento desta recorrente neste mês" em
 * existeLancamentoRecorrenteNoMes já evita chegar aqui de novo, mas o
 * hash_dedup é a segunda camada de proteção, igual no resto do sistema).
 */
export async function createLancamentoRecorrente(tenantId: string, dados: NovoLancamentoRecorrente) {
  const { valorComSinal, hash } = valorComSinalEHash(
    dados.contaBancariaId,
    dados.data,
    dados.valorAbsoluto,
    dados.tipo,
    dados.descricao,
  );

  try {
    const [criado] = await withTenant(tenantId, (tx) =>
      tx
        .insert(lancamentos)
        .values({
          tenantId,
          entidadeId: dados.entidadeId,
          contaBancariaId: dados.contaBancariaId,
          data: dados.data,
          dataCompetencia: dados.data,
          valor: valorComSinal.toFixed(2),
          tipo: dados.tipo,
          categoriaId: dados.categoriaId,
          origem: "recorrente",
          recorrenteId: dados.recorrenteId,
          hashDedup: hash,
          descricao: dados.descricao,
          descricaoOriginal: dados.descricao,
        })
        .returning(),
    );
    return criado;
  } catch (err: unknown) {
    if (eViolacaoDeUnicidade(err)) {
      return null; // duplicata
    }
    throw err;
  }
}

/** true se já existe algum lançamento desta recorrente com `data` dentro
 * do mês/ano informado — usado pra não gerar duas vezes no mesmo mês
 * (idempotência de app/scripts/gerar-lancamentos-recorrentes.ts). */
export async function existeLancamentoRecorrenteNoMes(
  tenantId: string,
  recorrenteId: string,
  ano: number,
  mes: number, // 1-12
): Promise<boolean> {
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const ultimoDia = new Date(ano, mes, 0).getDate(); // dia 0 do mês seguinte = último dia deste mês
  const fim = `${ano}-${String(mes).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`;

  const [existente] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: lancamentos.id })
      .from(lancamentos)
      .where(
        and(
          eq(lancamentos.tenantId, tenantId),
          eq(lancamentos.recorrenteId, recorrenteId),
          gte(lancamentos.data, inicio),
          lte(lancamentos.data, fim),
        ),
      )
      .limit(1),
  );
  return !!existente;
}

export type NovoLancamentoBotTelegram = {
  entidadeId: string;
  contaBancariaId: string;
  data: string; // ISO yyyy-mm-dd — hoje, no fuso de quem roda o servidor
  valorAbsoluto: string;
  tipo: "receita" | "despesa";
  descricao: string; // o texto que a pessoa digitou no Telegram, igual ao legado
  categoriaId: string | null;
  pagamento: string | null;
};

/** R7.2: lançamento criado pelo bot do Telegram (origem='bot_telegram').
 * Mesma regra de dedup das outras origens. */
export async function createLancamentoBotTelegram(tenantId: string, dados: NovoLancamentoBotTelegram) {
  const { valorComSinal, hash } = valorComSinalEHash(
    dados.contaBancariaId,
    dados.data,
    dados.valorAbsoluto,
    dados.tipo,
    dados.descricao,
  );

  try {
    const [criado] = await withTenant(tenantId, (tx) =>
      tx
        .insert(lancamentos)
        .values({
          tenantId,
          entidadeId: dados.entidadeId,
          contaBancariaId: dados.contaBancariaId,
          data: dados.data,
          dataCompetencia: dados.data,
          valor: valorComSinal.toFixed(2),
          tipo: dados.tipo,
          categoriaId: dados.categoriaId,
          origem: "bot_telegram",
          hashDedup: hash,
          descricao: dados.descricao,
          descricaoOriginal: dados.descricao,
          pagamento: dados.pagamento,
        })
        .returning(),
    );
    return criado;
  } catch (err: unknown) {
    if (eViolacaoDeUnicidade(err)) {
      return null; // duplicata — mesma mensagem mandada 2x no mesmo dia pelo mesmo chat
    }
    throw err;
  }
}

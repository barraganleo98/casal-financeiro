import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { and, eq, isNull, or, inArray, desc } from "drizzle-orm";
import { withTenant } from "@/db/tenant";
import { conciliacoes, lancamentos, entidades, contrapartes } from "@/db/schema";
import {
  encontrarCandidatos,
  type CandidatoLado,
  type Candidato,
} from "@/lib/conciliacao/matching";

async function carregarLadosCandidatos(tenantId: string): Promise<CandidatoLado[]> {
  const linhas = await withTenant(tenantId, (tx) =>
    tx
      .select({
        lancamentoId: lancamentos.id,
        entidadeId: lancamentos.entidadeId,
        entidadeTipo: entidades.tipo,
        contaBancariaId: lancamentos.contaBancariaId,
        data: lancamentos.data,
        valor: lancamentos.valor,
        classificacao: lancamentos.classificacao,
        contraparteEntidadePropriaId: contrapartes.entidadePropriaId,
      })
      .from(lancamentos)
      .innerJoin(entidades, eq(lancamentos.entidadeId, entidades.id))
      .leftJoin(contrapartes, eq(lancamentos.contraparteId, contrapartes.id))
      .where(and(eq(lancamentos.tenantId, tenantId), isNull(lancamentos.transferenciaParId))),
  );

  return linhas;
}

/** Lançamentos já envolvidos numa conciliação sugerida ou confirmada — não
 * entram de novo na busca de candidatos, pra não duplicar sugestão, nem na
 * lista de órfãos (eles já acharam par, só falta confirmar). */
export async function idsJaEmConciliacaoAtiva(tenantId: string): Promise<Set<string>> {
  const ativas = await withTenant(tenantId, (tx) =>
    tx
      .select({
        saidaId: conciliacoes.lancamentoSaidaId,
        entradaId: conciliacoes.lancamentoEntradaId,
      })
      .from(conciliacoes)
      .where(
        and(
          eq(conciliacoes.tenantId, tenantId),
          or(eq(conciliacoes.status, "sugerida"), eq(conciliacoes.status, "confirmada")),
        ),
      ),
  );

  const ids = new Set<string>();
  for (const row of ativas) {
    ids.add(row.saidaId);
    ids.add(row.entradaId);
  }
  return ids;
}

/** R4.1: gera sugestões novas de conciliação. Idempotente — não duplica
 * sugestão pra um par já sugerido/confirmado (unique constraint cobre isso,
 * mas a gente já filtra antes pra não tentar). */
export async function gerarSugestoes(tenantId: string): Promise<number> {
  const [lados, jaAtivos] = await Promise.all([
    carregarLadosCandidatos(tenantId),
    idsJaEmConciliacaoAtiva(tenantId),
  ]);

  const disponiveis = lados.filter((l) => !jaAtivos.has(l.lancamentoId));
  const saidas = disponiveis.filter((l) => Number(l.valor) < 0);
  const entradas = disponiveis.filter((l) => Number(l.valor) > 0);

  const candidatos = encontrarCandidatos(saidas, entradas);

  let criadas = 0;
  for (const candidato of candidatos) {
    try {
      await withTenant(tenantId, (tx) =>
        tx.insert(conciliacoes).values({
          tenantId,
          lancamentoSaidaId: candidato.saida.lancamentoId,
          lancamentoEntradaId: candidato.entrada.lancamentoId,
          score: candidato.score.toFixed(2),
          natureza: candidato.natureza,
          status: "sugerida",
        }),
      );
      criadas++;
    } catch (err: unknown) {
      if (!(err instanceof Error && "code" in err && (err as { code?: string }).code === "23505")) {
        throw err;
      }
      // par já existia (corrida ou já sugerido antes) — ignora.
    }
  }
  return criadas;
}

export type ConciliacaoPendente = {
  id: string;
  score: string;
  natureza: Candidato["natureza"];
  saida: { id: string; data: string; valor: string; descricao: string | null; entidadeNome: string };
  entrada: { id: string; data: string; valor: string; descricao: string | null; entidadeNome: string };
};

const lancSaida = alias(lancamentos, "lanc_saida");
const lancEntrada = alias(lancamentos, "lanc_entrada");
const entidadeSaida = alias(entidades, "entidade_saida");
const entidadeEntrada = alias(entidades, "entidade_entrada");

export async function listConciliacoesPendentes(tenantId: string): Promise<ConciliacaoPendente[]> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: conciliacoes.id,
        score: conciliacoes.score,
        natureza: conciliacoes.natureza,
        saidaId: lancSaida.id,
        saidaData: lancSaida.data,
        saidaValor: lancSaida.valor,
        saidaDescricao: lancSaida.descricao,
        saidaEntidadeNome: entidadeSaida.nome,
        entradaId: lancEntrada.id,
        entradaData: lancEntrada.data,
        entradaValor: lancEntrada.valor,
        entradaDescricao: lancEntrada.descricao,
        entradaEntidadeNome: entidadeEntrada.nome,
      })
      .from(conciliacoes)
      .innerJoin(lancSaida, eq(lancSaida.id, conciliacoes.lancamentoSaidaId))
      .innerJoin(entidadeSaida, eq(entidadeSaida.id, lancSaida.entidadeId))
      .innerJoin(lancEntrada, eq(lancEntrada.id, conciliacoes.lancamentoEntradaId))
      .innerJoin(entidadeEntrada, eq(entidadeEntrada.id, lancEntrada.entidadeId))
      .where(and(eq(conciliacoes.tenantId, tenantId), eq(conciliacoes.status, "sugerida")))
      .orderBy(desc(conciliacoes.score)),
  );

  return rows.map((r) => ({
    id: r.id,
    score: r.score,
    natureza: r.natureza,
    saida: {
      id: r.saidaId,
      data: r.saidaData,
      valor: r.saidaValor,
      descricao: r.saidaDescricao,
      entidadeNome: r.saidaEntidadeNome,
    },
    entrada: {
      id: r.entradaId,
      data: r.entradaData,
      valor: r.entradaValor,
      descricao: r.entradaDescricao,
      entidadeNome: r.entradaEntidadeNome,
    },
  }));
}

export async function getConciliacao(tenantId: string, conciliacaoId: string) {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(conciliacoes)
      .where(and(eq(conciliacoes.tenantId, tenantId), eq(conciliacoes.id, conciliacaoId)))
      .limit(1),
  );
  return row;
}

/** R4.2/R4.3/R4.4: confirmar vincula os dois lançamentos (transferencia_par_id),
 * tira os dois de receita/despesa (tipo='transferencia') e usa a natureza pra
 * classificar os dois lados de forma consistente. */
export async function confirmarConciliacao(tenantId: string, conciliacaoId: string, usuarioId: string) {
  const conciliacao = await getConciliacao(tenantId, conciliacaoId);
  if (!conciliacao || conciliacao.status !== "sugerida") {
    throw new Error("Conciliação inválida ou já resolvida.");
  }

  const classificacaoFinal = NATUREZA_PARA_CLASSIFICACAO[conciliacao.natureza ?? ""] ?? "transferencia_interna";

  await withTenant(tenantId, async (tx) => {
    await tx
      .update(conciliacoes)
      .set({ status: "confirmada", confirmadoPor: usuarioId, confirmadoEm: new Date() })
      .where(eq(conciliacoes.id, conciliacaoId));

    await tx
      .update(lancamentos)
      .set({
        tipo: "transferencia",
        classificacao: classificacaoFinal,
        transferenciaParId: conciliacao.lancamentoEntradaId,
        updatedAt: new Date(),
      })
      .where(and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.id, conciliacao.lancamentoSaidaId)));

    await tx
      .update(lancamentos)
      .set({
        tipo: "transferencia",
        classificacao: classificacaoFinal,
        transferenciaParId: conciliacao.lancamentoSaidaId,
        updatedAt: new Date(),
      })
      .where(and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.id, conciliacao.lancamentoEntradaId)));
  });
}

const NATUREZA_PARA_CLASSIFICACAO: Record<string, (typeof lancamentos.$inferSelect)["classificacao"]> = {
  pj_para_pf_prolabore: "pro_labore",
  pj_para_pf_lucro: "distribuicao_lucro",
  pj_para_pf_mutuo: "mutuo_concedido",
  pf_para_pj_aporte: "aporte_socio",
  pf_para_pj_devolucao: "mutuo_devolucao",
};

export async function rejeitarConciliacao(tenantId: string, conciliacaoId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(conciliacoes)
      .set({ status: "rejeitada" })
      .where(and(eq(conciliacoes.tenantId, tenantId), eq(conciliacoes.id, conciliacaoId))),
  );
}

/** R4.5: "órfãos" — lançamentos com cara de transferência (PIX/TED/DOC) que
 * não acharam par nenhum (nem sugestão pendente, nem confirmada). Heurística
 * simples pra chamar atenção do usuário, não uma classificação automática. */
export async function listOrfaos(tenantId: string) {
  const [candidatos, jaAtivos] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select()
        .from(lancamentos)
        .where(
          and(
            eq(lancamentos.tenantId, tenantId),
            isNull(lancamentos.transferenciaParId),
            inArray(lancamentos.pagamento, ["pix", "ted", "doc"]),
          ),
        )
        .orderBy(desc(lancamentos.data))
        .limit(200),
    ),
    idsJaEmConciliacaoAtiva(tenantId),
  ]);

  return candidatos.filter((l) => !jaAtivos.has(l.id)).slice(0, 50);
}

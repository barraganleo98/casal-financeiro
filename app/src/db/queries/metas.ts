import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { metas, reservasEmergencia, reservaMovimentos, lancamentos } from "@/db/schema";
import { withTenant } from "@/db/tenant";

// ============================================================
// METAS (comuns — sem histórico, igual ao app legado)
// ============================================================

export async function listMetas(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx.select().from(metas).where(eq(metas.tenantId, tenantId)).orderBy(desc(metas.createdAt)),
  );
}

export async function getMeta(tenantId: string, metaId: string) {
  const [m] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(metas)
      .where(and(eq(metas.tenantId, tenantId), eq(metas.id, metaId)))
      .limit(1),
  );
  return m;
}

export type NovaMeta = {
  nome: string;
  valorAlvo: string;
  valorAtual?: string;
  prazo?: string;
};

export async function createMeta(tenantId: string, dados: NovaMeta) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(metas)
      .values({
        tenantId,
        nome: dados.nome,
        valorAlvo: dados.valorAlvo,
        valorAtual: dados.valorAtual || "0",
        prazo: dados.prazo || null,
      })
      .returning(),
  );
  return criada;
}

/** "Guardar" (delta > 0) ou "retirar" (delta < 0) — igual a ajustarMeta()
 * do app legado. Nunca deixa ficar negativo. */
export async function ajustarMeta(tenantId: string, metaId: string, delta: number) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(metas)
      .set({ valorAtual: sql`greatest(0, ${metas.valorAtual} + ${delta})` })
      .where(and(eq(metas.tenantId, tenantId), eq(metas.id, metaId))),
  );
}

export async function removerMeta(tenantId: string, metaId: string) {
  await withTenant(tenantId, (tx) =>
    tx.delete(metas).where(and(eq(metas.tenantId, tenantId), eq(metas.id, metaId))),
  );
}

// ============================================================
// RESERVA DE EMERGÊNCIA (com histórico de movimentos)
// ============================================================

export async function listReservas(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(reservasEmergencia)
      .where(eq(reservasEmergencia.tenantId, tenantId))
      .orderBy(desc(reservasEmergencia.createdAt)),
  );
}

export async function getReserva(tenantId: string, reservaId: string) {
  const [r] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(reservasEmergencia)
      .where(and(eq(reservasEmergencia.tenantId, tenantId), eq(reservasEmergencia.id, reservaId)))
      .limit(1),
  );
  return r;
}

export type NovaReserva = {
  nome: string;
  valorAlvo?: string;
  prazo?: string;
};

export async function createReserva(tenantId: string, dados: NovaReserva) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(reservasEmergencia)
      .values({
        tenantId,
        nome: dados.nome,
        valorAlvo: dados.valorAlvo || null,
        prazo: dados.prazo || null,
      })
      .returning(),
  );
  return criada;
}

export async function listMovimentosReserva(tenantId: string, reservaId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(reservaMovimentos)
      .where(and(eq(reservaMovimentos.tenantId, tenantId), eq(reservaMovimentos.reservaId, reservaId)))
      .orderBy(desc(reservaMovimentos.data)),
  );
}

/** Total guardado = soma(aportes) - soma(retiradas) — calculado a partir
 * dos movimentos, nunca guardado solto (ver cabeçalho da 0007). */
export async function totalReserva(tenantId: string, reservaId: string): Promise<number> {
  const [linha] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        total: sql<string>`coalesce(sum(case when ${reservaMovimentos.tipo} = 'retirada' then -${reservaMovimentos.valor} else ${reservaMovimentos.valor} end), 0)`,
      })
      .from(reservaMovimentos)
      .where(and(eq(reservaMovimentos.tenantId, tenantId), eq(reservaMovimentos.reservaId, reservaId))),
  );
  return Number(linha?.total ?? 0);
}

export type NovoMovimentoReserva = {
  reservaId: string;
  data: string;
  tipo: "aporte" | "retirada";
  valor: string;
  origem?: string;
  local?: string;
  pessoaId?: string;
  observacao?: string;
};

export async function createMovimentoReserva(tenantId: string, dados: NovoMovimentoReserva) {
  const [criado] = await withTenant(tenantId, (tx) =>
    tx
      .insert(reservaMovimentos)
      .values({
        tenantId,
        reservaId: dados.reservaId,
        data: dados.data,
        tipo: dados.tipo,
        valor: dados.valor,
        origem: dados.origem || null,
        local: dados.local || null,
        pessoaId: dados.pessoaId || null,
        observacao: dados.observacao || null,
      })
      .returning(),
  );
  return criado;
}

export async function removerMovimentoReserva(tenantId: string, movimentoId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .delete(reservaMovimentos)
      .where(and(eq(reservaMovimentos.tenantId, tenantId), eq(reservaMovimentos.id, movimentoId))),
  );
}

/** Média de despesas dos últimos `meses` meses fechados (não inclui o mês
 * corrente) — usada pro indicador "meses de despesas cobertos"
 * (reserva ÷ média), igual renderReserva() do app legado. Soma TODAS as
 * entidades do tenant: a reserva é um conceito do casal, não de uma
 * entidade/conta específica. */
export async function mediaDespesasMensais(tenantId: string, meses = 3): Promise<number> {
  const hoje = new Date();
  const inicioMesCorrente = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const inicioJanela = new Date(hoje.getFullYear(), hoje.getMonth() - meses, 1);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  const [linha] = await withTenant(tenantId, (tx) =>
    tx
      .select({ total: sql<string>`coalesce(sum(-${lancamentos.valor}), 0)` })
      .from(lancamentos)
      .where(
        and(
          eq(lancamentos.tenantId, tenantId),
          eq(lancamentos.tipo, "despesa"),
          gte(lancamentos.data, fmt(inicioJanela)),
          lt(lancamentos.data, fmt(inicioMesCorrente)),
        ),
      ),
  );
  return Number(linha?.total ?? 0) / meses;
}

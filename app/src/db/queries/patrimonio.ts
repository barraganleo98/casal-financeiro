import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { patrimonioItens, metas, reservaMovimentos, reservasEmergencia, recorrentes } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { mediaDespesasMensais } from "./metas";

export async function listPatrimonioItens(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(patrimonioItens)
      .where(eq(patrimonioItens.tenantId, tenantId))
      .orderBy(patrimonioItens.createdAt),
  );
}

export type NovoPatrimonioItem = {
  nome: string;
  tipo: "ativo" | "divida";
  valor: string;
};

export async function createPatrimonioItem(tenantId: string, dados: NovoPatrimonioItem) {
  const [criado] = await withTenant(tenantId, (tx) =>
    tx
      .insert(patrimonioItens)
      .values({ tenantId, nome: dados.nome, tipo: dados.tipo, valor: dados.valor })
      .returning(),
  );
  return criado;
}

export async function removerPatrimonioItem(tenantId: string, itemId: string) {
  await withTenant(tenantId, (tx) =>
    tx.delete(patrimonioItens).where(and(eq(patrimonioItens.tenantId, tenantId), eq(patrimonioItens.id, itemId))),
  );
}

export type ComposicaoPatrimonio = { nome: string; valor: number };

export type Patrimonio = {
  metasGuardado: number;
  reservaTotal: number;
  outrosAtivos: number;
  dividas: number;
  ativos: number;
  liquido: number;
  composicao: ComposicaoPatrimonio[];
};

/** Patrimônio líquido = investimentos (NÃO incluído — tabela ainda não
 * existe, ver cabeçalho de 0008) + reserva + metas guardadas + outros
 * ativos cadastrados aqui - dívidas. Mesma fórmula de renderPatrimonio()
 * do app legado, menos o componente de investimentos. */
export async function calcularPatrimonio(tenantId: string): Promise<Patrimonio> {
  const [metasLinha, reservaLinha, itens] = await withTenant(tenantId, (tx) =>
    Promise.all([
      tx
        .select({ total: sql<string>`coalesce(sum(${metas.valorAtual}), 0)` })
        .from(metas)
        .where(eq(metas.tenantId, tenantId)),
      tx
        .select({
          total: sql<string>`coalesce(sum(case when ${reservaMovimentos.tipo} = 'retirada' then -${reservaMovimentos.valor} else ${reservaMovimentos.valor} end), 0)`,
        })
        .from(reservaMovimentos)
        .innerJoin(reservasEmergencia, eq(reservaMovimentos.reservaId, reservasEmergencia.id))
        .where(eq(reservasEmergencia.tenantId, tenantId)),
      tx.select().from(patrimonioItens).where(eq(patrimonioItens.tenantId, tenantId)),
    ]),
  );

  const metasGuardado = Number(metasLinha[0]?.total ?? 0);
  const reservaTotal = Number(reservaLinha[0]?.total ?? 0);
  const outrosAtivos = itens.filter((i) => i.tipo === "ativo").reduce((s, i) => s + Number(i.valor), 0);
  const dividas = itens.filter((i) => i.tipo === "divida").reduce((s, i) => s + Number(i.valor), 0);
  const ativos = metasGuardado + reservaTotal + outrosAtivos;

  const composicao: ComposicaoPatrimonio[] = [
    { nome: "Reserva de emergência", valor: reservaTotal },
    { nome: "Metas", valor: metasGuardado },
    ...itens.filter((i) => i.tipo === "ativo").map((i) => ({ nome: i.nome, valor: Number(i.valor) })),
  ].filter((c) => c.valor > 0);

  return { metasGuardado, reservaTotal, outrosAtivos, dividas, ativos, liquido: ativos - dividas, composicao };
}

export type FluxoProjetado = {
  recorrenteReceita: number;
  recorrenteDespesa: number;
  mediaDespesas: number;
  liquidoMensal: number;
};

/** Fluxo de caixa projetado — ADAPTAÇÃO HONESTA do legado: a fórmula
 * original soma "renda fixa" (Pessoas.SalarioFixo/RendaVariavel), mas
 * esses campos não têm equivalente no schema atual (ver cabeçalho de
 * app/scripts/migrar-legado-xlsx.ts). Em vez de inventar um valor, este
 * cálculo usa só dado real já existente: recorrentes ativas (receita −
 * despesa) − média de despesas dos últimos 3 meses fechados. Sempre
 * menor do que a estimativa original teria sido (falta a renda fixa),
 * nunca maior — é honesto sobre o que falta, não finge que não falta. */
export async function fluxoCaixaProjetado(tenantId: string): Promise<FluxoProjetado> {
  const [recs, mediaDespesas] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx.select().from(recorrentes).where(and(eq(recorrentes.tenantId, tenantId), eq(recorrentes.ativo, true))),
    ),
    mediaDespesasMensais(tenantId),
  ]);

  const recorrenteReceita = recs.filter((r) => r.tipo === "receita").reduce((s, r) => s + Number(r.valor), 0);
  const recorrenteDespesa = recs.filter((r) => r.tipo === "despesa").reduce((s, r) => s + Number(r.valor), 0);

  return {
    recorrenteReceita,
    recorrenteDespesa,
    mediaDespesas,
    liquidoMensal: recorrenteReceita - recorrenteDespesa - mediaDespesas,
  };
}

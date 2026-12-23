import "server-only";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { withTenant } from "@/db/tenant";
import { lancamentos, entidades, contasBancarias, categorias } from "@/db/schema";

export async function listLancamentosParaRelatorio(tenantId: string, ano: number, entidadeId?: string) {
  const inicio = `${ano}-01-01`;
  const fim = `${ano}-12-31`;

  // competência (DRE) usa data_competencia com fallback pra data — ver
  // docs/SCHEMA.md ("data é caixa, data_competencia é competência").
  const competencia = sql<string>`coalesce(${lancamentos.dataCompetencia}, ${lancamentos.data})`;

  const condicoes = entidadeId
    ? and(
        eq(lancamentos.tenantId, tenantId),
        eq(lancamentos.entidadeId, entidadeId),
        gte(competencia, inicio),
        lte(competencia, fim),
      )
    : and(eq(lancamentos.tenantId, tenantId), gte(competencia, inicio), lte(competencia, fim));

  return withTenant(tenantId, (tx) =>
    tx
      .select({
        entidadeId: lancamentos.entidadeId,
        entidadeTipo: entidades.tipo,
        valor: lancamentos.valor,
        tipo: lancamentos.tipo,
        classificacao: lancamentos.classificacao,
        data: lancamentos.data,
      })
      .from(lancamentos)
      .innerJoin(entidades, eq(lancamentos.entidadeId, entidades.id))
      .where(condicoes),
  );
}

/** R5.7: versão com os campos legíveis que o export CSV precisa (não só os
 * ids que listLancamentosParaRelatorio devolve pras agregações puras). */
export async function listLancamentosParaRelatorioCompleto(tenantId: string, ano: number, entidadeId?: string) {
  const inicio = `${ano}-01-01`;
  const fim = `${ano}-12-31`;
  const competencia = sql<string>`coalesce(${lancamentos.dataCompetencia}, ${lancamentos.data})`;

  const condicoes = entidadeId
    ? and(
        eq(lancamentos.tenantId, tenantId),
        eq(lancamentos.entidadeId, entidadeId),
        gte(competencia, inicio),
        lte(competencia, fim),
      )
    : and(eq(lancamentos.tenantId, tenantId), gte(competencia, inicio), lte(competencia, fim));

  return withTenant(tenantId, (tx) =>
    tx
      .select({
        data: lancamentos.data,
        dataCompetencia: lancamentos.dataCompetencia,
        entidadeNome: entidades.nome,
        contaBancariaNome: contasBancarias.bancoNome,
        descricao: lancamentos.descricao,
        valor: lancamentos.valor,
        tipo: lancamentos.tipo,
        classificacao: lancamentos.classificacao,
        categoriaNome: categorias.nome,
        pagamento: lancamentos.pagamento,
      })
      .from(lancamentos)
      .innerJoin(entidades, eq(lancamentos.entidadeId, entidades.id))
      .innerJoin(contasBancarias, eq(lancamentos.contaBancariaId, contasBancarias.id))
      .leftJoin(categorias, eq(lancamentos.categoriaId, categorias.id))
      .where(condicoes)
      .orderBy(lancamentos.data),
  );
}

export async function getSaldoInicialTotal(tenantId: string, entidadeId?: string) {
  const condicoes = entidadeId
    ? and(eq(contasBancarias.tenantId, tenantId), eq(contasBancarias.entidadeId, entidadeId))
    : eq(contasBancarias.tenantId, tenantId);

  const contas = await withTenant(tenantId, (tx) =>
    tx.select({ saldoInicial: contasBancarias.saldoInicial }).from(contasBancarias).where(condicoes),
  );
  return contas.reduce((soma, c) => soma + Number(c.saldoInicial), 0);
}

export type SaldoSocio = {
  entidadeId: string;
  entidadeNome: string;
  pessoaId: string;
  pessoaNome: string;
  saldo: string;
};

/**
 * R5.5: conta_corrente_socios é uma VIEW (ver
 * supabase/migrations/0001_schema_inicial.sql:228-239), não uma tabela
 * Drizzle — consulta via SQL, como o comentário em db/schema.ts avisa. A
 * view só expõe tenant_id/entidade_id/pessoa_id/saldo; os nomes vêm de um
 * join aqui, não da view.
 */
export async function getContaCorrenteSocios(tenantId: string): Promise<SaldoSocio[]> {
  const resultado = await withTenant(tenantId, (tx) =>
    tx.execute<SaldoSocio>(
      sql`
        select
          ccs.entidade_id as "entidadeId", e.nome as "entidadeNome",
          ccs.pessoa_id as "pessoaId", p.nome as "pessoaNome", ccs.saldo
        from conta_corrente_socios ccs
        join entidades e on e.id = ccs.entidade_id
        join pessoas p on p.id = ccs.pessoa_id
        where ccs.tenant_id = ${tenantId}
      `,
    ),
  );
  return Array.from(resultado);
}

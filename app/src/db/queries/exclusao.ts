import "server-only";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/tenant";
import {
  tenants,
  usuarios,
  pessoas,
  entidades,
  contasBancarias,
  contrapartes,
  categorias,
  regrasClassificacao,
  importacoes,
  lancamentos,
  conciliacoes,
  logAcesso,
} from "@/db/schema";

/**
 * R6.6 (direito de exclusão, LGPD): apaga TODO o dado de um tenant.
 * Irreversível — só chamado por app/scripts/excluir-dados-tenant.ts, nunca
 * exposto como botão self-service na UI (ver docs/SEGURANCA.md pra por quê).
 *
 * Ordem respeita as FKs (filho antes do pai) — nenhuma tabela aqui tem
 * ON DELETE CASCADE na migration (supabase/migrations/0001_schema_inicial.sql),
 * então a ordem errada quebra com violação de FK em vez de apagar fora de
 * ordem silenciosamente.
 *
 * NÃO apaga a conta em auth.users (Supabase Auth) — isso é uma chamada
 * separada (supabase.auth.admin.deleteUser) com a service role key, fora
 * do escopo de uma transação Postgres comum; o script chamador documenta
 * esse passo manual.
 */
/** Contagem por tabela antes de excluir — dry-run pro operador conferir
 * antes de rodar excluirDadosTenant() de verdade (ver script chamador). */
export async function contarDadosTenant(tenantId: string) {
  return withTenant(tenantId, async (tx) => ({
    conciliacoes: (await tx.select().from(conciliacoes).where(eq(conciliacoes.tenantId, tenantId))).length,
    log_acesso: (await tx.select().from(logAcesso).where(eq(logAcesso.tenantId, tenantId))).length,
    lancamentos: (await tx.select().from(lancamentos).where(eq(lancamentos.tenantId, tenantId))).length,
    regras_classificacao: (
      await tx.select().from(regrasClassificacao).where(eq(regrasClassificacao.tenantId, tenantId))
    ).length,
    importacoes: (await tx.select().from(importacoes).where(eq(importacoes.tenantId, tenantId))).length,
    contrapartes: (await tx.select().from(contrapartes).where(eq(contrapartes.tenantId, tenantId))).length,
    contas_bancarias: (
      await tx.select().from(contasBancarias).where(eq(contasBancarias.tenantId, tenantId))
    ).length,
    categorias: (await tx.select().from(categorias).where(eq(categorias.tenantId, tenantId))).length,
    entidades: (await tx.select().from(entidades).where(eq(entidades.tenantId, tenantId))).length,
    pessoas: (await tx.select().from(pessoas).where(eq(pessoas.tenantId, tenantId))).length,
    usuarios: (await tx.select().from(usuarios).where(eq(usuarios.tenantId, tenantId))).length,
  }));
}

export async function excluirDadosTenant(tenantId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(conciliacoes).where(eq(conciliacoes.tenantId, tenantId));
    await tx.delete(logAcesso).where(eq(logAcesso.tenantId, tenantId));
    await tx.delete(lancamentos).where(eq(lancamentos.tenantId, tenantId));
    await tx.delete(regrasClassificacao).where(eq(regrasClassificacao.tenantId, tenantId));
    await tx.delete(importacoes).where(eq(importacoes.tenantId, tenantId));
    await tx.delete(contrapartes).where(eq(contrapartes.tenantId, tenantId));
    await tx.delete(contasBancarias).where(eq(contasBancarias.tenantId, tenantId));
    await tx.delete(categorias).where(eq(categorias.tenantId, tenantId));
    await tx.delete(entidades).where(eq(entidades.tenantId, tenantId));
    await tx.delete(pessoas).where(eq(pessoas.tenantId, tenantId));
    await tx.delete(usuarios).where(eq(usuarios.tenantId, tenantId));
    await tx.delete(tenants).where(eq(tenants.id, tenantId));
  });
}

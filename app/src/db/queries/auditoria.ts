import { lt } from "drizzle-orm";
import { dbManutencao } from "@/db/maintenance";
import { logAcesso } from "@/db/schema";

/**
 * R6.5: expurgo do log de acesso. Opera em TODOS os tenants de propósito —
 * é rotina operacional (ver app/scripts/expurgo-log-acesso.ts), não uma
 * ação de usuário, então não faz sentido escopar por tenantId. Por isso usa
 * `dbManutencao` (role app_maintenance, BYPASSRLS só em log_acesso — ver
 * supabase/migrations/0002_rls_defesa_primaria.sql) em vez de `withTenant`.
 * Só mexe em `log_acesso`: dado financeiro (lançamentos, importações etc.)
 * tem retenção legal e NUNCA é expurgado por aqui — ver docs/SEGURANCA.md.
 *
 * Sem "server-only": roda fora do request do Next, via scripts/ (CLI/cron).
 */
export async function expurgarLogAcessoAntesDe(cutoff: Date): Promise<number> {
  const apagados = await dbManutencao
    .delete(logAcesso)
    .where(lt(logAcesso.createdAt, cutoff))
    .returning({ id: logAcesso.id });
  return apagados.length;
}

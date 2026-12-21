import "server-only";
import { lt } from "drizzle-orm";
import { db } from "@/db";
import { logAcesso } from "@/db/schema";

/**
 * R6.5: expurgo do log de acesso. Opera em TODOS os tenants de propósito —
 * é rotina operacional (ver app/scripts/expurgo-log-acesso.ts), não uma
 * ação de usuário, então não faz sentido escopar por tenantId. Só mexe em
 * `log_acesso`: dado financeiro (lançamentos, importações etc.) tem
 * retenção legal e NUNCA é expurgado por aqui — ver docs/SEGURANCA.md.
 */
export async function expurgarLogAcessoAntesDe(cutoff: Date): Promise<number> {
  const apagados = await db
    .delete(logAcesso)
    .where(lt(logAcesso.createdAt, cutoff))
    .returning({ id: logAcesso.id });
  return apagados.length;
}

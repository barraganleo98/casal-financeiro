import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./index";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * R6.1: faz da RLS (supabase/migrations/0002_rls_defesa_primaria.sql) a
 * defesa PRIMÁRIA também na conexão direta via DATABASE_URL, não só no
 * caminho PostgREST. `SET LOCAL` só vale dentro da transação em que roda
 * — por isso toda query tenant-scoped passa a rodar dentro de uma dessas
 * duas funções em vez de usar `db` direto.
 *
 * Só funciona de verdade se DATABASE_URL conectar como `app_runtime` (não
 * `postgres`/superuser — superuser sempre bypassa RLS, policy nenhuma muda
 * isso). Ver cabeçalho da migration 0002.
 */
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return fn(tx);
  });
}

/** Bootstrap: a primeira query de cada request (achar o usuário logado)
 * ainda não sabe o tenant_id — só o id do usuário vindo da sessão
 * Supabase. Ver policy `self_lookup_app_guc` em 0002. */
export async function withUsuario<T>(usuarioId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.usuario_id', ${usuarioId}, true)`);
    return fn(tx);
  });
}

/** Bootstrap do bot do Telegram (R7.2): o webhook só recebe um chat_id —
 * ainda não sabe o tenant_id até achar qual pessoa é dona daquele chat.
 * Ver policy `telegram_lookup_app_guc` em 0005. */
export async function withTelegramChatId<T>(chatId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.telegram_chat_id', ${chatId}, true)`);
    return fn(tx);
  });
}

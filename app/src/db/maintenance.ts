import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Conexão separada pra rotinas operacionais que precisam operar entre
 * tenants (hoje, só o expurgo de log_acesso — R6.5) — nunca usada pelo
 * caminho de request do app (esse usa `withTenant`/`withUsuario` em
 * ./tenant.ts sobre o role app_runtime, que não bypassa RLS por tenant).
 *
 * Depois do retrofit de RLS (ver supabase/migrations/
 * 0002_rls_defesa_primaria.sql), essas rotinas rodam como o role
 * app_maintenance — tem BYPASSRLS mas só GRANT em log_acesso, então nem
 * um bug aqui vaza lançamentos/entidades/etc. de outro tenant.
 *
 * DATABASE_URL_MANUTENCAO fica de fora de DATABASE_URL de propósito —
 * sem ela configurada, cai pra DATABASE_URL (modo dev/validação, antes
 * da troca de role em produção estar feita).
 */
const connectionString = process.env.DATABASE_URL_MANUTENCAO || process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL_MANUTENCAO/DATABASE_URL não configurada — ver app/.env.example");
}

const client = postgres(connectionString);
export const dbManutencao = drizzle(client, { schema });

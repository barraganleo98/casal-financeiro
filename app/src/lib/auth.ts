import "server-only";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";

export type UsuarioAtual = {
  id: string;
  tenantId: string;
  email: string;
  nome: string;
  papel: string;
};

/**
 * Resolve o usuário logado (Supabase Auth) para o tenant dele na tabela
 * `usuarios`. É a ÚNICA fonte de tenantId usada pelas queries Drizzle —
 * a conexão do Drizzle usa DATABASE_URL direto (bypassa RLS), então o
 * isolamento multi-tenant depende de toda query filtrar por este tenantId.
 * Redireciona pra /login se não houver sessão.
 */
export async function requireUsuario(): Promise<UsuarioAtual> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [registro] = await db
    .select()
    .from(usuarios)
    .where(eq(usuarios.id, user.id))
    .limit(1);

  if (!registro) {
    throw new Error(
      `Usuário ${user.email} autenticado no Supabase Auth mas sem registro em ` +
        `"usuarios" — falta rodar o seed que liga auth.users ao tenant ` +
        `(ver supabase/seed.sql).`,
    );
  }

  return {
    id: registro.id,
    tenantId: registro.tenantId,
    email: registro.email,
    nome: registro.nome,
    papel: registro.papel,
  };
}

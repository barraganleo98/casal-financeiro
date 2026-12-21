import "server-only";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { usuarios } from "@/db/schema";
import { withUsuario } from "@/db/tenant";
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
 * `usuarios`. É a fonte de tenantId usada pelas queries Drizzle — toda
 * query tenant-scoped filtra por esse tenantId E roda dentro de
 * withTenant()/withUsuario() (R6.1), que seta app.tenant_id/app.usuario_id
 * pra RLS (supabase/migrations/0002_rls_defesa_primaria.sql) ser a defesa
 * primária, não só um filtro de aplicação. Redireciona pra /login se não
 * houver sessão.
 */
export async function requireUsuario(): Promise<UsuarioAtual> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [registro] = await withUsuario(user.id, (tx) =>
    tx.select().from(usuarios).where(eq(usuarios.id, user.id)).limit(1),
  );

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

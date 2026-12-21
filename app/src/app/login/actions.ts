"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { registrarAcesso } from "@/lib/auditoria/log";

export type LoginState = { erro?: string };

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") || "").trim();
  const senha = String(formData.get("senha") || "");

  if (!email || !senha) {
    return { erro: "Preencha email e senha." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });

  if (error) {
    return { erro: "Email ou senha inválidos." };
  }

  // R6.4: log de acesso. Busca o tenant direto (sem passar por
  // requireUsuario, que redirecionaria pra /login se algo der errado aqui).
  const [registro] = await db
    .select()
    .from(usuarios)
    .where(eq(usuarios.id, data.user.id))
    .limit(1);
  if (registro) {
    await registrarAcesso({
      tenantId: registro.tenantId,
      usuarioId: registro.id,
      acao: "login",
    });
  }

  redirect("/entidades");
}

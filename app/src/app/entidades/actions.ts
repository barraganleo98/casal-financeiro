"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { createPessoa, getPessoa, configurarBotPessoa } from "@/db/queries/pessoas";
import { createEntidade, getEntidade } from "@/db/queries/entidades";
import { createContaBancaria, getContaBancaria } from "@/db/queries/contas-bancarias";
import { tipoEntidade } from "@/db/schema";

export async function criarPessoaAction(formData: FormData) {
  const usuario = await requireUsuario();
  const nome = String(formData.get("nome") || "").trim();
  if (!nome) return;
  await createPessoa(usuario.tenantId, nome);
  revalidatePath("/entidades");
}

export async function criarEntidadeAction(formData: FormData) {
  const usuario = await requireUsuario();
  const nome = String(formData.get("nome") || "").trim();
  const tipo = String(formData.get("tipo") || "");
  const documento = String(formData.get("documento") || "").replace(/\D/g, "");
  const pessoaId = String(formData.get("pessoaId") || "");
  const regimeTributario = String(formData.get("regimeTributario") || "");

  if (!nome || !tipoEntidade.enumValues.includes(tipo as "PJ" | "PF")) return;

  // mesma checagem de posse que em contas bancárias: pessoaId também é
  // PK global, não escopada por tenant.
  if (pessoaId && !(await getPessoa(usuario.tenantId, pessoaId))) return;

  await createEntidade(usuario.tenantId, {
    nome,
    tipo: tipo as "PJ" | "PF",
    documento: documento || undefined,
    pessoaId: pessoaId || undefined,
    regimeTributario: regimeTributario || undefined,
  });
  revalidatePath("/entidades");
}

export async function criarContaBancariaAction(formData: FormData) {
  const usuario = await requireUsuario();
  const entidadeId = String(formData.get("entidadeId") || "");
  const bancoNome = String(formData.get("bancoNome") || "").trim();
  const saldoInicial = String(formData.get("saldoInicial") || "0").replace(",", ".");

  if (!entidadeId || !bancoNome) return;

  // entidades.id não é único por tenant (é PK global), então sem esta
  // checagem um entidadeId de outro tenant criaria uma conta bancária
  // "vazada" sob este tenant — ver R6.1 (isolamento multi-tenant).
  const entidade = await getEntidade(usuario.tenantId, entidadeId);
  if (!entidade) return;

  await createContaBancaria(usuario.tenantId, {
    entidadeId,
    bancoNome,
    saldoInicial,
  });
  revalidatePath("/entidades");
}

/** R7.2: configura o chat do Telegram + a entidade/conta padrão pra
 * lançamento via bot (ver app/src/app/api/telegram-webhook) — nunca
 * adivinhado, sempre explícito aqui. */
export async function configurarBotPessoaAction(formData: FormData) {
  const usuario = await requireUsuario();
  const pessoaId = String(formData.get("pessoaId") || "");
  const telegramChatId = String(formData.get("telegramChatId") || "").trim();
  const entidadePadraoId = String(formData.get("entidadePadraoId") || "");
  const contaBancariaPadraoId = String(formData.get("contaBancariaPadraoId") || "");

  if (!pessoaId || !(await getPessoa(usuario.tenantId, pessoaId))) return;

  if (entidadePadraoId && !(await getEntidade(usuario.tenantId, entidadePadraoId))) return;

  if (contaBancariaPadraoId) {
    const conta = await getContaBancaria(usuario.tenantId, contaBancariaPadraoId);
    if (!conta || (entidadePadraoId && conta.entidadeId !== entidadePadraoId)) return;
  }

  await configurarBotPessoa(usuario.tenantId, pessoaId, {
    telegramChatId: telegramChatId || null,
    entidadePadraoId: entidadePadraoId || null,
    contaBancariaPadraoId: contaBancariaPadraoId || null,
  });
  revalidatePath("/entidades");
}

export async function signOutAction() {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  await supabase.auth.signOut();
  const { redirect } = await import("next/navigation");
  redirect("/login");
}

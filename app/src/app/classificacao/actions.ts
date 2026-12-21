"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { aplicarRegrasEmLote, confirmarComAprendizado } from "@/lib/classificacao/aplicar";
import { migrarApelidosComoRegras } from "@/db/queries/regras-classificacao";
import { getCategoria } from "@/db/queries/categorias";
import { classificacaoContabil } from "@/db/schema";
import { registrarAcesso } from "@/lib/auditoria/log";

export async function aplicarRegrasAction() {
  const usuario = await requireUsuario();
  await aplicarRegrasEmLote(usuario.tenantId);
  revalidatePath("/classificacao");
}

export async function migrarApelidosAction() {
  const usuario = await requireUsuario();
  await migrarApelidosComoRegras(usuario.tenantId);
  revalidatePath("/classificacao");
}

export async function confirmarClassificacaoAction(formData: FormData) {
  const usuario = await requireUsuario();
  const lancamentoId = String(formData.get("lancamentoId") || "");
  const classificacao = String(formData.get("classificacao") || "");
  const categoriaId = String(formData.get("categoriaId") || "");

  if (!lancamentoId) return;
  if (!classificacaoContabil.enumValues.includes(classificacao as (typeof classificacaoContabil.enumValues)[number])) {
    return;
  }
  if (categoriaId && !(await getCategoria(usuario.tenantId, categoriaId))) return;

  await confirmarComAprendizado(usuario.tenantId, lancamentoId, {
    classificacao: classificacao as (typeof classificacaoContabil.enumValues)[number],
    categoriaId: categoriaId || null,
  });
  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "update",
    tabela: "lancamentos",
    registroId: lancamentoId,
  });
  revalidatePath("/classificacao");
}

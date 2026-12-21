"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { gerarSugestoes, confirmarConciliacao, rejeitarConciliacao } from "@/db/queries/conciliacoes";
import { registrarAcesso } from "@/lib/auditoria/log";

export async function gerarSugestoesAction() {
  const usuario = await requireUsuario();
  await gerarSugestoes(usuario.tenantId);
  revalidatePath("/conciliacao");
}

export async function confirmarConciliacaoAction(formData: FormData) {
  const usuario = await requireUsuario();
  const conciliacaoId = String(formData.get("conciliacaoId") || "");
  if (!conciliacaoId) return;
  await confirmarConciliacao(usuario.tenantId, conciliacaoId, usuario.id);
  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "update",
    tabela: "conciliacoes",
    registroId: conciliacaoId,
  });
  revalidatePath("/conciliacao");
  revalidatePath("/lancamentos");
}

export async function rejeitarConciliacaoAction(formData: FormData) {
  const usuario = await requireUsuario();
  const conciliacaoId = String(formData.get("conciliacaoId") || "");
  if (!conciliacaoId) return;
  await rejeitarConciliacao(usuario.tenantId, conciliacaoId);
  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "update",
    tabela: "conciliacoes",
    registroId: conciliacaoId,
  });
  revalidatePath("/conciliacao");
}

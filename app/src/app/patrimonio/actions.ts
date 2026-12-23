"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { createPatrimonioItem, removerPatrimonioItem } from "@/db/queries/patrimonio";
import { registrarAcesso } from "@/lib/auditoria/log";

export type PatrimonioActionState = { erro?: string };

export async function criarPatrimonioItemAction(
  _prev: PatrimonioActionState,
  formData: FormData,
): Promise<PatrimonioActionState> {
  const usuario = await requireUsuario();

  const nome = String(formData.get("nome") || "").trim();
  const tipo = String(formData.get("tipo") || "");
  const valor = Number(String(formData.get("valor") || "0").replace(",", "."));

  if (!nome) return { erro: "Informe o nome." };
  if (tipo !== "ativo" && tipo !== "divida") return { erro: "Tipo inválido." };
  if (!valor || valor <= 0) return { erro: "Informe um valor maior que zero." };

  const criado = await createPatrimonioItem(usuario.tenantId, { nome, tipo, valor: String(valor) });

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "create",
    tabela: "patrimonio_itens",
    registroId: criado.id,
  });

  revalidatePath("/patrimonio");
  return {};
}

export async function removerPatrimonioItemAction(formData: FormData) {
  const usuario = await requireUsuario();
  const itemId = String(formData.get("itemId") || "");
  if (!itemId) return;

  await removerPatrimonioItem(usuario.tenantId, itemId);

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "delete",
    tabela: "patrimonio_itens",
    registroId: itemId,
  });

  revalidatePath("/patrimonio");
}

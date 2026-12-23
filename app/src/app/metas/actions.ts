"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { getPessoa } from "@/db/queries/pessoas";
import {
  createMeta,
  ajustarMeta,
  removerMeta,
  createReserva,
  getReserva,
  createMovimentoReserva,
  removerMovimentoReserva,
} from "@/db/queries/metas";
import { registrarAcesso } from "@/lib/auditoria/log";

export type MetaActionState = { erro?: string };

function paraNumero(valor: FormDataEntryValue | null): number {
  return Number(String(valor || "0").replace(",", "."));
}

export async function criarMetaAction(
  _prev: MetaActionState,
  formData: FormData,
): Promise<MetaActionState> {
  const usuario = await requireUsuario();

  const nome = String(formData.get("nome") || "").trim();
  const valorAlvo = paraNumero(formData.get("valorAlvo"));
  const valorAtual = paraNumero(formData.get("valorAtual"));
  const prazo = String(formData.get("prazo") || "");

  if (!nome) return { erro: "Informe o nome." };
  if (!valorAlvo || valorAlvo <= 0) return { erro: "Informe o valor alvo." };

  const criada = await createMeta(usuario.tenantId, {
    nome,
    valorAlvo: String(valorAlvo),
    valorAtual: String(Math.max(0, valorAtual)),
    prazo: prazo || undefined,
  });

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "create",
    tabela: "metas",
    registroId: criada.id,
  });

  revalidatePath("/metas");
  return {};
}

export async function ajustarMetaAction(formData: FormData) {
  const usuario = await requireUsuario();
  const metaId = String(formData.get("metaId") || "");
  const sinal = String(formData.get("sinal") || "1") === "-1" ? -1 : 1;
  const delta = sinal * Math.abs(paraNumero(formData.get("delta")));
  if (!metaId || !delta) return;

  await ajustarMeta(usuario.tenantId, metaId, delta);

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "update",
    tabela: "metas",
    registroId: metaId,
  });

  revalidatePath("/metas");
}

export async function removerMetaAction(formData: FormData) {
  const usuario = await requireUsuario();
  const metaId = String(formData.get("metaId") || "");
  if (!metaId) return;

  await removerMeta(usuario.tenantId, metaId);

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "delete",
    tabela: "metas",
    registroId: metaId,
  });

  revalidatePath("/metas");
}

export async function criarReservaAction(
  _prev: MetaActionState,
  formData: FormData,
): Promise<MetaActionState> {
  const usuario = await requireUsuario();

  const nome = String(formData.get("nome") || "").trim();
  const valorAlvo = formData.get("valorAlvo") ? paraNumero(formData.get("valorAlvo")) : undefined;
  const prazo = String(formData.get("prazo") || "");

  if (!nome) return { erro: "Informe o nome da reserva." };

  const criada = await createReserva(usuario.tenantId, {
    nome,
    valorAlvo: valorAlvo ? String(valorAlvo) : undefined,
    prazo: prazo || undefined,
  });

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "create",
    tabela: "reservas_emergencia",
    registroId: criada.id,
  });

  revalidatePath("/metas");
  return {};
}

export async function criarMovimentoReservaAction(
  _prev: MetaActionState,
  formData: FormData,
): Promise<MetaActionState> {
  const usuario = await requireUsuario();

  const reservaId = String(formData.get("reservaId") || "");
  const tipo = String(formData.get("tipo") || "");
  const valor = paraNumero(formData.get("valor"));
  const data = String(formData.get("data") || "");
  const origem = String(formData.get("origem") || "").trim();
  const local = String(formData.get("local") || "").trim();
  const pessoaId = String(formData.get("pessoaId") || "");
  const observacao = String(formData.get("observacao") || "").trim();

  if (!reservaId) return { erro: "Reserva inválida." };
  if (tipo !== "aporte" && tipo !== "retirada") return { erro: "Tipo inválido." };
  if (!valor || valor <= 0) return { erro: "Informe um valor maior que zero." };
  if (!data) return { erro: "Informe a data." };

  // Mesma checagem de posse das outras telas (R6.1) — reservaId/pessoaId
  // são PKs globais, não escopadas por tenant.
  const reserva = await getReserva(usuario.tenantId, reservaId);
  if (!reserva) return { erro: "Reserva inválida." };

  if (pessoaId && !(await getPessoa(usuario.tenantId, pessoaId))) {
    return { erro: "Pessoa inválida." };
  }

  const criado = await createMovimentoReserva(usuario.tenantId, {
    reservaId,
    tipo,
    valor: String(valor),
    data,
    origem: origem || undefined,
    local: local || undefined,
    pessoaId: pessoaId || undefined,
    observacao: observacao || undefined,
  });

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "create",
    tabela: "reserva_movimentos",
    registroId: criado.id,
  });

  revalidatePath("/metas");
  return {};
}

export async function removerMovimentoReservaAction(formData: FormData) {
  const usuario = await requireUsuario();
  const movimentoId = String(formData.get("movimentoId") || "");
  if (!movimentoId) return;

  await removerMovimentoReserva(usuario.tenantId, movimentoId);

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "delete",
    tabela: "reserva_movimentos",
    registroId: movimentoId,
  });

  revalidatePath("/metas");
}

"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { getEntidade } from "@/db/queries/entidades";
import { getContaBancaria } from "@/db/queries/contas-bancarias";
import { getCategoria } from "@/db/queries/categorias";
import { createRecorrente, desativarRecorrente } from "@/db/queries/recorrentes";
import { registrarAcesso } from "@/lib/auditoria/log";

export type RecorrenteActionState = { erro?: string };

export async function criarRecorrenteAction(
  _prev: RecorrenteActionState,
  formData: FormData,
): Promise<RecorrenteActionState> {
  const usuario = await requireUsuario();

  const entidadeId = String(formData.get("entidadeId") || "");
  const contaBancariaId = String(formData.get("contaBancariaId") || "");
  const nome = String(formData.get("nome") || "").trim();
  const tipo = String(formData.get("tipo") || "");
  const valor = String(formData.get("valor") || "").replace(",", ".");
  const categoriaId = String(formData.get("categoriaId") || "");
  const dia = Number(formData.get("dia") || "0");

  if (!entidadeId || !contaBancariaId || !nome) {
    return { erro: "Preencha entidade, conta e nome." };
  }
  if (tipo !== "receita" && tipo !== "despesa") {
    return { erro: "Tipo inválido." };
  }
  if (!valor || Number.isNaN(Number(valor)) || Number(valor) <= 0) {
    return { erro: "Valor precisa ser um número maior que zero." };
  }
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    return { erro: "Dia precisa ser um número entre 1 e 31." };
  }

  // Mesma checagem de posse das outras telas — entidadeId/contaBancariaId/
  // categoriaId são PKs globais, não escopadas por tenant (R6.1).
  const entidade = await getEntidade(usuario.tenantId, entidadeId);
  if (!entidade) return { erro: "Entidade inválida." };

  const conta = await getContaBancaria(usuario.tenantId, contaBancariaId);
  if (!conta || conta.entidadeId !== entidadeId) {
    return { erro: "Conta bancária inválida para esta entidade." };
  }

  if (categoriaId && !(await getCategoria(usuario.tenantId, categoriaId))) {
    return { erro: "Categoria inválida." };
  }

  const criada = await createRecorrente(usuario.tenantId, {
    entidadeId,
    contaBancariaId,
    nome,
    tipo,
    valor,
    categoriaId: categoriaId || undefined,
    dia,
  });

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "create",
    tabela: "recorrentes",
    registroId: criada.id,
  });

  revalidatePath("/recorrentes");
  return {};
}

export async function desativarRecorrenteAction(formData: FormData) {
  const usuario = await requireUsuario();
  const recorrenteId = String(formData.get("recorrenteId") || "");
  if (!recorrenteId) return;

  await desativarRecorrente(usuario.tenantId, recorrenteId);

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "update",
    tabela: "recorrentes",
    registroId: recorrenteId,
  });

  revalidatePath("/recorrentes");
}

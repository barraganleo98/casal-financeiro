"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { getEntidade } from "@/db/queries/entidades";
import { getContaBancaria } from "@/db/queries/contas-bancarias";
import { createCategoria, getCategoria } from "@/db/queries/categorias";
import { createLancamentoManual, LancamentoDuplicadoError } from "@/db/queries/lancamentos";
import { registrarAcesso } from "@/lib/auditoria/log";

export type LancamentoActionState = { erro?: string };

export async function criarLancamentoAction(
  _prev: LancamentoActionState,
  formData: FormData,
): Promise<LancamentoActionState> {
  const usuario = await requireUsuario();

  const entidadeId = String(formData.get("entidadeId") || "");
  const contaBancariaId = String(formData.get("contaBancariaId") || "");
  const data = String(formData.get("data") || "");
  const valorAbsoluto = String(formData.get("valor") || "").replace(",", ".");
  const tipo = String(formData.get("tipo") || "");
  const descricao = String(formData.get("descricao") || "").trim();
  const categoriaId = String(formData.get("categoriaId") || "");
  const pagamento = String(formData.get("pagamento") || "");

  if (!entidadeId || !contaBancariaId || !data || !descricao) {
    return { erro: "Preencha entidade, conta, data e descrição." };
  }
  if (tipo !== "receita" && tipo !== "despesa") {
    return { erro: "Tipo inválido." };
  }
  if (!valorAbsoluto || Number.isNaN(Number(valorAbsoluto)) || Number(valorAbsoluto) <= 0) {
    return { erro: "Valor precisa ser um número maior que zero." };
  }

  // entidadeId e contaBancariaId são PKs globais: confirma que pertencem a
  // este tenant e que a conta é realmente da entidade escolhida, senão dá
  // pra "pendurar" um lançamento numa conta de outro tenant (R6.1).
  const entidade = await getEntidade(usuario.tenantId, entidadeId);
  if (!entidade) return { erro: "Entidade inválida." };

  const conta = await getContaBancaria(usuario.tenantId, contaBancariaId);
  if (!conta || conta.entidadeId !== entidadeId) {
    return { erro: "Conta bancária inválida para esta entidade." };
  }

  if (categoriaId && !(await getCategoria(usuario.tenantId, categoriaId))) {
    return { erro: "Categoria inválida." };
  }

  let criado;
  try {
    criado = await createLancamentoManual(usuario.tenantId, {
      entidadeId,
      contaBancariaId,
      data,
      valorAbsoluto,
      tipo,
      descricao,
      categoriaId: categoriaId || undefined,
      pagamento: pagamento || undefined,
    });
  } catch (err) {
    if (err instanceof LancamentoDuplicadoError) {
      return { erro: err.message };
    }
    throw err;
  }

  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "create",
    tabela: "lancamentos",
    registroId: criado.id,
  });

  revalidatePath("/lancamentos");
  return {};
}

export async function criarCategoriaAction(formData: FormData) {
  const usuario = await requireUsuario();
  const nome = String(formData.get("nome") || "").trim();
  if (!nome) return;
  await createCategoria(usuario.tenantId, nome);
  revalidatePath("/lancamentos");
}

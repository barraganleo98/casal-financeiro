"use server";

import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { getEntidade } from "@/db/queries/entidades";
import { getContaBancaria } from "@/db/queries/contas-bancarias";
import { importarArquivo, type ResultadoImportacao } from "@/lib/importacao/importar";
import { formatoPorExtensao } from "@/lib/importacao/formato";
import { registrarAcesso } from "@/lib/auditoria/log";

export type ImportarState = { resultado?: ResultadoImportacao; erro?: string };

export async function importarAction(
  _prev: ImportarState,
  formData: FormData,
): Promise<ImportarState> {
  const usuario = await requireUsuario();

  const entidadeId = String(formData.get("entidadeId") || "");
  const contaBancariaId = String(formData.get("contaBancariaId") || "");
  const arquivo = formData.get("arquivo");

  if (!entidadeId || !contaBancariaId || !(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Escolha entidade, conta e um arquivo." };
  }

  const formato = formatoPorExtensao(arquivo.name);
  if (!formato) {
    return { erro: "Formato de arquivo não reconhecido — use .pdf, .ofx ou .csv." };
  }

  const entidade = await getEntidade(usuario.tenantId, entidadeId);
  if (!entidade) return { erro: "Entidade inválida." };

  const conta = await getContaBancaria(usuario.tenantId, contaBancariaId);
  if (!conta || conta.entidadeId !== entidadeId) {
    return { erro: "Conta bancária inválida para esta entidade." };
  }

  try {
    const resultado = await importarArquivo(usuario.tenantId, {
      entidadeId,
      contaBancariaId,
      arquivo,
      formato,
    });
    await registrarAcesso({
      tenantId: usuario.tenantId,
      usuarioId: usuario.id,
      acao: "create",
      tabela: "importacoes",
    });
    revalidatePath("/lancamentos");
    revalidatePath("/classificacao");
    return { resultado };
  } catch (err) {
    return { erro: err instanceof Error ? err.message : "Falha ao importar." };
  }
}

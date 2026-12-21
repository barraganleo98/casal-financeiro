import "server-only";
import { headers } from "next/headers";
import { db } from "@/db";
import { logAcesso } from "@/db/schema";
import { extrairIp } from "./ip";

export type AcaoAuditoria = "login" | "read" | "create" | "update" | "delete" | "export";

async function ipDaRequisicaoAtual(): Promise<string | null> {
  try {
    const cabecalhos = await headers();
    return extrairIp((nome) => cabecalhos.get(nome));
  } catch {
    // fora de um contexto de requisição (ex.: script batch) — sem IP, tudo bem.
    return null;
  }
}

/**
 * R6.4: grava em `log_acesso` (tabela já existente no schema, só não tinha
 * nenhum gravador). Nunca deixa uma falha de log derrubar a ação principal
 * — auditoria é best-effort, não pode ser o motivo de um lançamento não
 * salvar. Falha ao obter o IP (ex.: fora de uma requisição HTTP) não impede
 * a gravação do log, só grava sem IP.
 */
export async function registrarAcesso(params: {
  tenantId: string;
  usuarioId: string | null;
  acao: AcaoAuditoria;
  tabela?: string;
  registroId?: string;
}): Promise<void> {
  const ip = await ipDaRequisicaoAtual();
  try {
    await db.insert(logAcesso).values({
      tenantId: params.tenantId,
      usuarioId: params.usuarioId,
      acao: params.acao,
      tabela: params.tabela ?? null,
      registroId: params.registroId ?? null,
      ip,
    });
  } catch (err) {
    console.error("[auditoria] falha ao gravar log_acesso (ação seguiu normalmente):", err);
  }
}

import "server-only";
import { headers } from "next/headers";
import { logAcesso } from "@/db/schema";
import { withTenant } from "@/db/tenant";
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
 *
 * BUG REAL achado validando o bot do Telegram ao vivo contra Postgres com
 * RLS de verdade (app_runtime, não superuser): esta função fazia
 * `db.insert()` direto, sem passar por `withTenant()` — ou seja, nunca
 * setava `app.tenant_id`, e dependia só da policy antiga baseada em
 * `auth.uid()` (que só existe no caminho PostgREST, nunca em conexão
 * direta via DATABASE_URL). Resultado: TODO insert em log_acesso, de
 * TODO call site (login, lançamentos, importação, exportação,
 * conciliação, classificação, recorrentes, bot), sempre violava RLS —
 * só não dava pra perceber porque o catch abaixo engole o erro
 * silenciosamente ("best effort"). Corrigido envolvendo o insert em
 * `withTenant()`, igual toda outra query tenant-scoped do app.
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
    await withTenant(params.tenantId, (tx) =>
      tx.insert(logAcesso).values({
        tenantId: params.tenantId,
        usuarioId: params.usuarioId,
        acao: params.acao,
        tabela: params.tabela ?? null,
        registroId: params.registroId ?? null,
        ip,
      }),
    );
  } catch (err) {
    console.error("[auditoria] falha ao gravar log_acesso (ação seguiu normalmente):", err);
  }
}

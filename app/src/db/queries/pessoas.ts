import "server-only";
import { and, eq } from "drizzle-orm";
import { pessoas } from "@/db/schema";
import { withTenant, withTelegramChatId } from "@/db/tenant";

export async function listPessoas(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(pessoas)
      .where(and(eq(pessoas.tenantId, tenantId), eq(pessoas.ativo, true)))
      .orderBy(pessoas.nome),
  );
}

export async function getPessoa(tenantId: string, pessoaId: string) {
  const [pessoa] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(pessoas)
      .where(and(eq(pessoas.tenantId, tenantId), eq(pessoas.id, pessoaId)))
      .limit(1),
  );
  return pessoa;
}

export async function createPessoa(tenantId: string, nome: string, telegramChatId?: string) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(pessoas)
      .values({ tenantId, nome, telegramChatId: telegramChatId || null })
      .returning(),
  );
  return criada;
}

export type ConfigBotPessoa = {
  telegramChatId: string | null;
  entidadePadraoId: string | null;
  contaBancariaPadraoId: string | null;
};

/** R7.2: configura o chat do Telegram e a entidade/conta padrão pra
 * lançamento via bot — nunca adivinhado, sempre explícito (ver migration
 * 0005 e app/src/app/api/telegram-webhook). */
export async function configurarBotPessoa(tenantId: string, pessoaId: string, dados: ConfigBotPessoa) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(pessoas)
      .set({
        telegramChatId: dados.telegramChatId,
        entidadePadraoId: dados.entidadePadraoId,
        contaBancariaPadraoId: dados.contaBancariaPadraoId,
      })
      .where(and(eq(pessoas.tenantId, tenantId), eq(pessoas.id, pessoaId))),
  );
}

/**
 * R7.2: acha a pessoa dona de um chat do Telegram SEM conhecer o
 * tenant_id de antemão (é tudo que o webhook recebe) — bootstrap via GUC
 * `app.telegram_chat_id` (policy `telegram_lookup_app_guc`, migration
 * 0005), mesmo princípio de `withUsuario`/`self_lookup_app_guc` pro
 * login. Só devolve o que o webhook precisa pra decidir o que fazer a
 * seguir, nunca a linha inteira de outro tenant.
 */
export async function getPessoaPorTelegramChatId(chatId: string) {
  const [pessoa] = await withTelegramChatId(chatId, (tx) =>
    tx
      .select({
        id: pessoas.id,
        tenantId: pessoas.tenantId,
        nome: pessoas.nome,
        entidadePadraoId: pessoas.entidadePadraoId,
        contaBancariaPadraoId: pessoas.contaBancariaPadraoId,
      })
      .from(pessoas)
      .where(eq(pessoas.telegramChatId, chatId))
      .limit(1),
  );
  return pessoa;
}

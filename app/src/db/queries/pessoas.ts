import "server-only";
import { and, eq } from "drizzle-orm";
import { pessoas } from "@/db/schema";
import { withTenant } from "@/db/tenant";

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

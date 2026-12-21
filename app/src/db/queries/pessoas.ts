import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { pessoas } from "@/db/schema";

export async function listPessoas(tenantId: string) {
  return db
    .select()
    .from(pessoas)
    .where(and(eq(pessoas.tenantId, tenantId), eq(pessoas.ativo, true)))
    .orderBy(pessoas.nome);
}

export async function getPessoa(tenantId: string, pessoaId: string) {
  const [pessoa] = await db
    .select()
    .from(pessoas)
    .where(and(eq(pessoas.tenantId, tenantId), eq(pessoas.id, pessoaId)))
    .limit(1);
  return pessoa;
}

export async function createPessoa(tenantId: string, nome: string) {
  const [criada] = await db
    .insert(pessoas)
    .values({ tenantId, nome })
    .returning();
  return criada;
}

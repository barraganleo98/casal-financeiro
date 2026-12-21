import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { categorias } from "@/db/schema";

export async function listCategorias(tenantId: string) {
  return db.select().from(categorias).where(eq(categorias.tenantId, tenantId)).orderBy(categorias.nome);
}

export async function getCategoria(tenantId: string, categoriaId: string) {
  const [categoria] = await db
    .select()
    .from(categorias)
    .where(and(eq(categorias.tenantId, tenantId), eq(categorias.id, categoriaId)))
    .limit(1);
  return categoria;
}

export async function createCategoria(tenantId: string, nome: string, grupo?: string) {
  const [criada] = await db
    .insert(categorias)
    .values({ tenantId, nome, grupo: grupo || null })
    .returning();
  return criada;
}

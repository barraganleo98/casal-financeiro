import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { contrapartes, entidades } from "@/db/schema";

/**
 * Acha a contraparte pelo documento (CNPJ/CPF) ou cria uma nova. Se o
 * documento bater com uma entidade do próprio tenant, já marca
 * `entidade_propria_id` — é o sinal mais forte que a conciliação (R4.1) usa.
 */
export async function findOrCreateContraparte(
  tenantId: string,
  dados: { nome: string; documento?: string | null },
) {
  if (dados.documento) {
    const [existente] = await db
      .select()
      .from(contrapartes)
      .where(and(eq(contrapartes.tenantId, tenantId), eq(contrapartes.documento, dados.documento)))
      .limit(1);
    if (existente) return existente;
  }

  const [entidadePropria] = dados.documento
    ? await db
        .select()
        .from(entidades)
        .where(and(eq(entidades.tenantId, tenantId), eq(entidades.documento, dados.documento)))
        .limit(1)
    : [];

  const [criada] = await db
    .insert(contrapartes)
    .values({
      tenantId,
      nome: dados.nome,
      documento: dados.documento || null,
      entidadePropriaId: entidadePropria?.id ?? null,
    })
    .returning();
  return criada;
}

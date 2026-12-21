import "server-only";
import { and, eq } from "drizzle-orm";
import { contrapartes, entidades } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { cifrarDocumento, hashDocumento } from "@/lib/criptografia/documento";

/**
 * Acha a contraparte pelo documento (CNPJ/CPF) ou cria uma nova. Se o
 * documento bater com uma entidade do próprio tenant, já marca
 * `entidade_propria_id` — é o sinal mais forte que a conciliação (R4.1) usa.
 *
 * R6.2: `documento` é cifrado em repouso (documento_cifrado) — a
 * comparação/match usa documento_hash (HMAC determinístico), nunca o
 * valor cifrado nem decifra pra comparar. Ver
 * app/src/lib/criptografia/documento.ts.
 */
export async function findOrCreateContraparte(
  tenantId: string,
  dados: { nome: string; documento?: string | null },
) {
  return withTenant(tenantId, async (tx) => {
    const hash = dados.documento ? hashDocumento(dados.documento) : null;

    if (hash) {
      const [existente] = await tx
        .select()
        .from(contrapartes)
        .where(and(eq(contrapartes.tenantId, tenantId), eq(contrapartes.documentoHash, hash)))
        .limit(1);
      if (existente) return existente;
    }

    const [entidadePropria] = hash
      ? await tx
          .select()
          .from(entidades)
          .where(and(eq(entidades.tenantId, tenantId), eq(entidades.documentoHash, hash)))
          .limit(1)
      : [];

    const [criada] = await tx
      .insert(contrapartes)
      .values({
        tenantId,
        nome: dados.nome,
        documentoCifrado: dados.documento ? cifrarDocumento(dados.documento) : null,
        documentoHash: hash,
        entidadePropriaId: entidadePropria?.id ?? null,
      })
      .returning();
    return criada;
  });
}

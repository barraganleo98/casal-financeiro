import "server-only";
import { and, eq } from "drizzle-orm";
import { recorrentes } from "@/db/schema";
import { withTenant } from "@/db/tenant";

export async function listRecorrentes(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx.select().from(recorrentes).where(eq(recorrentes.tenantId, tenantId)).orderBy(recorrentes.dia),
  );
}

/** Só as ativas — é isso que app/scripts/gerar-lancamentos-recorrentes.ts usa. */
export async function listRecorrentesAtivas(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(recorrentes)
      .where(and(eq(recorrentes.tenantId, tenantId), eq(recorrentes.ativo, true)))
      .orderBy(recorrentes.dia),
  );
}

export async function getRecorrente(tenantId: string, recorrenteId: string) {
  const [r] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(recorrentes)
      .where(and(eq(recorrentes.tenantId, tenantId), eq(recorrentes.id, recorrenteId)))
      .limit(1),
  );
  return r;
}

export type NovaRecorrente = {
  entidadeId: string;
  contaBancariaId: string;
  nome: string;
  tipo: "receita" | "despesa";
  valor: string; // sempre positivo
  categoriaId?: string;
  dia: number; // 1-31
};

export async function createRecorrente(tenantId: string, dados: NovaRecorrente) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(recorrentes)
      .values({
        tenantId,
        entidadeId: dados.entidadeId,
        contaBancariaId: dados.contaBancariaId,
        nome: dados.nome,
        tipo: dados.tipo,
        valor: dados.valor,
        categoriaId: dados.categoriaId || null,
        dia: dados.dia,
      })
      .returning(),
  );
  return criada;
}

/** Desativar, nunca apagar — preserva o histórico de lançamentos já
 * gerados (lancamentos.recorrente_id aponta pra cá) e o apontamento de
 * "de onde veio" continua válido mesmo com a recorrente inativa. */
export async function desativarRecorrente(tenantId: string, recorrenteId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(recorrentes)
      .set({ ativo: false })
      .where(and(eq(recorrentes.tenantId, tenantId), eq(recorrentes.id, recorrenteId))),
  );
}

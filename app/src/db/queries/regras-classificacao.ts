import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { withTenant } from "@/db/tenant";
import { regrasClassificacao, categorias, type classificacaoContabil } from "@/db/schema";

export type Regra = typeof regrasClassificacao.$inferSelect;

export async function listRegrasAtivas(tenantId: string): Promise<Regra[]> {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(regrasClassificacao)
      .where(and(eq(regrasClassificacao.tenantId, tenantId), eq(regrasClassificacao.ativa, true)))
      .orderBy(regrasClassificacao.prioridade),
  );
}

export async function listRegras(tenantId: string): Promise<Regra[]> {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(regrasClassificacao)
      .where(eq(regrasClassificacao.tenantId, tenantId))
      .orderBy(regrasClassificacao.prioridade),
  );
}

export type NovaRegra = {
  prioridade?: number;
  padraoDescricao?: string;
  contraparteDocumento?: string;
  entidadeId?: string;
  valorMin?: string;
  valorMax?: string;
  classificacao: (typeof classificacaoContabil.enumValues)[number];
  categoriaId?: string;
  origem?: "manual" | "aprendida";
};

export async function getRegra(tenantId: string, regraId: string): Promise<Regra | undefined> {
  const [regra] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(regrasClassificacao)
      .where(and(eq(regrasClassificacao.tenantId, tenantId), eq(regrasClassificacao.id, regraId)))
      .limit(1),
  );
  return regra;
}

export async function createRegra(tenantId: string, dados: NovaRegra) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(regrasClassificacao)
      .values({
        tenantId,
        prioridade: dados.prioridade ?? 100,
        padraoDescricao: dados.padraoDescricao || null,
        contraparteDocumento: dados.contraparteDocumento || null,
        entidadeId: dados.entidadeId || null,
        valorMin: dados.valorMin || null,
        valorMax: dados.valorMax || null,
        classificacao: dados.classificacao,
        categoriaId: dados.categoriaId || null,
        origem: dados.origem ?? "manual",
      })
      .returning(),
  );
  return criada;
}

/** R3.5: feedback de aprendizado — usuário confirmou a classificação proposta pela regra. */
export async function incrementarAcertos(tenantId: string, regraId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(regrasClassificacao)
      .set({ acertos: sql`${regrasClassificacao.acertos} + 1` })
      .where(and(eq(regrasClassificacao.tenantId, tenantId), eq(regrasClassificacao.id, regraId))),
  );
}

/** R3.5: feedback de aprendizado — usuário corrigiu a classificação proposta pela regra. */
export async function incrementarErros(tenantId: string, regraId: string) {
  await withTenant(tenantId, (tx) =>
    tx
      .update(regrasClassificacao)
      .set({ erros: sql`${regrasClassificacao.erros} + 1` })
      .where(and(eq(regrasClassificacao.tenantId, tenantId), eq(regrasClassificacao.id, regraId))),
  );
}

/** R3.6: migra Apelidos (categorias.apelidos) do bot do Telegram legado em regras iniciais. */
export async function migrarApelidosComoRegras(tenantId: string) {
  const cats = await withTenant(tenantId, (tx) =>
    tx.select().from(categorias).where(eq(categorias.tenantId, tenantId)),
  );

  const existentes = await listRegras(tenantId);
  const padroesJaMigrados = new Set(
    existentes.filter((r) => r.origem === "manual" && r.padraoDescricao).map((r) => r.padraoDescricao),
  );

  let criadas = 0;
  for (const categoria of cats) {
    for (const apelido of categoria.apelidos) {
      if (!apelido || padroesJaMigrados.has(apelido)) continue;
      await createRegra(tenantId, {
        padraoDescricao: apelido,
        // O bot legado só sabia dizer "categoria pessoal", não a
        // classificação contábil de 18 tipos — despesa_pessoal é o default
        // mais honesto até alguém revisar (fica na fila de revisão mesmo
        // assim, porque esta regra nasce com confiança baixa, ver engine.ts).
        classificacao: "despesa_pessoal",
        categoriaId: categoria.id,
        origem: "manual",
        prioridade: 50,
      });
      padroesJaMigrados.add(apelido);
      criadas++;
    }
  }
  return criadas;
}

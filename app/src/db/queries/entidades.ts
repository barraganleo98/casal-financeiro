import "server-only";
import { and, eq } from "drizzle-orm";
import { entidades, type tipoEntidade } from "@/db/schema";
import { withTenant } from "@/db/tenant";

export async function listEntidades(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(entidades)
      .where(and(eq(entidades.tenantId, tenantId), eq(entidades.ativo, true)))
      .orderBy(entidades.nome),
  );
}

export async function getEntidade(tenantId: string, entidadeId: string) {
  const [entidade] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(entidades)
      .where(and(eq(entidades.tenantId, tenantId), eq(entidades.id, entidadeId)))
      .limit(1),
  );
  return entidade;
}

export type NovaEntidade = {
  nome: string;
  tipo: (typeof tipoEntidade.enumValues)[number];
  documento?: string;
  pessoaId?: string;
  regimeTributario?: string;
};

export async function createEntidade(tenantId: string, dados: NovaEntidade) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(entidades)
      .values({
        tenantId,
        nome: dados.nome,
        tipo: dados.tipo,
        documento: dados.documento || null,
        pessoaId: dados.pessoaId || null,
        regimeTributario: dados.regimeTributario || null,
      })
      .returning(),
  );
  return criada;
}

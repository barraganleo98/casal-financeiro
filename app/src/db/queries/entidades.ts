import "server-only";
import { and, eq } from "drizzle-orm";
import { entidades, type tipoEntidade } from "@/db/schema";
import { withTenant } from "@/db/tenant";
import { cifrarDocumento, decifrarDocumento, hashDocumento } from "@/lib/criptografia/documento";

type EntidadeRow = typeof entidades.$inferSelect;
export type Entidade = Omit<EntidadeRow, "documentoCifrado" | "documentoHash"> & { documento: string | null };

function decifrarLinha(row: EntidadeRow): Entidade {
  return {
    id: row.id,
    tenantId: row.tenantId,
    nome: row.nome,
    tipo: row.tipo,
    documento: row.documentoCifrado ? decifrarDocumento(row.documentoCifrado) : null,
    pessoaId: row.pessoaId,
    regimeTributario: row.regimeTributario,
    ativo: row.ativo,
  };
}

export async function listEntidades(tenantId: string): Promise<Entidade[]> {
  const linhas = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(entidades)
      .where(and(eq(entidades.tenantId, tenantId), eq(entidades.ativo, true)))
      .orderBy(entidades.nome),
  );
  return linhas.map(decifrarLinha);
}

export async function getEntidade(tenantId: string, entidadeId: string): Promise<Entidade | undefined> {
  const [entidade] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(entidades)
      .where(and(eq(entidades.tenantId, tenantId), eq(entidades.id, entidadeId)))
      .limit(1),
  );
  return entidade ? decifrarLinha(entidade) : undefined;
}

export type NovaEntidade = {
  nome: string;
  tipo: (typeof tipoEntidade.enumValues)[number];
  documento?: string;
  pessoaId?: string;
  regimeTributario?: string;
};

export async function createEntidade(tenantId: string, dados: NovaEntidade): Promise<Entidade> {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(entidades)
      .values({
        tenantId,
        nome: dados.nome,
        tipo: dados.tipo,
        documentoCifrado: dados.documento ? cifrarDocumento(dados.documento) : null,
        documentoHash: dados.documento ? hashDocumento(dados.documento) : null,
        pessoaId: dados.pessoaId || null,
        regimeTributario: dados.regimeTributario || null,
      })
      .returning(),
  );
  return decifrarLinha(criada);
}

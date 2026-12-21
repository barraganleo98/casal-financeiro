import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { lancamentos } from "@/db/schema";
import { hashDedup, hashParcial, valorEmCentavos } from "@/lib/dedup/normalizar";

export async function listLancamentos(tenantId: string, entidadeId?: string) {
  const condicoes = entidadeId
    ? and(eq(lancamentos.tenantId, tenantId), eq(lancamentos.entidadeId, entidadeId))
    : eq(lancamentos.tenantId, tenantId);

  return db.select().from(lancamentos).where(condicoes).orderBy(desc(lancamentos.data));
}

export type NovoLancamentoManual = {
  entidadeId: string;
  contaBancariaId: string;
  data: string; // ISO yyyy-mm-dd
  valorAbsoluto: string; // sempre positivo, o sinal vem de `tipo`
  tipo: "receita" | "despesa";
  descricao: string;
  categoriaId?: string;
  pagamento?: string;
};

export class LancamentoDuplicadoError extends Error {
  constructor() {
    super("Já existe um lançamento idêntico (mesma data, valor e descrição) nesta conta.");
    this.name = "LancamentoDuplicadoError";
  }
}

/**
 * Lançamento manual (origem='manual'). Calcula o mesmo hash_dedup que um
 * lançamento vindo do parser (R2.5) usando a mesma função normalizar(),
 * pra pegar duplicata mesmo entre os dois caminhos de entrada.
 */
export async function createLancamentoManual(tenantId: string, dados: NovoLancamentoManual) {
  const valorComSinal =
    dados.tipo === "despesa" ? -Math.abs(Number(dados.valorAbsoluto)) : Math.abs(Number(dados.valorAbsoluto));

  const parcial = hashParcial(dados.data, valorEmCentavos(valorComSinal), dados.descricao);
  const hash = hashDedup(dados.contaBancariaId, parcial);

  try {
    const [criado] = await db
      .insert(lancamentos)
      .values({
        tenantId,
        entidadeId: dados.entidadeId,
        contaBancariaId: dados.contaBancariaId,
        data: dados.data,
        dataCompetencia: dados.data,
        valor: valorComSinal.toFixed(2),
        tipo: dados.tipo,
        categoriaId: dados.categoriaId || null,
        origem: "manual",
        hashDedup: hash,
        descricao: dados.descricao,
        descricaoOriginal: dados.descricao,
        pagamento: dados.pagamento || null,
      })
      .returning();
    return criado;
  } catch (err: unknown) {
    if (err instanceof Error && "code" in err && (err as { code?: string }).code === "23505") {
      throw new LancamentoDuplicadoError();
    }
    throw err;
  }
}

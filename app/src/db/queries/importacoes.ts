import "server-only";
import { eq, and } from "drizzle-orm";
import { withTenant } from "@/db/tenant";
import { importacoes } from "@/db/schema";

export type NovaImportacao = {
  contaBancariaId: string;
  arquivoNome: string;
  arquivoHash: string;
  formato: string;
  bancoDetectado?: string | null;
  periodoInicio?: string | null;
  periodoFim?: string | null;
  saldoInicialLido?: number | null;
  saldoFinalLido?: number | null;
  saldoConferido?: boolean | null;
};

/** R2.5 no nível do ARQUIVO inteiro (distinto do hash_dedup por lançamento):
 * reimportar o mesmo arquivo pra mesma conta não deve nem chamar o parser
 * de novo, só avisar. unique(tenant_id, conta_bancaria_id, arquivo_hash). */
export async function getImportacaoPorHash(tenantId: string, contaBancariaId: string, arquivoHash: string) {
  const [existente] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(importacoes)
      .where(
        and(
          eq(importacoes.tenantId, tenantId),
          eq(importacoes.contaBancariaId, contaBancariaId),
          eq(importacoes.arquivoHash, arquivoHash),
        ),
      )
      .limit(1),
  );
  return existente;
}

export async function createImportacao(tenantId: string, dados: NovaImportacao) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(importacoes)
      .values({
        tenantId,
        contaBancariaId: dados.contaBancariaId,
        arquivoNome: dados.arquivoNome,
        arquivoHash: dados.arquivoHash,
        formato: dados.formato,
        bancoDetectado: dados.bancoDetectado ?? null,
        periodoInicio: dados.periodoInicio ?? null,
        periodoFim: dados.periodoFim ?? null,
        saldoInicialLido: dados.saldoInicialLido != null ? String(dados.saldoInicialLido) : null,
        saldoFinalLido: dados.saldoFinalLido != null ? String(dados.saldoFinalLido) : null,
        saldoConferido: dados.saldoConferido ?? null,
        status: "parcial", // vira completa/falhou em finalizarImportacao, depois de contar
      })
      .returning(),
  );
  return criada;
}

export async function finalizarImportacao(
  tenantId: string,
  importacaoId: string,
  contadores: { qtdLida: number; qtdImportada: number; qtdDuplicada: number },
) {
  const status = contadores.qtdImportada > 0 || contadores.qtdLida === 0 ? "completa" : "parcial";
  await withTenant(tenantId, (tx) =>
    tx
      .update(importacoes)
      .set({ ...contadores, status })
      .where(and(eq(importacoes.tenantId, tenantId), eq(importacoes.id, importacaoId))),
  );
}

export async function listImportacoes(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx.select().from(importacoes).where(eq(importacoes.tenantId, tenantId)).orderBy(importacoes.createdAt),
  );
}

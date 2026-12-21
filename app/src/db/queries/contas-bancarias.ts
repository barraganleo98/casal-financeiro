import "server-only";
import { and, eq } from "drizzle-orm";
import { contasBancarias } from "@/db/schema";
import { withTenant } from "@/db/tenant";

export async function listContasBancarias(tenantId: string, entidadeId?: string) {
  const condicoes = entidadeId
    ? and(
        eq(contasBancarias.tenantId, tenantId),
        eq(contasBancarias.ativo, true),
        eq(contasBancarias.entidadeId, entidadeId),
      )
    : and(eq(contasBancarias.tenantId, tenantId), eq(contasBancarias.ativo, true));

  return withTenant(tenantId, (tx) =>
    tx.select().from(contasBancarias).where(condicoes).orderBy(contasBancarias.bancoNome),
  );
}

export async function getContaBancaria(tenantId: string, contaId: string) {
  const [conta] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(contasBancarias)
      .where(and(eq(contasBancarias.tenantId, tenantId), eq(contasBancarias.id, contaId)))
      .limit(1),
  );
  return conta;
}

export type NovaContaBancaria = {
  entidadeId: string;
  bancoNome: string;
  bancoCodigo?: string;
  agencia?: string;
  numero?: string;
  tipo?: string;
  saldoInicial?: string;
  dataSaldoInicial?: string;
};

export async function createContaBancaria(tenantId: string, dados: NovaContaBancaria) {
  const [criada] = await withTenant(tenantId, (tx) =>
    tx
      .insert(contasBancarias)
      .values({
        tenantId,
        entidadeId: dados.entidadeId,
        bancoNome: dados.bancoNome,
        bancoCodigo: dados.bancoCodigo || null,
        agencia: dados.agencia || null,
        numero: dados.numero || null,
        tipo: dados.tipo || "corrente",
        saldoInicial: dados.saldoInicial || "0",
        dataSaldoInicial: dados.dataSaldoInicial || null,
      })
      .returning(),
  );
  return criada;
}

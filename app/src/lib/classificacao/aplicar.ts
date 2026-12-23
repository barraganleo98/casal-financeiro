import "server-only";
import { classificar } from "./engine";
import { normalizar } from "@/lib/dedup/normalizar";
import { listRegrasAtivas, createRegra, incrementarAcertos, incrementarErros } from "@/db/queries/regras-classificacao";
import {
  listParaClassificar,
  aplicarClassificacao,
  getLancamentoParaClassificar,
  confirmarClassificacao,
} from "@/db/queries/lancamentos";
import type { classificacaoContabil } from "@/db/schema";

/**
 * R3.2: roda o motor de regras contra todo lançamento ainda não classificado
 * deste tenant. Não mexe em quem já tem classificação (isso só muda pela
 * fila de revisão, ver confirmarClassificacao em db/queries/lancamentos.ts).
 */
export async function aplicarRegrasEmLote(tenantId: string): Promise<{ classificados: number; total: number }> {
  const [regras, pendentes] = await Promise.all([
    listRegrasAtivas(tenantId),
    listParaClassificar(tenantId),
  ]);

  let classificados = 0;
  for (const lancamento of pendentes) {
    const resultado = classificar(lancamento, regras);
    if (!resultado) continue;
    await aplicarClassificacao(tenantId, lancamento.id, {
      classificacao: resultado.classificacao,
      categoriaId: resultado.categoriaId,
      confianca: resultado.confianca,
    });
    classificados++;
  }

  return { classificados, total: pendentes.length };
}

/**
 * R3.5: aprendizado a partir de correção manual. Re-roda o motor pra achar
 * qual regra (se alguma) propôs a classificação atual do lançamento — o
 * schema não guarda isso, então é a única forma de dar feedback na regra
 * certa sem alterar docs/SCHEMA.md. Se o usuário confirma o que a regra
 * disse, ela ganha um acerto; se corrige, ganha um erro e nasce (ou reforça)
 * uma regra "aprendida" com match exato na descrição normalizada, com
 * prioridade alta, pra já acertar da próxima vez que a mesma descrição
 * aparecer (ex.: reimportação, ou o mesmo pagamento recorrente).
 */
export async function confirmarComAprendizado(
  tenantId: string,
  lancamentoId: string,
  escolha: {
    classificacao: (typeof classificacaoContabil.enumValues)[number];
    categoriaId: string | null;
  },
) {
  const lancamento = await getLancamentoParaClassificar(tenantId, lancamentoId);
  if (!lancamento) throw new Error("Lançamento não encontrado.");

  const regras = await listRegrasAtivas(tenantId);
  const propostaAtual = classificar(lancamento, regras);

  const acertou =
    propostaAtual !== null &&
    propostaAtual.classificacao === escolha.classificacao &&
    propostaAtual.categoriaId === escolha.categoriaId;

  if (propostaAtual?.regraId) {
    if (acertou) {
      await incrementarAcertos(tenantId, propostaAtual.regraId);
    } else {
      await incrementarErros(tenantId, propostaAtual.regraId);
    }
  }

  if (!acertou) {
    const padraoExato = normalizar(lancamento.descricaoOriginal ?? "");
    if (padraoExato) {
      await createRegra(tenantId, {
        padraoDescricao: padraoExato,
        classificacao: escolha.classificacao,
        categoriaId: escolha.categoriaId ?? undefined,
        origem: "aprendida",
        prioridade: 10,
      });
    }
  }

  await confirmarClassificacao(tenantId, lancamentoId, escolha);
}

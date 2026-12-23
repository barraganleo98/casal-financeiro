import type { Regra } from "@/db/queries/regras-classificacao";
import { normalizar } from "@/lib/dedup/normalizar";

/** Abaixo deste limiar o lançamento cai na fila de revisão (R3.4). */
export const LIMIAR_CONFIANCA = 0.7;

export type LancamentoParaClassificar = {
  entidadeId: string;
  valor: string; // numeric como string, ver db/schema.ts
  descricaoOriginal: string | null;
  contraparteDocumento?: string | null; // vem do join com contrapartes, se houver
};

export type ResultadoClassificacao = {
  regraId: string | null;
  classificacao: Regra["classificacao"];
  categoriaId: string | null;
  confianca: number;
};

function regraCombinaComLancamento(regra: Regra, lanc: LancamentoParaClassificar): boolean {
  if (regra.entidadeId && regra.entidadeId !== lanc.entidadeId) return false;

  // Comparação é pelo valor COM sinal (negativo = despesa, positivo =
  // receita, ver docs/SCHEMA.md) — permite faixa só de receita (ex.:
  // pró-labore entre 3000 e 8000) sem pegar despesa nenhuma sem querer.
  const valor = Number(lanc.valor);
  if (regra.valorMin !== null && valor < Number(regra.valorMin)) return false;
  if (regra.valorMax !== null && valor > Number(regra.valorMax)) return false;

  if (regra.contraparteDocumento) {
    if (!lanc.contraparteDocumento || lanc.contraparteDocumento !== regra.contraparteDocumento) {
      return false;
    }
  }

  if (regra.padraoDescricao) {
    const descricaoCrua = lanc.descricaoOriginal ?? "";
    const descricaoNormalizada = normalizar(descricaoCrua);

    // Duas estratégias, OR entre si, porque padrao_descricao serve a dois
    // usos diferentes (ver docs/SCHEMA.md: "regex ou substring"):
    // 1) regex escrita por humano, testada no texto cru (preserva sintaxe
    //    de regex — normalizar() destruiria ".", "*", etc.);
    // 2) substring (apelido migrado, ou regra "aprendida" — que já nasce
    //    normalizada), testada contra a descrição normalizada, pra
    //    sobreviver a diferença de acento/maiúscula/pontuação.
    let bateuRegex = false;
    try {
      bateuRegex = new RegExp(regra.padraoDescricao, "i").test(descricaoCrua);
    } catch {
      // não é regex válida, segue só pela estratégia de substring abaixo.
    }
    const bateuSubstring = descricaoNormalizada.includes(normalizar(regra.padraoDescricao));

    if (!bateuRegex && !bateuSubstring) return false;
  }

  // regra "vazia" (sem nenhum critério) nunca deveria existir, mas por
  // segurança não deixa ela bater em tudo.
  const temCriterio =
    regra.entidadeId || regra.valorMin !== null || regra.valorMax !== null ||
    regra.contraparteDocumento || regra.padraoDescricao;
  return Boolean(temCriterio);
}

/** R3.3: confiança da regra, com suavização de Laplace sobre o histórico de acertos/erros. */
function confiancaDaRegra(regra: Regra): number {
  if (regra.origem === "manual") {
    // Regra escrita/confirmada por humano é confiável por padrão, mas um
    // histórico ruim (muitos erros) ainda pode derrubar a confiança.
    const total = regra.acertos + regra.erros;
    if (total === 0) return 0.9;
    return Math.max(0.5, (regra.acertos + 1) / (total + 2));
  }
  // "aprendida": confiança nasce só do histórico, sem bônus inicial.
  const total = regra.acertos + regra.erros;
  return (regra.acertos + 1) / (total + 2);
}

/**
 * Roda as regras (já ordenadas por prioridade) contra um lançamento e
 * devolve a primeira que bater, com a confiança calculada (R3.2/R3.3).
 * `null` quando nenhuma regra bate -> fica `nao_classificado` (R3.1).
 */
export function classificar(
  lancamento: LancamentoParaClassificar,
  regrasOrdenadas: Regra[],
): ResultadoClassificacao | null {
  for (const regra of regrasOrdenadas) {
    if (regraCombinaComLancamento(regra, lancamento)) {
      return {
        regraId: regra.id,
        classificacao: regra.classificacao,
        categoriaId: regra.categoriaId,
        confianca: confiancaDaRegra(regra),
      };
    }
  }
  return null;
}

import type { classificacaoContabil } from "@/db/schema";

export type Classificacao = (typeof classificacaoContabil.enumValues)[number];

export type LancamentoParaRelatorio = {
  entidadeId: string;
  valor: string;
  tipo: "receita" | "despesa" | "transferencia";
  classificacao: Classificacao;
};

export type DREResultado = {
  porClassificacao: Partial<Record<Classificacao, number>>;
  resultadoLiquido: number;
};

/**
 * R5.1: DRE simplificado — soma por classificação contábil (o sinal já
 * distingue receita de despesa, ver docs/SCHEMA.md). Transferência interna
 * confirmada (tipo='transferencia', ver R4.2) nunca entra aqui.
 * Quem filtra por entidade/competência/ano é o caller (db/queries/relatorios.ts),
 * essa função só agrega o que já veio filtrado.
 */
export function calcularDRE(lancamentos: LancamentoParaRelatorio[]): DREResultado {
  const porClassificacao: Partial<Record<Classificacao, number>> = {};
  let resultadoLiquido = 0;

  for (const l of lancamentos) {
    if (l.tipo === "transferencia") continue;
    const valor = Number(l.valor);
    porClassificacao[l.classificacao] = (porClassificacao[l.classificacao] ?? 0) + valor;
    resultadoLiquido += valor;
  }

  return { porClassificacao, resultadoLiquido };
}

/** R5.4: pró-labore e lucro distribuído no ano, só esses dois classificados. */
export function somarProLaboreELucro(lancamentos: LancamentoParaRelatorio[]) {
  let proLabore = 0;
  let lucroDistribuido = 0;
  for (const l of lancamentos) {
    if (l.classificacao === "pro_labore") proLabore += Number(l.valor);
    if (l.classificacao === "distribuicao_lucro") lucroDistribuido += Number(l.valor);
  }
  return { proLabore, lucroDistribuido };
}

/** R5.3: renda do casal separando PF de PJ — só o que é receita de verdade. */
export function somarRendaPorTipoEntidade(
  lancamentos: Array<LancamentoParaRelatorio & { entidadeTipo: "PJ" | "PF" }>,
) {
  let rendaPF = 0;
  let rendaPJ = 0;
  for (const l of lancamentos) {
    if (l.tipo !== "receita") continue;
    if (l.entidadeTipo === "PF") rendaPF += Number(l.valor);
    else rendaPJ += Number(l.valor);
  }
  return { rendaPF, rendaPJ };
}

/** R5.6: alerta — despesa pessoal classificada assim mas paga por uma PJ. */
export function detectarDespesaPessoalNaPJ(
  lancamentos: Array<LancamentoParaRelatorio & { entidadeTipo: "PJ" | "PF" }>,
) {
  return lancamentos.filter((l) => l.entidadeTipo === "PJ" && l.classificacao === "despesa_pessoal");
}

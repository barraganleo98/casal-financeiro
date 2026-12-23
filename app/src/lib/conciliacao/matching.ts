import type { naturezaConciliacao, classificacaoContabil } from "@/db/schema";

export type Natureza = (typeof naturezaConciliacao.enumValues)[number];
export type Classificacao = (typeof classificacaoContabil.enumValues)[number];

export type CandidatoLado = {
  lancamentoId: string;
  entidadeId: string;
  entidadeTipo: "PJ" | "PF";
  contaBancariaId: string;
  data: string; // ISO yyyy-mm-dd
  valor: string; // numeric com sinal
  classificacao: Classificacao;
  /** entidadeId do PRÓPRIO usuário que a contraparte deste lado aponta, se houver. */
  contraparteEntidadePropriaId: string | null;
};

const JANELA_DIAS = 3;

function diffDias(dataSaidaIso: string, dataEntradaIso: string): number {
  const umDia = 24 * 60 * 60 * 1000;
  return Math.round(
    (new Date(`${dataEntradaIso}T00:00:00Z`).getTime() -
      new Date(`${dataSaidaIso}T00:00:00Z`).getTime()) /
      umDia,
  );
}

/**
 * R4.1: score 0..1 de um par saída/entrada ser a mesma transferência.
 * `null` quando o par nem é candidato (conta igual, valor não bate, ou
 * fora da janela de data).
 */
export function calcularScore(saida: CandidatoLado, entrada: CandidatoLado): number | null {
  if (saida.contaBancariaId === entrada.contaBancariaId) return null;
  if (Math.abs(Number(saida.valor)).toFixed(2) !== Math.abs(Number(entrada.valor)).toFixed(2)) {
    return null;
  }

  const dias = diffDias(saida.data, entrada.data);
  // entrada pode acontecer no mesmo dia da saída até alguns dias depois
  // (TED/boleto não cai na hora); não aceita entrada ANTES da saída.
  if (dias < 0 || dias > JANELA_DIAS) return null;

  let score = 0.5;
  score += ((JANELA_DIAS - dias) / JANELA_DIAS) * 0.2;

  // Sinal mais forte do contrato (docs/SCHEMA.md): a contraparte de um dos
  // lados É uma entidade do próprio usuário.
  if (
    saida.contraparteEntidadePropriaId === entrada.entidadeId ||
    entrada.contraparteEntidadePropriaId === saida.entidadeId
  ) {
    score += 0.3;
  }

  return Math.min(1, score);
}

const NATUREZA_POR_CLASSIFICACAO: Partial<Record<Classificacao, Natureza>> = {
  pro_labore: "pj_para_pf_prolabore",
  distribuicao_lucro: "pj_para_pf_lucro",
  mutuo_concedido: "pj_para_pf_mutuo",
  aporte_socio: "pf_para_pj_aporte",
  mutuo_devolucao: "pf_para_pj_devolucao",
};

/**
 * R4.3/R4.4: natureza do par. Prioriza a classificação contábil que o R3 (ou
 * um humano) já deu ao lado de saída — é mais informativa que só olhar o
 * tipo (PJ/PF) das entidades. Sem essa informação, cai pro estrutural
 * (mesma entidade, entre PJs, entre PFs); PJ<->PF sem pista nenhuma fica
 * `null` — o humano decide na tela de conciliação (R4.5), não o algoritmo.
 */
export function derivarNatureza(saida: CandidatoLado, entrada: CandidatoLado): Natureza | null {
  const porClassificacao = NATUREZA_POR_CLASSIFICACAO[saida.classificacao];
  if (porClassificacao) return porClassificacao;

  if (saida.entidadeId === entrada.entidadeId) return "mesma_entidade_contas";
  if (saida.entidadeTipo === "PJ" && entrada.entidadeTipo === "PJ") return "entre_pjs";
  if (saida.entidadeTipo === "PF" && entrada.entidadeTipo === "PF") return "entre_pfs";
  return null;
}

export type Candidato = {
  saida: CandidatoLado;
  entrada: CandidatoLado;
  score: number;
  natureza: Natureza | null;
};

/**
 * Casamento guloso (greedy): cada saída e cada entrada só podem aparecer em
 * UM par sugerido, priorizando os pares de maior score primeiro. Não é
 * matching bipartido ótimo, mas pra volume de uma conta de casal (dezenas,
 * não milhares de lançamentos por mês) é simples e suficiente — e o humano
 * sempre confirma ou rejeita depois (R4.5).
 */
export function encontrarCandidatos(saidas: CandidatoLado[], entradas: CandidatoLado[]): Candidato[] {
  const brutos: Candidato[] = [];
  for (const saida of saidas) {
    for (const entrada of entradas) {
      const score = calcularScore(saida, entrada);
      if (score !== null) {
        brutos.push({ saida, entrada, score, natureza: derivarNatureza(saida, entrada) });
      }
    }
  }
  brutos.sort((a, b) => b.score - a.score);

  const saidasUsadas = new Set<string>();
  const entradasUsadas = new Set<string>();
  const escolhidos: Candidato[] = [];
  for (const candidato of brutos) {
    if (saidasUsadas.has(candidato.saida.lancamentoId)) continue;
    if (entradasUsadas.has(candidato.entrada.lancamentoId)) continue;
    saidasUsadas.add(candidato.saida.lancamentoId);
    entradasUsadas.add(candidato.entrada.lancamentoId);
    escolhidos.push(candidato);
  }
  return escolhidos;
}

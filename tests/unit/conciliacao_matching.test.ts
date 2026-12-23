/**
 * Testa o matching de transferências isoladamente (sem banco) — ver
 * app/src/lib/conciliacao/matching.ts e R4.1/R4.3/R4.4 em docs/REQUISITOS.md.
 */
import { describe, it, expect } from "vitest";
import {
  calcularScore,
  derivarNatureza,
  encontrarCandidatos,
  type CandidatoLado,
} from "@/lib/conciliacao/matching";

function lado(sobrepor: Partial<CandidatoLado>): CandidatoLado {
  return {
    lancamentoId: "lanc-1",
    entidadeId: "ent-1",
    entidadeTipo: "PF",
    contaBancariaId: "conta-1",
    data: "2026-11-05",
    valor: "-100.00",
    classificacao: "nao_classificado",
    contraparteEntidadePropriaId: null,
    ...sobrepor,
  };
}

describe("calcularScore()", () => {
  it("não é candidato se é a mesma conta bancária", () => {
    const saida = lado({ contaBancariaId: "c1", valor: "-100.00" });
    const entrada = lado({ contaBancariaId: "c1", valor: "100.00" });
    expect(calcularScore(saida, entrada)).toBeNull();
  });

  it("não é candidato se o valor absoluto não bate", () => {
    const saida = lado({ contaBancariaId: "c1", valor: "-100.00" });
    const entrada = lado({ contaBancariaId: "c2", valor: "99.00" });
    expect(calcularScore(saida, entrada)).toBeNull();
  });

  it("não é candidato se a entrada vem antes da saída, ou passa da janela de dias", () => {
    const saida = lado({ contaBancariaId: "c1", valor: "-100.00", data: "2026-11-05" });
    expect(calcularScore(saida, lado({ contaBancariaId: "c2", valor: "100.00", data: "2026-11-04" }))).toBeNull();
    expect(calcularScore(saida, lado({ contaBancariaId: "c2", valor: "100.00", data: "2026-11-09" }))).toBeNull();
  });

  it("score sobe com data mais próxima e com sinal de contraparte própria", () => {
    const saida = lado({ contaBancariaId: "c1", valor: "-100.00", data: "2026-11-05" });
    const mesmoDia = calcularScore(saida, lado({ contaBancariaId: "c2", valor: "100.00", data: "2026-11-05" }))!;
    const tresDias = calcularScore(saida, lado({ contaBancariaId: "c2", valor: "100.00", data: "2026-11-08" }))!;
    expect(mesmoDia).toBeGreaterThan(tresDias);

    const comSinalForte = calcularScore(
      lado({ contaBancariaId: "c1", valor: "-100.00", data: "2026-11-05", contraparteEntidadePropriaId: "ent-2" }),
      lado({ contaBancariaId: "c2", valor: "100.00", data: "2026-11-05", entidadeId: "ent-2" }),
    )!;
    expect(comSinalForte).toBeGreaterThan(mesmoDia);
  });
});

describe("derivarNatureza()", () => {
  it("usa a classificação da saída quando existe mapeamento direto", () => {
    const saida = lado({ classificacao: "pro_labore" });
    expect(derivarNatureza(saida, lado({}))).toBe("pj_para_pf_prolabore");
  });

  it("cai pra mesma_entidade_contas quando é a mesma entidade dos dois lados", () => {
    const saida = lado({ entidadeId: "ent-x", classificacao: "nao_classificado" });
    const entrada = lado({ entidadeId: "ent-x" });
    expect(derivarNatureza(saida, entrada)).toBe("mesma_entidade_contas");
  });

  it("entre_pjs e entre_pfs pelo tipo da entidade", () => {
    const pj1 = lado({ entidadeId: "a", entidadeTipo: "PJ", classificacao: "nao_classificado" });
    const pj2 = lado({ entidadeId: "b", entidadeTipo: "PJ" });
    expect(derivarNatureza(pj1, pj2)).toBe("entre_pjs");

    const pf1 = lado({ entidadeId: "c", entidadeTipo: "PF", classificacao: "nao_classificado" });
    const pf2 = lado({ entidadeId: "d", entidadeTipo: "PF" });
    expect(derivarNatureza(pf1, pf2)).toBe("entre_pfs");
  });

  it("fica null quando é PJ pra PF sem nenhuma pista de classificação", () => {
    const pj = lado({ entidadeId: "a", entidadeTipo: "PJ", classificacao: "nao_classificado" });
    const pf = lado({ entidadeId: "b", entidadeTipo: "PF" });
    expect(derivarNatureza(pj, pf)).toBeNull();
  });
});

describe("encontrarCandidatos()", () => {
  it("nunca reaproveita o mesmo lançamento em dois pares sugeridos", () => {
    // uma saída de 100 com DUAS entradas possíveis de 100 — só uma pode ganhar.
    const saida = lado({ lancamentoId: "s1", contaBancariaId: "c1", valor: "-100.00", data: "2026-11-05" });
    const entradaPerto = lado({
      lancamentoId: "e1",
      contaBancariaId: "c2",
      valor: "100.00",
      data: "2026-11-05",
    });
    const entradaLonge = lado({
      lancamentoId: "e2",
      contaBancariaId: "c2",
      valor: "100.00",
      data: "2026-11-08",
    });

    const candidatos = encontrarCandidatos([saida], [entradaPerto, entradaLonge]);
    expect(candidatos).toHaveLength(1);
    expect(candidatos[0].entrada.lancamentoId).toBe("e1"); // a de maior score (mais perto da data)
  });

  it("devolve lista vazia quando não há nenhum par válido", () => {
    const saida = lado({ contaBancariaId: "c1", valor: "-100.00" });
    const entrada = lado({ contaBancariaId: "c1", valor: "100.00" }); // mesma conta -> inválido
    expect(encontrarCandidatos([saida], [entrada])).toHaveLength(0);
  });
});

/**
 * Testa as agregações de relatório isoladamente (sem banco) — ver
 * app/src/lib/relatorios/ e R5.1-R5.6 em docs/REQUISITOS.md.
 */
import { describe, it, expect } from "vitest";
import {
  calcularDRE,
  somarProLaboreELucro,
  somarRendaPorTipoEntidade,
  detectarDespesaPessoalNaPJ,
  type LancamentoParaRelatorio,
} from "@/lib/relatorios/dre";
import { agruparFluxoCaixaPorMes } from "@/lib/relatorios/fluxo-caixa";

function lanc(sobrepor: Partial<LancamentoParaRelatorio>): LancamentoParaRelatorio {
  return {
    entidadeId: "e1",
    valor: "-100.00",
    tipo: "despesa",
    classificacao: "despesa_operacional",
    ...sobrepor,
  };
}

describe("calcularDRE()", () => {
  it("soma por classificação e ignora transferência confirmada", () => {
    const resultado = calcularDRE([
      lanc({ valor: "1000.00", tipo: "receita", classificacao: "receita_servico" }),
      lanc({ valor: "-300.00", tipo: "despesa", classificacao: "despesa_operacional" }),
      lanc({ valor: "-500.00", tipo: "transferencia", classificacao: "transferencia_interna" }),
    ]);
    expect(resultado.porClassificacao.receita_servico).toBe(1000);
    expect(resultado.porClassificacao.despesa_operacional).toBe(-300);
    expect(resultado.porClassificacao.transferencia_interna).toBeUndefined();
    expect(resultado.resultadoLiquido).toBe(700);
  });
});

describe("somarProLaboreELucro()", () => {
  it("separa pró-labore de distribuição de lucro", () => {
    const resultado = somarProLaboreELucro([
      lanc({ valor: "-5000.00", classificacao: "pro_labore" }),
      lanc({ valor: "-2000.00", classificacao: "distribuicao_lucro" }),
      lanc({ valor: "-100.00", classificacao: "tarifa_bancaria" }),
    ]);
    expect(resultado.proLabore).toBe(-5000);
    expect(resultado.lucroDistribuido).toBe(-2000);
  });
});

describe("somarRendaPorTipoEntidade()", () => {
  it("separa renda PF de renda PJ e ignora despesa", () => {
    const resultado = somarRendaPorTipoEntidade([
      { ...lanc({ valor: "8000.00", tipo: "receita", classificacao: "salario_clt" }), entidadeTipo: "PF" },
      { ...lanc({ valor: "15000.00", tipo: "receita", classificacao: "receita_servico" }), entidadeTipo: "PJ" },
      { ...lanc({ valor: "-500.00", tipo: "despesa" }), entidadeTipo: "PF" },
    ]);
    expect(resultado.rendaPF).toBe(8000);
    expect(resultado.rendaPJ).toBe(15000);
  });
});

describe("detectarDespesaPessoalNaPJ()", () => {
  it("só sinaliza despesa_pessoal quando a entidade é PJ", () => {
    const achados = detectarDespesaPessoalNaPJ([
      { ...lanc({ classificacao: "despesa_pessoal" }), entidadeTipo: "PJ" },
      { ...lanc({ classificacao: "despesa_pessoal" }), entidadeTipo: "PF" },
      { ...lanc({ classificacao: "despesa_operacional" }), entidadeTipo: "PJ" },
    ]);
    expect(achados).toHaveLength(1);
    expect(achados[0].entidadeTipo).toBe("PJ");
  });
});

describe("agruparFluxoCaixaPorMes()", () => {
  it("agrupa por mês em regime de caixa e acumula o saldo", () => {
    const resultado = agruparFluxoCaixaPorMes(
      [
        { data: "2026-01-10", valor: "1000.00", tipo: "receita" },
        { data: "2026-01-20", valor: "-300.00", tipo: "despesa" },
        { data: "2026-02-05", valor: "-200.00", tipo: "despesa" },
        { data: "2026-02-06", valor: "-9999.00", tipo: "transferencia" }, // ignorado
      ],
      500, // saldo inicial
    );

    expect(resultado).toHaveLength(2);
    expect(resultado[0].mes).toBe("2026-01");
    expect(resultado[0].saldoMes).toBe(700);
    expect(resultado[0].saldoAcumulado).toBe(1200); // 500 + 700
    expect(resultado[1].mes).toBe("2026-02");
    expect(resultado[1].saldoMes).toBe(-200);
    expect(resultado[1].saldoAcumulado).toBe(1000); // 1200 - 200
  });
});

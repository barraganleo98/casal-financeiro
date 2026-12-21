/**
 * Testa o motor de regras isoladamente (sem banco) — ver
 * app/src/lib/classificacao/engine.ts e R3.1-R3.3 em docs/REQUISITOS.md.
 */
import { describe, it, expect } from "vitest";
import { classificar, LIMIAR_CONFIANCA } from "@/lib/classificacao/engine";
import type { regrasClassificacao } from "@/db/schema";

type Regra = typeof regrasClassificacao.$inferSelect;

function regra(sobrepor: Partial<Regra>): Regra {
  return {
    id: "regra-1",
    tenantId: "tenant-1",
    prioridade: 100,
    padraoDescricao: null,
    contraparteDocumento: null,
    entidadeId: null,
    valorMin: null,
    valorMax: null,
    classificacao: "despesa_pessoal",
    categoriaId: null,
    origem: "manual",
    acertos: 0,
    erros: 0,
    ativa: true,
    ...sobrepor,
  };
}

describe("classificar()", () => {
  it("não classifica quando nenhuma regra bate", () => {
    const lanc = { entidadeId: "e1", valor: "-50.00", descricaoOriginal: "QUALQUER COISA" };
    expect(classificar(lanc, [])).toBeNull();
  });

  it("casa por substring na descrição, ignorando acento e maiúscula", () => {
    const regras = [regra({ padraoDescricao: "mercado", classificacao: "despesa_pessoal" })];
    const lanc = { entidadeId: "e1", valor: "-120.00", descricaoOriginal: "Compra Mercado São João" };
    const resultado = classificar(lanc, regras);
    expect(resultado?.classificacao).toBe("despesa_pessoal");
  });

  it("não casa quando a entidade da regra é diferente da do lançamento", () => {
    const regras = [regra({ entidadeId: "e2", padraoDescricao: "pix" })];
    const lanc = { entidadeId: "e1", valor: "-10.00", descricaoOriginal: "PIX QUALQUER" };
    expect(classificar(lanc, regras)).toBeNull();
  });

  it("respeita faixa de valor (valorMin/valorMax, comparado com o valor COM sinal)", () => {
    // Faixa pensada pra receita (valor positivo) — ex.: pró-labore entre 3000 e 8000.
    const regras = [regra({ valorMin: "3000.00", valorMax: "8000.00", classificacao: "pro_labore" })];
    expect(
      classificar({ entidadeId: "e1", valor: "-200.00", descricaoOriginal: "X" }, regras),
    ).toBeNull(); // despesa (negativo) nunca cai numa faixa só positiva
    expect(
      classificar({ entidadeId: "e1", valor: "1000.00", descricaoOriginal: "X" }, regras),
    ).toBeNull(); // positivo mas abaixo do mínimo
    expect(
      classificar({ entidadeId: "e1", valor: "5000.00", descricaoOriginal: "X" }, regras)?.classificacao,
    ).toBe("pro_labore");
  });

  it("casa por documento da contraparte", () => {
    const regras = [regra({ contraparteDocumento: "12345678000190", classificacao: "despesa_operacional" })];
    const semMatch = classificar(
      { entidadeId: "e1", valor: "-30.00", descricaoOriginal: "X", contraparteDocumento: "outro" },
      regras,
    );
    const comMatch = classificar(
      { entidadeId: "e1", valor: "-30.00", descricaoOriginal: "X", contraparteDocumento: "12345678000190" },
      regras,
    );
    expect(semMatch).toBeNull();
    expect(comMatch?.classificacao).toBe("despesa_operacional");
  });

  it("respeita a ordem de prioridade — a primeira regra que bate vence", () => {
    const regras = [
      regra({ id: "alta", prioridade: 10, padraoDescricao: "pix", classificacao: "transferencia_interna" }),
      regra({ id: "baixa", prioridade: 100, padraoDescricao: "pix", classificacao: "despesa_pessoal" }),
    ];
    const resultado = classificar(
      { entidadeId: "e1", valor: "-10.00", descricaoOriginal: "PIX ENVIADO" },
      regras, // já pressupõe ordenação por prioridade, como listRegrasAtivas devolve
    );
    expect(resultado?.regraId).toBe("alta");
  });

  it("regra manual sem histórico começa com confiança acima do limiar", () => {
    const regras = [regra({ padraoDescricao: "aluguel", origem: "manual" })];
    const resultado = classificar(
      { entidadeId: "e1", valor: "-1500.00", descricaoOriginal: "ALUGUEL" },
      regras,
    );
    expect(resultado?.confianca).toBeGreaterThanOrEqual(LIMIAR_CONFIANCA);
  });

  it("regra aprendida sem histórico começa com confiança baixa (cai na fila de revisão)", () => {
    const regras = [regra({ padraoDescricao: "aluguel", origem: "aprendida" })];
    const resultado = classificar(
      { entidadeId: "e1", valor: "-1500.00", descricaoOriginal: "ALUGUEL" },
      regras,
    );
    expect(resultado?.confianca).toBeLessThan(LIMIAR_CONFIANCA);
  });

  it("confiança de regra aprendida sobe com acertos e desce com erros", () => {
    const comAcertos = regra({ padraoDescricao: "x", origem: "aprendida", acertos: 9, erros: 0 });
    const comErros = regra({ padraoDescricao: "x", origem: "aprendida", acertos: 0, erros: 9 });
    const lanc = { entidadeId: "e1", valor: "-10.00", descricaoOriginal: "X" };
    const altaConfianca = classificar(lanc, [comAcertos])!.confianca;
    const baixaConfianca = classificar(lanc, [comErros])!.confianca;
    expect(altaConfianca).toBeGreaterThan(baixaConfianca);
  });
});

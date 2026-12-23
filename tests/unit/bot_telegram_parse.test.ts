import { describe, it, expect } from "vitest";
import { parseMensagem } from "../../app/src/lib/bot-telegram/parseMensagem";

const CATEGORIAS = [
  { nome: "Mercado", apelidos: ["supermercado", "feira"] },
  { nome: "Salário", apelidos: [] },
  { nome: "Transporte", apelidos: ["uber", "99"] },
];

describe("parseMensagem (R7.2 — bot do Telegram)", () => {
  it("entende '45 mercado' como despesa", () => {
    const r = parseMensagem("45 mercado", CATEGORIAS);
    expect(r).toEqual({
      valor: 45,
      tipo: "despesa",
      categoriaNome: "Mercado",
      categoriaCerta: true,
      pagamento: "pix",
    });
  });

  it("entende 'gastei 45 no mercado'", () => {
    const r = parseMensagem("gastei 45 no mercado", CATEGORIAS);
    expect(r?.valor).toBe(45);
    expect(r?.tipo).toBe("despesa");
    expect(r?.categoriaNome).toBe("Mercado");
  });

  it("detecta receita por palavra-chave (recebi/ganhei/salário etc.)", () => {
    expect(parseMensagem("recebi 5000 salario", CATEGORIAS)?.tipo).toBe("receita");
    expect(parseMensagem("ganhei 200 de freela", CATEGORIAS)?.tipo).toBe("receita");
    expect(parseMensagem("vendi por 80", CATEGORIAS)?.tipo).toBe("receita");
  });

  it("casa por apelido, não só pelo nome da categoria", () => {
    const r = parseMensagem("30 de uber", CATEGORIAS);
    expect(r?.categoriaNome).toBe("Transporte");
    expect(r?.categoriaCerta).toBe(true);
  });

  it("cai em 'Outros' (categoriaCerta=false) quando não acha palavra-chave", () => {
    const r = parseMensagem("45 coisa aleatoria", CATEGORIAS);
    expect(r?.categoriaNome).toBe("Outros");
    expect(r?.categoriaCerta).toBe(false);
  });

  it("detecta forma de pagamento quando mencionada", () => {
    expect(parseMensagem("45 mercado no débito", CATEGORIAS)?.pagamento).toBe("debito");
    expect(parseMensagem("45 mercado no crédito", CATEGORIAS)?.pagamento).toBe("credito");
    expect(parseMensagem("45 mercado em dinheiro", CATEGORIAS)?.pagamento).toBe("dinheiro");
    expect(parseMensagem("45 mercado boleto", CATEGORIAS)?.pagamento).toBe("boleto");
  });

  it("usa pix como padrão quando a forma de pagamento não é mencionada", () => {
    expect(parseMensagem("45 mercado", CATEGORIAS)?.pagamento).toBe("pix");
  });

  it("aceita vírgula ou ponto decimal", () => {
    expect(parseMensagem("45,90 mercado", CATEGORIAS)?.valor).toBe(45.9);
    expect(parseMensagem("45.90 mercado", CATEGORIAS)?.valor).toBe(45.9);
  });

  it("devolve null quando não acha nenhum número", () => {
    expect(parseMensagem("mercado sem valor nenhum", CATEGORIAS)).toBeNull();
  });

  it("devolve null pra valor zero ou negativo (regex não deveria nem casar negativo, mas zero sim)", () => {
    expect(parseMensagem("0 mercado", CATEGORIAS)).toBeNull();
  });
});

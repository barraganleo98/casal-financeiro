/**
 * A regra de `normalizar()` do docs/API_CONTRACT.md precisa ser EXATAMENTE
 * igual nos dois lados do contrato (parser/main.py em Python, e o lado que
 * compõe o hash final em app/). Qualquer divergência aqui gera duplicata
 * silenciosa na importação (R2.5) — é por isso que este teste vem antes de
 * qualquer outro.
 *
 * Os vetores abaixo foram gerados rodando parser/main.py:normalizar() e
 * hash_parcial() de verdade (não reescritos à mão) — ver o commit que
 * introduziu este arquivo para o comando usado.
 */
import { describe, it, expect } from "vitest";
import { normalizar, hashParcial, hashDedup } from "@/lib/dedup/normalizar";

describe("normalizar() bate com parser/main.py:normalizar() para os mesmos casos", () => {
  const casos: Array<[string, string]> = [
    ["PADARIA DO JOÃO", "PADARIA DO JOAO"],
    ["PIX - TRANSF. 123", "PIX TRANSF 123"],
    ["A   B", "A B"],
    ["JA NORMALIZADO 123", "JA NORMALIZADO 123"],
    ["Café com Açúcar & Cia.", "CAFE COM ACUCAR CIA"],
  ];

  it.each(casos)("normalizar(%j) === %j", (entrada, esperado) => {
    expect(normalizar(entrada)).toBe(esperado);
  });
});

describe("hashParcial() bate byte a byte com parser/main.py:hash_parcial()", () => {
  it("mesmo hash para o exemplo do API_CONTRACT.md", () => {
    const h = hashParcial(
      "2026-11-05",
      35000,
      "PIX RECEBIDO BARBEARIA DO ZE 12345678000190",
    );
    expect(h).toBe("f8027d0b9d1c026284dd79dd8ff0bc1238758f31275a3750e87e331c37aed72e");
  });
});

describe("hashDedup() é estável para o mesmo lançamento reimportado", () => {
  it("mesma entrada produz sempre o mesmo hash final", () => {
    const parcial = hashParcial("2026-11-05", -5000, "COMPRA CARTAO MERCADO ABC");
    const a = hashDedup("conta-123", parcial);
    const b = hashDedup("conta-123", parcial);
    expect(a).toBe(b);
  });

  it("hash final muda se a conta bancária muda, mesmo com o mesmo hash parcial", () => {
    const parcial = hashParcial("2026-11-05", -5000, "COMPRA CARTAO MERCADO ABC");
    expect(hashDedup("conta-123", parcial)).not.toBe(hashDedup("conta-456", parcial));
  });
});

import { describe, it, expect } from "vitest";
import { formatoPorExtensao } from "../../app/src/lib/importacao/formato";

describe("formatoPorExtensao (R2.2)", () => {
  it("reconhece .pdf", () => {
    expect(formatoPorExtensao("extrato.pdf")).toBe("pdf");
  });

  it("reconhece .ofx", () => {
    expect(formatoPorExtensao("extrato.ofx")).toBe("ofx");
  });

  it("reconhece .csv", () => {
    expect(formatoPorExtensao("extrato.csv")).toBe("csv");
  });

  it("é case-insensitive", () => {
    expect(formatoPorExtensao("EXTRATO.PDF")).toBe("pdf");
    expect(formatoPorExtensao("Extrato.Ofx")).toBe("ofx");
  });

  it("usa a ÚLTIMA extensão quando o nome tem mais de um ponto", () => {
    expect(formatoPorExtensao("extrato.banco.novembro.csv")).toBe("csv");
  });

  it("devolve null pra extensão desconhecida", () => {
    expect(formatoPorExtensao("extrato.xlsx")).toBeNull();
    expect(formatoPorExtensao("extrato.txt")).toBeNull();
  });

  it("devolve null pra arquivo sem extensão", () => {
    expect(formatoPorExtensao("extrato")).toBeNull();
  });
});

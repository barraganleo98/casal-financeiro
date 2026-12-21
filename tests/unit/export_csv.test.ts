import { describe, it, expect } from "vitest";
import { escaparCampoCsv } from "@/lib/relatorios/csv";

describe("escaparCampoCsv (R5.7 + mitigação de formula injection)", () => {
  it("escapa aspas duplas normalmente", () => {
    expect(escaparCampoCsv('Pagamento "urgente"')).toBe('"Pagamento ""urgente"""');
  });

  it("trata null/vazio como string vazia", () => {
    expect(escaparCampoCsv(null)).toBe('""');
  });

  it("não mexe em texto comum", () => {
    expect(escaparCampoCsv("TARIFA MANUTENCAO CONTA")).toBe('"TARIFA MANUTENCAO CONTA"');
  });

  it.each(["=", "+", "-", "@", "\t", "\r"])(
    "neutraliza valor começando com %j prefixando aspa simples",
    (gatilho) => {
      const malicioso = `${gatilho}HYPERLINK("http://evil.example","clique")`;
      const resultado = escaparCampoCsv(malicioso);
      expect(resultado.startsWith(`"'${gatilho}`)).toBe(true);
    },
  );

  it("não neutraliza um = que não está no início", () => {
    expect(escaparCampoCsv("saldo = 10")).toBe('"saldo = 10"');
  });
});

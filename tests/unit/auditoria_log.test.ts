import { describe, it, expect } from "vitest";
import { extrairIp } from "@/lib/auditoria/ip";

describe("extrairIp (R6.4)", () => {
  it("usa o primeiro IP de x-forwarded-for (cliente real atrás de proxies encadeados)", () => {
    const headers: Record<string, string> = { "x-forwarded-for": "203.0.113.5, 10.0.0.1, 10.0.0.2" };
    expect(extrairIp((nome) => headers[nome] ?? null)).toBe("203.0.113.5");
  });

  it("cai pro x-real-ip quando não tem x-forwarded-for", () => {
    const headers: Record<string, string> = { "x-real-ip": "198.51.100.7" };
    expect(extrairIp((nome) => headers[nome] ?? null)).toBe("198.51.100.7");
  });

  it("retorna null sem nenhum dos dois cabeçalhos", () => {
    expect(extrairIp(() => null)).toBeNull();
  });
});

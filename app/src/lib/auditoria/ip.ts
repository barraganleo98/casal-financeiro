/** Extrai o IP do cabeçalho de um proxy/CDN na frente (x-forwarded-for, com
 * fallback pro x-real-ip). Função pura (sem "server-only"/next/headers), pra
 * dar pra testar isolado — ver app/src/lib/auditoria/log.ts (R6.4). */
export function extrairIp(getHeader: (nome: string) => string | null): string | null {
  return getHeader("x-forwarded-for")?.split(",")[0]?.trim() || getHeader("x-real-ip") || null;
}

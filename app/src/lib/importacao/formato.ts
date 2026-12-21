/** R2.2: formato vem da extensão do arquivo, não de um campo escolhido —
 * é o mesmo dado (não faz sentido perguntar de novo o que o nome do
 * arquivo já diz) e evita formato errado por engano do usuário. Função
 * pura (sem "server-only") pra dar pra testar direto, mesmo padrão de
 * lib/auditoria/ip.ts. */
export function formatoPorExtensao(nomeArquivo: string): "pdf" | "ofx" | "csv" | null {
  const extensao = nomeArquivo.split(".").pop()?.toLowerCase();
  if (extensao === "pdf" || extensao === "ofx" || extensao === "csv") return extensao;
  return null;
}

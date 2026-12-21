/**
 * R6.5: expurgo de `log_acesso` conforme a política de retenção
 * (ver docs/SEGURANCA.md) — só o log de acesso, nunca dado financeiro.
 *
 * Rodar manualmente ou via cron, fora do ciclo de request do Next (por
 * isso o --conditions=react-server: contorna o guard de "server-only"
 * pensado pro bundler, não pra execução standalone):
 *
 *   cd app
 *   NODE_OPTIONS="--conditions=react-server" \
 *     RETENCAO_DIAS=180 npx tsx scripts/expurgo-log-acesso.ts
 *
 * Sem RETENCAO_DIAS, usa o padrão de 180 dias (ver política em
 * docs/SEGURANCA.md — ajustável sem precisar mudar código).
 */
import { expurgarLogAcessoAntesDe } from "../src/db/queries/auditoria";

async function main() {
  const dias = Number(process.env.RETENCAO_DIAS || "180");
  if (!Number.isFinite(dias) || dias <= 0) {
    console.error(`RETENCAO_DIAS inválido: ${process.env.RETENCAO_DIAS}`);
    process.exit(1);
  }

  const cutoff = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
  const apagados = await expurgarLogAcessoAntesDe(cutoff);
  console.log(`[expurgo] ${apagados} linha(s) de log_acesso anteriores a ${cutoff.toISOString()} removida(s).`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[expurgo] falhou:", err);
  process.exit(1);
});

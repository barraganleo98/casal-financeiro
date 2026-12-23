/**
 * R6.6 (direito de exclusão, LGPD): apaga TODO o dado de um tenant — ação
 * irreversível, só pra quem administra o sistema, nunca um botão self-service
 * na UI (ver docs/SEGURANCA.md).
 *
 * Processo: o dono/sócio pede exclusão (fora do app — email, mensagem,
 * etc.), o operador confirma a identidade dele fora de banda, acha o
 * tenantId (ex.: pela tabela `usuarios`/`tenants` via psql ou Drizzle
 * Studio), e roda:
 *
 *   cd app
 *   NODE_OPTIONS="--conditions=react-server" \
 *     npx tsx scripts/excluir-dados-tenant.ts <tenantId>              # dry-run (só conta)
 *   NODE_OPTIONS="--conditions=react-server" \
 *     npx tsx scripts/excluir-dados-tenant.ts <tenantId> --confirmar  # apaga de verdade
 *
 * Depois disso, apagar manualmente a conta correspondente no Supabase Auth
 * (Studio > Authentication > Delete user, ou supabase.auth.admin.deleteUser
 * com a service role key) — esta tabela (`auth.users`) é gerenciada pelo
 * Supabase, não pelo Drizzle, e fica fora desta transação de propósito.
 */
import { contarDadosTenant, excluirDadosTenant } from "../src/db/queries/exclusao";

async function main() {
  const tenantId = process.argv[2];
  const confirmar = process.argv.includes("--confirmar");

  if (!tenantId) {
    console.error("Uso: tsx scripts/excluir-dados-tenant.ts <tenantId> [--confirmar]");
    process.exit(1);
  }

  const contagens = await contarDadosTenant(tenantId);
  const total = Object.values(contagens).reduce((soma, n) => soma + n, 0);

  console.log(`Dados do tenant ${tenantId}:`);
  console.table(contagens);

  if (total === 0) {
    console.log("Nada pra apagar (tenant inexistente ou já vazio).");
    process.exit(0);
  }

  if (!confirmar) {
    console.log(
      `\nDRY-RUN: ${total} linha(s) no total seriam apagadas. ` +
        `Rode de novo com --confirmar pra apagar de verdade (irreversível).`,
    );
    process.exit(0);
  }

  await excluirDadosTenant(tenantId);
  console.log(`\n${total} linha(s) apagada(s). Lembre de apagar a conta em auth.users também (ver cabeçalho deste script).`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[exclusao] falhou:", err);
  process.exit(1);
});

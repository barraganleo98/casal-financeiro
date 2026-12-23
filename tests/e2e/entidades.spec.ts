import { test, expect } from "@playwright/test";

/**
 * R1.1: cadastrar as 4 entidades do cliente-exemplo (PJ1, PJ2, PF dele,
 * PF dela) e confirmar que a visão consolidada soma os saldos iniciais
 * corretamente — o primeiro E2E sugerido em tests/e2e/README.md.
 *
 * Precisa de infra real (Supabase local + Postgres com o schema aplicado
 * + um usuário já provisionado via supabase/seed.sql, já que o cadastro é
 * fechado). Sem E2E_EMAIL/E2E_SENHA no ambiente, pula em vez de fingir
 * que rodou — não há como logar sem esses dois.
 */

const EMAIL = process.env.E2E_EMAIL;
const SENHA = process.env.E2E_SENHA;

test.skip(
  !EMAIL || !SENHA,
  "Requer E2E_EMAIL/E2E_SENHA de um usuário já provisionado (ver supabase/seed.sql) " +
    "contra uma instância Supabase+Postgres real com o schema aplicado.",
);

function nomeUnico(prefixo: string) {
  return `${prefixo} E2E ${Date.now()}`;
}

test("cadastra as 4 entidades do casal e a visão consolidada soma os saldos", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL!);
  await page.getByLabel("Senha").fill(SENHA!);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto("/entidades");

  // lê o saldo consolidado ANTES de criar qualquer coisa — o tenant pode já
  // ter entidades/contas de execuções anteriores, então a asserção certa é
  // sobre o DELTA, não sobre um total absoluto.
  const saldoAntesTexto = await page
    .locator("section", { has: page.getByText("Visão consolidada do casal") })
    .locator("p.text-2xl")
    .innerText();
  const saldoAntes = Number(saldoAntesTexto.replace(/[^\d,-]/g, "").replace(",", "."));

  const pj1 = nomeUnico("PJ1");
  const pj2 = nomeUnico("PJ2");
  const pfDele = nomeUnico("PF Dele");
  const pfDela = nomeUnico("PF Dela");

  const entidades: Array<{ nome: string; tipo: "PJ" | "PF"; saldo: number }> = [
    { nome: pj1, tipo: "PJ", saldo: 10000 },
    { nome: pj2, tipo: "PJ", saldo: 5000 },
    { nome: pfDele, tipo: "PF", saldo: 1500.5 },
    { nome: pfDela, tipo: "PF", saldo: 2500.5 },
  ];

  const novaEntidadeForm = page.locator("form", { has: page.getByRole("button", { name: "Criar entidade" }) });

  for (const entidade of entidades) {
    await novaEntidadeForm.getByPlaceholder("Nome (ex.: Empresa X, João PF)").fill(entidade.nome);
    await novaEntidadeForm.locator('select[name="tipo"]').selectOption(entidade.tipo);
    await novaEntidadeForm.getByRole("button", { name: "Criar entidade" }).click();
    await expect(page.getByText(entidade.nome, { exact: false })).toBeVisible();
  }

  let somaEsperada = 0;
  for (const entidade of entidades) {
    const cartaoEntidade = page.locator("div.rounded.border", { hasText: entidade.nome });
    const formConta = cartaoEntidade.locator("form", { has: page.getByPlaceholder("Nome do banco") });
    await formConta.getByPlaceholder("Nome do banco").fill("Banco Teste");
    await formConta.getByPlaceholder("Saldo inicial").fill(String(entidade.saldo));
    await formConta.getByRole("button", { name: "+ Conta" }).click();
    await expect(cartaoEntidade.getByText("Banco Teste", { exact: false })).toBeVisible();
    somaEsperada += entidade.saldo;
  }

  const saldoDepoisTexto = await page
    .locator("section", { has: page.getByText("Visão consolidada do casal") })
    .locator("p.text-2xl")
    .innerText();
  const saldoDepois = Number(saldoDepoisTexto.replace(/[^\d,-]/g, "").replace(",", "."));

  expect(saldoDepois - saldoAntes).toBeCloseTo(somaEsperada, 2);
});

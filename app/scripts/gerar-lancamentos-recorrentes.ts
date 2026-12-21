/**
 * R7.2 (Recorrentes): gera o lançamento do mês pra cada recorrente ativa
 * (aluguel, assinatura, salário fixo etc.) cujo dia já chegou e que ainda
 * não tem lançamento neste mês.
 *
 * No legado (legacy/casal-financeiro.html:1173-1210) isso era manual: a
 * pessoa clicava "Lançar mês" em cada recorrente (`lancarRecorrente`,
 * linha 1187), e `recorrenteLancadaNoMes` (linha 1184) checava se já
 * tinha clicado naquele mês pra trocar o botão por "Lançada ✓". Este
 * script automatiza exatamente essa mesma checagem (ver
 * existeLancamentoRecorrenteNoMes) pra rodar sozinho via cron, em vez de
 * depender de alguém lembrar de abrir o app e clicar em cada uma todo mês.
 *
 * Rotina operacional (não request de usuário) — roda POR TENANT, não pra
 * todos de uma vez. Isso não é preguiça: `app_maintenance` (a role que
 * bypassa RLS pra rotina cross-tenant, ver app/src/db/maintenance.ts)
 * só tem GRANT em log_acesso DE PROPÓSITO (R6.5) — listar "todos os
 * tenants" pra rodar isso automaticamente exigiria dar bypass de RLS
 * também em recorrentes/lancamentos/entidades/contas_bancarias/
 * categorias, alargando o raio de um bug nessa role de "só vaza log" pra
 * "vaza lançamento financeiro de qualquer tenant". Por isso usa o role
 * app_runtime normal via withTenant, um tenant por vez — mesmo padrão de
 * scripts/excluir-dados-tenant.ts e scripts/migrar-legado-xlsx.ts. Pra
 * mais de um tenant, chame o script uma vez por tenantId (no cron do
 * operador, uma linha por tenant).
 *
 * Uso (rodar 1x/dia, via cron do operador):
 *   cd app
 *   NODE_OPTIONS="--conditions=react-server" npx tsx scripts/gerar-lancamentos-recorrentes.ts <tenantId>
 *
 * Idempotente: se já existe lançamento desta recorrente neste mês (ver
 * existeLancamentoRecorrenteNoMes), pula — rodar várias vezes no mês não
 * duplica. Dia 31 numa recorrente e mês sem dia 31 (fev, abr...) usa o
 * último dia do mês.
 */
import { listRecorrentesAtivas } from "../src/db/queries/recorrentes";
import { createLancamentoRecorrente, existeLancamentoRecorrenteNoMes } from "../src/db/queries/lancamentos";

async function main() {
  const tenantId = process.argv[2];
  if (!tenantId) {
    console.error("Uso: tsx scripts/gerar-lancamentos-recorrentes.ts <tenantId>");
    process.exit(1);
  }

  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth() + 1; // 1-12
  const ultimoDiaDoMes = new Date(ano, mes, 0).getDate();

  const recorrentes = await listRecorrentesAtivas(tenantId);
  let gerados = 0;
  let puladosAindaNaoChegouODia = 0;
  let puladosJaGerado = 0;

  for (const r of recorrentes) {
    const diaAlvo = Math.min(r.dia, ultimoDiaDoMes);
    if (hoje.getDate() < diaAlvo) {
      puladosAindaNaoChegouODia++;
      continue;
    }

    if (await existeLancamentoRecorrenteNoMes(tenantId, r.id, ano, mes)) {
      puladosJaGerado++;
      continue;
    }

    const dataIso = `${ano}-${String(mes).padStart(2, "0")}-${String(diaAlvo).padStart(2, "0")}`;
    const criado = await createLancamentoRecorrente(tenantId, {
      entidadeId: r.entidadeId,
      contaBancariaId: r.contaBancariaId,
      recorrenteId: r.id,
      data: dataIso,
      valorAbsoluto: r.valor,
      tipo: r.tipo as "receita" | "despesa",
      descricao: r.nome,
      categoriaId: r.categoriaId,
    });
    if (criado) gerados++;
    else puladosJaGerado++; // hash_dedup pegou antes da checagem por mês (corrida rara)
  }

  console.log(
    `[gerar-recorrentes] tenant=${tenantId} ${ano}-${String(mes).padStart(2, "0")}: ` +
      `${gerados} gerado(s), ${puladosJaGerado} já existia(m), ${puladosAindaNaoChegouODia} ainda não chegou o dia.`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("[gerar-recorrentes] falhou:", err);
  process.exit(1);
});

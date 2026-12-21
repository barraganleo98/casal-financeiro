import { requireUsuario } from "@/lib/auth";
import { listEntidades } from "@/db/queries/entidades";
import {
  listLancamentosParaRelatorio,
  getSaldoInicialTotal,
  getContaCorrenteSocios,
} from "@/db/queries/relatorios";
import {
  calcularDRE,
  somarProLaboreELucro,
  somarRendaPorTipoEntidade,
  detectarDespesaPessoalNaPJ,
} from "@/lib/relatorios/dre";
import { agruparFluxoCaixaPorMes } from "@/lib/relatorios/fluxo-caixa";

function formatBRL(valor: number | string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default async function RelatoriosPage({
  searchParams,
}: {
  searchParams: Promise<{ ano?: string }>;
}) {
  const usuario = await requireUsuario();
  const { ano: anoParam } = await searchParams;
  const ano = Number(anoParam) || new Date().getFullYear();

  const [entidades, lancamentosDoAno, saldoInicial, contaCorrenteSocios] = await Promise.all([
    listEntidades(usuario.tenantId),
    listLancamentosParaRelatorio(usuario.tenantId, ano),
    getSaldoInicialTotal(usuario.tenantId),
    getContaCorrenteSocios(usuario.tenantId),
  ]);

  const entidadesPJ = entidades.filter((e) => e.tipo === "PJ");
  const { rendaPF, rendaPJ } = somarRendaPorTipoEntidade(lancamentosDoAno);
  const fluxo = agruparFluxoCaixaPorMes(lancamentosDoAno, saldoInicial);
  const alertasDespesaPessoal = detectarDespesaPessoalNaPJ(lancamentosDoAno);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Relatórios — {ano}</h1>
        <div className="flex items-center gap-4">
          <a href="/conciliacao" className="text-sm underline">
            ← Conciliação
          </a>
          <form method="get" className="flex gap-1">
            <input
              name="ano"
              type="number"
              defaultValue={ano}
              className="w-20 rounded border px-2 py-1 text-sm"
            />
            <button type="submit" className="rounded border px-2 py-1 text-sm">
              Ver
            </button>
          </form>
        </div>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Renda do casal — PF vs PJ (R5.3)</h2>
        <div className="flex gap-6 text-sm">
          <span>PF: <strong>{formatBRL(rendaPF)}</strong></span>
          <span>PJ: <strong>{formatBRL(rendaPJ)}</strong></span>
        </div>
      </section>

      {alertasDespesaPessoal.length > 0 && (
        <section className="rounded border border-amber-400 bg-amber-50 p-3">
          <h2 className="font-semibold text-amber-800">
            ⚠ Despesa pessoal paga por uma PJ (R5.6)
          </h2>
          <p className="text-sm text-amber-700">
            {alertasDespesaPessoal.length} lançamento(s) classificado(s) como despesa
            pessoal mas pagos por conta de uma pessoa jurídica neste ano.
          </p>
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">DRE simplificado por CNPJ (R5.1, R5.4)</h2>
        {entidadesPJ.map((e) => {
          const lancDaEntidade = lancamentosDoAno.filter((l) => l.entidadeId === e.id);
          const dre = calcularDRE(lancDaEntidade);
          const { proLabore, lucroDistribuido } = somarProLaboreELucro(lancDaEntidade);
          return (
            <div key={e.id} className="rounded border p-3 text-sm">
              <h3 className="font-medium">{e.nome}</h3>
              <table className="mt-2 w-full">
                <tbody>
                  {Object.entries(dre.porClassificacao).map(([classificacao, valor]) => (
                    <tr key={classificacao} className="border-b">
                      <td className="py-1 text-neutral-500">{classificacao}</td>
                      <td className="text-right">{formatBRL(valor)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-1">Resultado líquido</td>
                    <td className="text-right">{formatBRL(dre.resultadoLiquido)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-2 text-xs text-neutral-500">
                Pró-labore no ano: {formatBRL(proLabore)} · Lucro distribuído: {formatBRL(lucroDistribuido)}
              </p>
              <a
                href={`/api/export?entidadeId=${e.id}&ano=${ano}`}
                className="mt-2 inline-block text-xs underline"
              >
                Exportar CSV pro contador (R5.7)
              </a>
            </div>
          );
        })}
        {entidadesPJ.length === 0 && (
          <p className="text-neutral-400">Nenhuma entidade PJ cadastrada.</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Fluxo de caixa realizado (R5.2)</h2>
        <p className="text-xs text-neutral-500">
          Só &quot;realizado&quot; — &quot;projetado&quot; ainda não existe (precisa do motor de
          recorrentes, ver docs/REQUISITOS.md R7.2).
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-neutral-500">
              <th className="py-1">Mês</th>
              <th className="text-right">Entradas</th>
              <th className="text-right">Saídas</th>
              <th className="text-right">Saldo do mês</th>
              <th className="text-right">Saldo acumulado</th>
            </tr>
          </thead>
          <tbody>
            {fluxo.map((m) => (
              <tr key={m.mes} className="border-b">
                <td className="py-1">{m.mes}</td>
                <td className="text-right text-green-700">{formatBRL(m.entradas)}</td>
                <td className="text-right text-red-600">{formatBRL(m.saidas)}</td>
                <td className="text-right">{formatBRL(m.saldoMes)}</td>
                <td className="text-right font-medium">{formatBRL(m.saldoAcumulado)}</td>
              </tr>
            ))}
            {fluxo.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-neutral-400">
                  Nenhum lançamento neste ano.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Conta-corrente de sócios (R5.5)</h2>
        <p className="text-xs text-neutral-500">
          Saldo positivo = o sócio deve à empresa (mútuo concedido menos
          devolução menos aporte).
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-neutral-500">
              <th className="py-1">Entidade (PJ)</th>
              <th>Sócio</th>
              <th className="text-right">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {contaCorrenteSocios.map((s) => (
              <tr key={`${s.entidadeId}-${s.pessoaId}`} className="border-b">
                <td className="py-1">{s.entidadeNome}</td>
                <td>{s.pessoaNome}</td>
                <td className="text-right">{formatBRL(s.saldo)}</td>
              </tr>
            ))}
            {contaCorrenteSocios.length === 0 && (
              <tr>
                <td colSpan={3} className="py-4 text-center text-neutral-400">
                  Nenhum mútuo/aporte registrado ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}

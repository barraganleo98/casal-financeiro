import { requireUsuario } from "@/lib/auth";
import { NavBar } from "@/components/nav";
import { listEntidades } from "@/db/queries/entidades";
import { listContasBancarias } from "@/db/queries/contas-bancarias";
import { listLancamentos } from "@/db/queries/lancamentos";
import { listRecorrentesAtivas } from "@/db/queries/recorrentes";
import { listMetas, listReservas, totalReserva } from "@/db/queries/metas";
import { calcularPatrimonio, fluxoCaixaProjetado } from "@/db/queries/patrimonio";

function formatBRL(valor: number | string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatData(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("pt-BR");
}

export default async function DashboardPage() {
  const usuario = await requireUsuario();

  const [entidades, contas, lancamentos, recorrentes, metas, reservas, patrimonio, fluxo] = await Promise.all([
    listEntidades(usuario.tenantId),
    listContasBancarias(usuario.tenantId),
    listLancamentos(usuario.tenantId),
    listRecorrentesAtivas(usuario.tenantId),
    listMetas(usuario.tenantId),
    listReservas(usuario.tenantId),
    calcularPatrimonio(usuario.tenantId),
    fluxoCaixaProjetado(usuario.tenantId),
  ]);

  const reservasComTotal = await Promise.all(
    reservas.map(async (r) => ({ reserva: r, total: await totalReserva(usuario.tenantId, r.id) })),
  );

  const saldoInicialConsolidado = contas.reduce((soma, c) => soma + Number(c.saldoInicial), 0);
  const lancamentosRecentes = lancamentos.slice(0, 6);

  return (
    <>
      <NavBar current="/dashboard" usuario={usuario} />
      <main className="mx-auto flex max-w-6xl flex-col gap-8 p-6">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">Olá, {usuario.nome.split(" ")[0]} 👋</h1>
          <p className="text-sm text-neutral-500">Visão geral das finanças do casal.</p>
        </div>

        {entidades.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm text-neutral-600">
            Você ainda não cadastrou nenhuma entidade. Comece por{" "}
            <a href="/entidades" className="font-medium underline">
              Entidades
            </a>{" "}
            criando uma PF ou PJ e uma conta bancária.
          </div>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card
                titulo="Patrimônio líquido"
                valor={formatBRL(patrimonio.liquido)}
                cor={patrimonio.liquido >= 0 ? "text-emerald-600" : "text-red-600"}
                emoji="📈"
              />
              <Card
                titulo="Fluxo mensal projetado"
                valor={formatBRL(fluxo.liquidoMensal)}
                cor={fluxo.liquidoMensal >= 0 ? "text-emerald-600" : "text-red-600"}
                emoji="🔄"
              />
              <Card
                titulo="Reserva de emergência"
                valor={formatBRL(reservasComTotal.reduce((s, r) => s + r.total, 0))}
                cor="text-sky-600"
                emoji="🛟"
              />
              <Card
                titulo="Saldo inicial consolidado"
                valor={formatBRL(saldoInicialConsolidado)}
                cor="text-neutral-700"
                emoji="🏦"
              />
            </section>

            <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-5 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-neutral-900">Últimos lançamentos</h2>
                  <a href="/lancamentos" className="text-sm text-neutral-500 underline">
                    Ver todos →
                  </a>
                </div>
                {lancamentosRecentes.length === 0 ? (
                  <p className="text-sm text-neutral-400">Nenhum lançamento ainda.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-neutral-100">
                    {lancamentosRecentes.map((l) => (
                      <li key={l.id} className="flex items-center justify-between py-2 text-sm">
                        <div className="flex flex-col">
                          <span className="font-medium text-neutral-800">
                            {l.descricao || l.descricaoOriginal || "(sem descrição)"}
                          </span>
                          <span className="text-neutral-400">{formatData(l.data)}</span>
                        </div>
                        <span
                          className={
                            "font-semibold " + (Number(l.valor) < 0 ? "text-red-600" : "text-emerald-600")
                          }
                        >
                          {formatBRL(l.valor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-neutral-900">Recorrentes ativas</h2>
                  <a href="/recorrentes" className="text-sm text-neutral-500 underline">
                    Ver →
                  </a>
                </div>
                {recorrentes.length === 0 ? (
                  <p className="text-sm text-neutral-400">Nenhuma recorrente cadastrada.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-neutral-100">
                    {recorrentes.map((r) => (
                      <li key={r.id} className="flex items-center justify-between py-2 text-sm">
                        <span className="text-neutral-800">
                          {r.nome} <span className="text-neutral-400">(dia {r.dia})</span>
                        </span>
                        <span
                          className={
                            "font-semibold " + (r.tipo === "despesa" ? "text-red-600" : "text-emerald-600")
                          }
                        >
                          {r.tipo === "despesa" ? "-" : "+"}
                          {formatBRL(r.valor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-neutral-900">Metas</h2>
                  <a href="/metas" className="text-sm text-neutral-500 underline">
                    Ver →
                  </a>
                </div>
                {metas.length === 0 ? (
                  <p className="text-sm text-neutral-400">Nenhuma meta cadastrada.</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {metas.map((m) => {
                      const pct = Math.min(100, (Number(m.valorAtual) / Number(m.valorAlvo)) * 100);
                      return (
                        <li key={m.id} className="flex flex-col gap-1 text-sm">
                          <div className="flex justify-between">
                            <span className="text-neutral-800">{m.nome}</span>
                            <span className="text-neutral-500">
                              {formatBRL(m.valorAtual)} / {formatBRL(m.valorAlvo)}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                            <div className="h-full rounded-full bg-neutral-900" style={{ width: `${pct}%` }} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-5">
                <h2 className="font-semibold text-neutral-900">Entidades &amp; contas</h2>
                <ul className="flex flex-col divide-y divide-neutral-100">
                  {entidades.map((e) => (
                    <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                      <span className="text-neutral-800">
                        {e.nome} <span className="text-neutral-400">({e.tipo})</span>
                      </span>
                      <span className="text-neutral-500">
                        {contas.filter((c) => c.entidadeId === e.id).length} conta(s)
                      </span>
                    </li>
                  ))}
                </ul>
                <a href="/entidades" className="text-sm text-neutral-500 underline">
                  Gerenciar →
                </a>
              </div>
            </section>
          </>
        )}
      </main>
    </>
  );
}

function Card({
  titulo,
  valor,
  cor,
  emoji,
}: {
  titulo: string;
  valor: string;
  cor: string;
  emoji: string;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 p-5">
      <div className="flex items-center gap-2 text-sm text-neutral-500">
        <span>{emoji}</span>
        <span>{titulo}</span>
      </div>
      <div className={"mt-2 text-2xl font-bold " + cor}>{valor}</div>
    </div>
  );
}

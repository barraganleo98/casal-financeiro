import { requireUsuario } from "@/lib/auth";
import { listPessoas } from "@/db/queries/pessoas";
import {
  listMetas,
  listReservas,
  listMovimentosReserva,
  totalReserva,
  mediaDespesasMensais,
} from "@/db/queries/metas";
import { NovaMetaForm, NovaReservaForm, NovoMovimentoReservaForm } from "./forms";
import { ajustarMetaAction, removerMetaAction, removerMovimentoReservaAction } from "./actions";

function formatBRL(valor: number | string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatData(data: string) {
  return data.split("-").reverse().join("/");
}

export default async function MetasPage() {
  const usuario = await requireUsuario();
  const [pessoas, metas, reservas, mediaDespesas] = await Promise.all([
    listPessoas(usuario.tenantId),
    listMetas(usuario.tenantId),
    listReservas(usuario.tenantId),
    mediaDespesasMensais(usuario.tenantId),
  ]);

  const reservasComDados = await Promise.all(
    reservas.map(async (r) => ({
      reserva: r,
      total: await totalReserva(usuario.tenantId, r.id),
      movimentos: await listMovimentosReserva(usuario.tenantId, r.id),
    })),
  );

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Metas &amp; Reserva</h1>
        <a href="/lancamentos" className="text-sm underline">
          ← Lançamentos
        </a>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">🛟 Reserva de emergência</h2>
        <NovaReservaForm />

        {reservasComDados.length === 0 && (
          <p className="text-neutral-500">Nenhuma reserva cadastrada ainda.</p>
        )}

        {reservasComDados.map(({ reserva, total, movimentos }) => {
          const pct = reserva.valorAlvo ? Math.min(100, (total / Number(reserva.valorAlvo)) * 100) : 0;
          const meses = mediaDespesas > 0 ? (total / mediaDespesas).toFixed(1) : "—";
          return (
            <div key={reserva.id} className="flex flex-col gap-3 rounded border p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{reserva.nome}</h3>
                {reserva.prazo && <span className="text-xs text-neutral-500">até {formatData(reserva.prazo)}</span>}
              </div>

              <div className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <div className="text-neutral-500">Total guardado</div>
                  <div className="font-semibold">{formatBRL(total)}</div>
                </div>
                <div>
                  <div className="text-neutral-500">Meta</div>
                  <div className="font-semibold">{reserva.valorAlvo ? formatBRL(reserva.valorAlvo) : "—"}</div>
                </div>
                <div>
                  <div className="text-neutral-500">Meses de despesas cobertos</div>
                  <div className="font-semibold">{meses}</div>
                </div>
              </div>

              {reserva.valorAlvo && (
                <div className="h-2 overflow-hidden rounded bg-neutral-200">
                  <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
                </div>
              )}

              <NovoMovimentoReservaForm reservaId={reserva.id} pessoas={pessoas} />

              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-neutral-500">
                    <th className="py-1">Data</th>
                    <th>Tipo</th>
                    <th className="text-right">Valor</th>
                    <th>Origem</th>
                    <th>Local</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {movimentos.map((m) => (
                    <tr key={m.id} className="border-b">
                      <td className="py-1">{formatData(m.data)}</td>
                      <td>{m.tipo}</td>
                      <td className={`text-right ${m.tipo === "retirada" ? "text-red-600" : "text-green-700"}`}>
                        {m.tipo === "retirada" ? "−" : "+"}
                        {formatBRL(m.valor)}
                      </td>
                      <td>{m.origem ?? "—"}</td>
                      <td>{m.local ?? "—"}</td>
                      <td>
                        <form action={removerMovimentoReservaAction}>
                          <input type="hidden" name="movimentoId" value={m.id} />
                          <button type="submit" className="text-xs text-neutral-500 underline">
                            remover
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                  {movimentos.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-neutral-400">
                        Nenhum movimento ainda.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          );
        })}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">🏆 Metas</h2>
        <NovaMetaForm />

        {metas.length === 0 && <p className="text-neutral-500">Nenhuma meta cadastrada ainda.</p>}

        {metas.map((m) => {
          const pct = Math.min(100, (Number(m.valorAtual) / Number(m.valorAlvo)) * 100);
          const concluida = Number(m.valorAtual) >= Number(m.valorAlvo);
          return (
            <div key={m.id} className="flex flex-col gap-2 rounded border p-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold">{m.nome}</span>{" "}
                  {concluida && <span className="text-xs text-emerald-700">Concluída ✓</span>}{" "}
                  {m.prazo && <span className="text-xs text-neutral-500">até {formatData(m.prazo)}</span>}
                </div>
                <form action={removerMetaAction}>
                  <input type="hidden" name="metaId" value={m.id} />
                  <button type="submit" className="text-xs text-neutral-500 underline">
                    remover
                  </button>
                </form>
              </div>
              <div className="flex items-center justify-between text-sm text-neutral-500">
                <span>
                  {formatBRL(m.valorAtual)} de {formatBRL(m.valorAlvo)}
                </span>
                <span className="font-semibold text-neutral-700">{pct.toFixed(0)}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded bg-neutral-200">
                <div className="h-full bg-black" style={{ width: `${pct}%` }} />
              </div>
              <form action={ajustarMetaAction} className="flex gap-2">
                <input type="hidden" name="metaId" value={m.id} />
                <input
                  name="delta"
                  placeholder="valor"
                  inputMode="decimal"
                  className="flex-1 rounded border px-3 py-1 text-sm"
                />
                <button type="submit" name="sinal" value="1" className="rounded border px-3 py-1 text-sm">
                  ＋ Guardar
                </button>
                <button type="submit" name="sinal" value="-1" className="rounded border px-3 py-1 text-sm">
                  − Retirar
                </button>
              </form>
            </div>
          );
        })}
      </section>
    </main>
  );
}

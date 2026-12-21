import { requireUsuario } from "@/lib/auth";
import { listPatrimonioItens, calcularPatrimonio, fluxoCaixaProjetado } from "@/db/queries/patrimonio";
import { NovoPatrimonioItemForm } from "./form";
import { removerPatrimonioItemAction } from "./actions";

function formatBRL(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default async function PatrimonioPage() {
  const usuario = await requireUsuario();
  const [itens, patrimonio, fluxo] = await Promise.all([
    listPatrimonioItens(usuario.tenantId),
    calcularPatrimonio(usuario.tenantId),
    fluxoCaixaProjetado(usuario.tenantId),
  ]);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Patrimônio líquido</h1>
        <a href="/lancamentos" className="text-sm underline">
          ← Lançamentos
        </a>
      </header>

      <p className="text-sm text-neutral-500">
        A foto real: tudo que você tem menos tudo que você deve. Inclui reserva de emergência e metas
        automaticamente.{" "}
        <strong>Não inclui investimentos</strong> — essa tabela ainda não existe no sistema (ver docs/SEGURANCA.md).
      </p>

      <div className="grid grid-cols-3 gap-4">
        <div className="rounded border p-4">
          <div className="text-sm text-neutral-500">🟢 Ativos (o que você tem)</div>
          <div className="text-lg font-semibold text-green-700">{formatBRL(patrimonio.ativos)}</div>
        </div>
        <div className="rounded border p-4">
          <div className="text-sm text-neutral-500">🔴 Dívidas (o que você deve)</div>
          <div className="text-lg font-semibold text-red-600">{formatBRL(patrimonio.dividas)}</div>
        </div>
        <div className="rounded border p-4">
          <div className="text-sm text-neutral-500">💎 Patrimônio líquido</div>
          <div className={`text-lg font-semibold ${patrimonio.liquido >= 0 ? "text-blue-700" : "text-red-600"}`}>
            {formatBRL(patrimonio.liquido)}
          </div>
        </div>
      </div>

      <NovoPatrimonioItemForm />

      <section>
        <h2 className="mb-2 font-semibold">Composição</h2>
        <table className="w-full text-sm">
          <tbody>
            {patrimonio.composicao.map((c) => (
              <tr key={c.nome} className="border-b">
                <td className="py-1">{c.nome}</td>
                <td className="text-right">{formatBRL(c.valor)}</td>
              </tr>
            ))}
            {patrimonio.composicao.length === 0 && (
              <tr>
                <td className="py-4 text-center text-neutral-400">Nenhum item ainda.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Itens cadastrados</h2>
        <table className="w-full text-sm">
          <tbody>
            {itens.map((item) => (
              <tr key={item.id} className="border-b">
                <td className="py-1">
                  {item.tipo === "divida" ? "🔴" : "🟢"} {item.nome}
                </td>
                <td className={`text-right ${item.tipo === "divida" ? "text-red-600" : "text-green-700"}`}>
                  {item.tipo === "divida" ? "−" : ""}
                  {formatBRL(Number(item.valor))}
                </td>
                <td>
                  <form action={removerPatrimonioItemAction}>
                    <input type="hidden" name="itemId" value={item.id} />
                    <button type="submit" className="text-xs text-neutral-500 underline">
                      remover
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {itens.length === 0 && (
              <tr>
                <td colSpan={3} className="py-4 text-center text-neutral-400">
                  Reserva e metas já contam. Adicione imóveis, carro, dívidas etc. acima.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">📅 Fluxo de caixa projetado (mensal)</h2>
        <p className="mb-2 text-xs text-neutral-500">
          Recorrentes ativas (receita − despesa) − média de despesas dos últimos 3 meses fechados. Não inclui renda
          fixa por pessoa — esse dado não existe no sistema atual (ver docs/SEGURANCA.md).
        </p>
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-neutral-500">Recorrentes (receita − despesa)</div>
            <div className="font-semibold">{formatBRL(fluxo.recorrenteReceita - fluxo.recorrenteDespesa)}</div>
          </div>
          <div>
            <div className="text-neutral-500">Média de despesas (3 meses)</div>
            <div className="font-semibold">{formatBRL(fluxo.mediaDespesas)}</div>
          </div>
          <div>
            <div className="text-neutral-500">Líquido mensal estimado</div>
            <div className={`font-semibold ${fluxo.liquidoMensal >= 0 ? "text-green-700" : "text-red-600"}`}>
              {formatBRL(fluxo.liquidoMensal)}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

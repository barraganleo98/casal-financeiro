import { requireUsuario } from "@/lib/auth";
import { listEntidades } from "@/db/queries/entidades";
import { listContasBancarias } from "@/db/queries/contas-bancarias";
import { listCategorias } from "@/db/queries/categorias";
import { listLancamentos } from "@/db/queries/lancamentos";
import { NovoLancamentoForm } from "./form";
import { criarCategoriaAction } from "./actions";

function formatBRL(valor: string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatData(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("pt-BR");
}

export default async function LancamentosPage() {
  const usuario = await requireUsuario();
  const [entidades, contas, categorias, lancamentos] = await Promise.all([
    listEntidades(usuario.tenantId),
    listContasBancarias(usuario.tenantId),
    listCategorias(usuario.tenantId),
    listLancamentos(usuario.tenantId),
  ]);

  const nomeEntidade = new Map(entidades.map((e) => [e.id, e.nome]));
  const nomeConta = new Map(contas.map((c) => [c.id, c.bancoNome]));

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Lançamentos</h1>
        <div className="flex gap-4">
          <a href="/entidades" className="text-sm underline">
            ← Entidades
          </a>
          <a href="/importar" className="text-sm underline">
            Importar extrato →
          </a>
          <a href="/classificacao" className="text-sm underline">
            Classificação →
          </a>
          <a href="/recorrentes" className="text-sm underline">
            Recorrentes →
          </a>
          <a href="/metas" className="text-sm underline">
            Metas &amp; Reserva →
          </a>
          <a href="/patrimonio" className="text-sm underline">
            Patrimônio →
          </a>
        </div>
      </header>

      {entidades.length === 0 ? (
        <p className="text-neutral-500">
          Cadastre pelo menos uma entidade e uma conta bancária em /entidades
          antes de lançar algo.
        </p>
      ) : (
        <NovoLancamentoForm entidades={entidades} contas={contas} categorias={categorias} />
      )}

      <form action={criarCategoriaAction} className="flex gap-2">
        <input
          name="nome"
          placeholder="Nova categoria"
          className="rounded border px-2 py-1 text-sm"
        />
        <button type="submit" className="rounded border px-2 py-1 text-sm">
          + Categoria
        </button>
      </form>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Histórico</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-neutral-500">
              <th className="py-1">Data</th>
              <th>Entidade</th>
              <th>Conta</th>
              <th>Descrição</th>
              <th>Classificação</th>
              <th className="text-right">Valor</th>
            </tr>
          </thead>
          <tbody>
            {lancamentos.map((l) => (
              <tr key={l.id} className="border-b">
                <td className="py-1">{formatData(l.data)}</td>
                <td>{nomeEntidade.get(l.entidadeId) ?? "—"}</td>
                <td>{nomeConta.get(l.contaBancariaId) ?? "—"}</td>
                <td>{l.descricao}</td>
                <td className="text-neutral-500">{l.classificacao}</td>
                <td
                  className={`text-right ${Number(l.valor) < 0 ? "text-red-600" : "text-green-700"}`}
                >
                  {formatBRL(l.valor)}
                </td>
              </tr>
            ))}
            {lancamentos.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-center text-neutral-400">
                  Nenhum lançamento ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}

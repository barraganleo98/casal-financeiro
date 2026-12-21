import { requireUsuario } from "@/lib/auth";
import { listEntidades } from "@/db/queries/entidades";
import { listContasBancarias } from "@/db/queries/contas-bancarias";
import { listCategorias } from "@/db/queries/categorias";
import { listRecorrentes } from "@/db/queries/recorrentes";
import { NovaRecorrenteForm } from "./form";
import { desativarRecorrenteAction } from "./actions";

function formatBRL(valor: string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default async function RecorrentesPage() {
  const usuario = await requireUsuario();
  const [entidades, contas, categorias, recorrentes] = await Promise.all([
    listEntidades(usuario.tenantId),
    listContasBancarias(usuario.tenantId),
    listCategorias(usuario.tenantId),
    listRecorrentes(usuario.tenantId),
  ]);

  const nomeEntidade = new Map(entidades.map((e) => [e.id, e.nome]));
  const nomeConta = new Map(contas.map((c) => [c.id, c.bancoNome]));

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Recorrentes</h1>
        <div className="flex gap-4">
          <a href="/lancamentos" className="text-sm underline">
            ← Lançamentos
          </a>
        </div>
      </header>

      <p className="text-sm text-neutral-500">
        Aluguel, assinaturas, salário fixo etc. O lançamento do mês é gerado
        sozinho (app/scripts/gerar-lancamentos-recorrentes.ts, via cron do
        operador) assim que o dia chega — não precisa clicar em nada aqui
        todo mês.
      </p>

      {entidades.length === 0 ? (
        <p className="text-neutral-500">
          Cadastre pelo menos uma entidade e uma conta bancária em /entidades
          antes de criar uma recorrente.
        </p>
      ) : (
        <NovaRecorrenteForm entidades={entidades} contas={contas} categorias={categorias} />
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Cadastradas</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-neutral-500">
              <th className="py-1">Nome</th>
              <th>Entidade</th>
              <th>Conta</th>
              <th>Dia</th>
              <th className="text-right">Valor</th>
              <th></th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {recorrentes.map((r) => (
              <tr key={r.id} className="border-b">
                <td className="py-1">{r.nome}</td>
                <td>{nomeEntidade.get(r.entidadeId) ?? "—"}</td>
                <td>{nomeConta.get(r.contaBancariaId) ?? "—"}</td>
                <td>{r.dia}</td>
                <td className={`text-right ${r.tipo === "despesa" ? "text-red-600" : "text-green-700"}`}>
                  {r.tipo === "despesa" ? "−" : "+"}
                  {formatBRL(r.valor)}
                </td>
                <td className="text-neutral-500">{r.ativo ? "ativa" : "pausada"}</td>
                <td>
                  {r.ativo && (
                    <form action={desativarRecorrenteAction}>
                      <input type="hidden" name="recorrenteId" value={r.id} />
                      <button type="submit" className="text-xs text-neutral-500 underline">
                        pausar
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
            {recorrentes.length === 0 && (
              <tr>
                <td colSpan={7} className="py-4 text-center text-neutral-400">
                  Nenhuma recorrente cadastrada ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}

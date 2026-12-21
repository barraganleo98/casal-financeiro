import { requireUsuario } from "@/lib/auth";
import { listPessoas } from "@/db/queries/pessoas";
import { listEntidades } from "@/db/queries/entidades";
import { listContasBancarias } from "@/db/queries/contas-bancarias";
import { BotPessoaForm } from "./bot-pessoa-form";
import {
  criarPessoaAction,
  criarEntidadeAction,
  criarContaBancariaAction,
  signOutAction,
} from "./actions";

function formatBRL(valor: string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default async function EntidadesPage() {
  const usuario = await requireUsuario();
  const [pessoas, entidades, contas] = await Promise.all([
    listPessoas(usuario.tenantId),
    listEntidades(usuario.tenantId),
    listContasBancarias(usuario.tenantId),
  ]);

  const contasPorEntidade = new Map<string, typeof contas>();
  for (const conta of contas) {
    const lista = contasPorEntidade.get(conta.entidadeId) ?? [];
    lista.push(conta);
    contasPorEntidade.set(conta.entidadeId, lista);
  }

  // Saldo "consolidado" aqui é só a soma dos saldos iniciais das contas —
  // ainda não há lançamentos (R2), então isso NÃO é o saldo atual real.
  const saldoConsolidado = contas.reduce((soma, c) => soma + Number(c.saldoInicial), 0);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Entidades</h1>
          <p className="text-sm text-neutral-500">
            Logado como {usuario.nome} ({usuario.papel})
          </p>
        </div>
        <div className="flex items-center gap-4">
          <a href="/lancamentos" className="text-sm underline">
            Lançamentos →
          </a>
          <form action={signOutAction}>
            <button type="submit" className="text-sm text-neutral-500 underline">
              Sair
            </button>
          </form>
        </div>
      </header>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Visão consolidada do casal</h2>
        <p className="text-sm text-neutral-500">
          Soma do saldo inicial de todas as contas de todas as entidades
          ativas. Vira saldo real quando os lançamentos (R2) existirem.
        </p>
        <p className="mt-2 text-2xl font-bold">{formatBRL(String(saldoConsolidado))}</p>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">Pessoas</h2>
        <div className="flex flex-col gap-3 text-sm">
          {pessoas.map((p) => (
            <div key={p.id} className="rounded border p-2">
              <span className="font-medium">{p.nome}</span>
              <BotPessoaForm pessoa={p} entidades={entidades} contas={contas} />
            </div>
          ))}
          {pessoas.length === 0 && (
            <p className="text-neutral-400">Nenhuma pessoa cadastrada ainda.</p>
          )}
        </div>
        <form action={criarPessoaAction} className="flex gap-2">
          <input
            name="nome"
            placeholder="Nome da pessoa"
            required
            className="flex-1 rounded border px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded bg-black px-3 py-2 text-sm text-white">
            Adicionar
          </button>
        </form>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">Entidades (PJ / PF)</h2>
        <div className="flex flex-col gap-3">
          {entidades.map((e) => (
            <div key={e.id} className="rounded border p-3">
              <div className="flex items-center justify-between">
                <span className="font-medium">
                  {e.nome} <span className="text-neutral-400">({e.tipo})</span>
                </span>
                {e.documento && <span className="text-sm text-neutral-500">{e.documento}</span>}
              </div>
              <ul className="mt-2 flex flex-col gap-1 text-sm text-neutral-600">
                {(contasPorEntidade.get(e.id) ?? []).map((c) => (
                  <li key={c.id}>
                    {c.bancoNome} · {c.tipo} · saldo inicial {formatBRL(c.saldoInicial)}
                  </li>
                ))}
                {(contasPorEntidade.get(e.id) ?? []).length === 0 && (
                  <li className="text-neutral-400">Nenhuma conta bancária ainda.</li>
                )}
              </ul>
              <form action={criarContaBancariaAction} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="entidadeId" value={e.id} />
                <input
                  name="bancoNome"
                  placeholder="Nome do banco"
                  required
                  className="rounded border px-2 py-1 text-sm"
                />
                <input
                  name="saldoInicial"
                  placeholder="Saldo inicial"
                  inputMode="decimal"
                  defaultValue="0"
                  className="w-32 rounded border px-2 py-1 text-sm"
                />
                <button type="submit" className="rounded border px-2 py-1 text-sm">
                  + Conta
                </button>
              </form>
            </div>
          ))}
          {entidades.length === 0 && (
            <p className="text-neutral-400">Nenhuma entidade cadastrada ainda.</p>
          )}
        </div>

        <form action={criarEntidadeAction} className="flex flex-col gap-2 rounded border p-3">
          <h3 className="text-sm font-semibold">Nova entidade</h3>
          <input name="nome" placeholder="Nome (ex.: Empresa X, João PF)" required className="rounded border px-3 py-2 text-sm" />
          <select name="tipo" required className="rounded border px-3 py-2 text-sm" defaultValue="">
            <option value="" disabled>
              Tipo
            </option>
            <option value="PJ">PJ</option>
            <option value="PF">PF</option>
          </select>
          <input
            name="documento"
            placeholder="CNPJ ou CPF (só números, opcional)"
            className="rounded border px-3 py-2 text-sm"
          />
          <select name="pessoaId" className="rounded border px-3 py-2 text-sm" defaultValue="">
            <option value="">Sócio/dono (opcional)</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
          <input
            name="regimeTributario"
            placeholder="Regime tributário (MEI/SN/LP, opcional)"
            className="rounded border px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded bg-black px-3 py-2 text-sm text-white">
            Criar entidade
          </button>
        </form>
      </section>
    </main>
  );
}

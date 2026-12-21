import { requireUsuario } from "@/lib/auth";
import { listConciliacoesPendentes, listOrfaos } from "@/db/queries/conciliacoes";
import { gerarSugestoesAction, confirmarConciliacaoAction, rejeitarConciliacaoAction } from "./actions";

function formatBRL(valor: string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatData(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("pt-BR");
}

export default async function ConciliacaoPage() {
  const usuario = await requireUsuario();
  const [pendentes, orfaos] = await Promise.all([
    listConciliacoesPendentes(usuario.tenantId),
    listOrfaos(usuario.tenantId),
  ]);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Conciliação entre contas</h1>
        <div className="flex gap-4">
          <a href="/classificacao" className="text-sm underline">
            ← Classificação
          </a>
          <a href="/relatorios" className="text-sm underline">
            Relatórios →
          </a>
        </div>
      </header>

      <form action={gerarSugestoesAction}>
        <button type="submit" className="rounded bg-black px-3 py-2 text-sm text-white">
          Procurar transferências internas
        </button>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Sugestões pendentes ({pendentes.length})</h2>
        <p className="text-sm text-neutral-500">
          Pares de saída/entrada que parecem ser a mesma transferência entre
          contas (R4.1). Confirmar tira os dois do cálculo de receita/despesa
          e classifica os dois lados (R4.2-R4.4); rejeitar descarta.
        </p>

        {pendentes.map((c) => (
          <div key={c.id} className="flex flex-col gap-2 rounded border p-3 text-sm">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>score {c.score}</span>
              <span>{c.natureza ?? "natureza indefinida"}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span>
                <strong>Saída</strong> — {formatData(c.saida.data)} ·{" "}
                {c.saida.entidadeNome} · {c.saida.descricao} ·{" "}
                <span className="text-red-600">{formatBRL(c.saida.valor)}</span>
              </span>
              <span>
                <strong>Entrada</strong> — {formatData(c.entrada.data)} ·{" "}
                {c.entrada.entidadeNome} · {c.entrada.descricao} ·{" "}
                <span className="text-green-700">{formatBRL(c.entrada.valor)}</span>
              </span>
            </div>
            <div className="flex gap-2">
              <form action={confirmarConciliacaoAction}>
                <input type="hidden" name="conciliacaoId" value={c.id} />
                <button type="submit" className="rounded bg-black px-2 py-1 text-xs text-white">
                  Confirmar
                </button>
              </form>
              <form action={rejeitarConciliacaoAction}>
                <input type="hidden" name="conciliacaoId" value={c.id} />
                <button type="submit" className="rounded border px-2 py-1 text-xs">
                  Rejeitar
                </button>
              </form>
            </div>
          </div>
        ))}
        {pendentes.length === 0 && (
          <p className="text-neutral-400">Nenhuma sugestão pendente.</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Possíveis órfãos ({orfaos.length})</h2>
        <p className="text-sm text-neutral-500">
          Pix/TED/DOC que não acharam par — pode ser transferência pra fora
          do sistema, ou falta cadastrar a conta/entidade do outro lado.
        </p>
        <ul className="flex flex-col gap-1 text-sm">
          {orfaos.map((l) => (
            <li key={l.id} className="flex justify-between border-b py-1">
              <span>
                {formatData(l.data)} · {l.descricao} · {l.pagamento}
              </span>
              <span className={Number(l.valor) < 0 ? "text-red-600" : "text-green-700"}>
                {formatBRL(l.valor)}
              </span>
            </li>
          ))}
          {orfaos.length === 0 && <li className="text-neutral-400">Nenhum órfão no momento.</li>}
        </ul>
      </section>
    </main>
  );
}

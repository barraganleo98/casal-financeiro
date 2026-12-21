import { requireUsuario } from "@/lib/auth";
import { listFilaRevisao } from "@/db/queries/lancamentos";
import { listCategorias } from "@/db/queries/categorias";
import { classificacaoContabil } from "@/db/schema";
import { aplicarRegrasAction, migrarApelidosAction, confirmarClassificacaoAction } from "./actions";

function formatBRL(valor: string) {
  return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default async function ClassificacaoPage() {
  const usuario = await requireUsuario();
  const [fila, categorias] = await Promise.all([
    listFilaRevisao(usuario.tenantId),
    listCategorias(usuario.tenantId),
  ]);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Classificação</h1>
        <div className="flex gap-4">
          <a href="/lancamentos" className="text-sm underline">
            ← Lançamentos
          </a>
          <a href="/conciliacao" className="text-sm underline">
            Conciliação →
          </a>
        </div>
      </header>

      <div className="flex gap-2">
        <form action={aplicarRegrasAction}>
          <button type="submit" className="rounded bg-black px-3 py-2 text-sm text-white">
            Aplicar regras automaticamente
          </button>
        </form>
        <form action={migrarApelidosAction}>
          <button type="submit" className="rounded border px-3 py-2 text-sm">
            Migrar apelidos do bot do Telegram
          </button>
        </form>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">
          Fila de revisão ({fila.length})
        </h2>
        <p className="text-sm text-neutral-500">
          Lançamentos não classificados, ou classificados com confiança
          abaixo de {(0.7).toLocaleString("pt-BR")} — confirme ou corrija
          cada um; a correção vira regra nova pra próxima vez (R3.5).
        </p>

        {fila.map((l) => (
          <form
            key={l.id}
            action={confirmarClassificacaoAction}
            className="flex flex-wrap items-center gap-2 rounded border p-3 text-sm"
          >
            <input type="hidden" name="lancamentoId" value={l.id} />
            <span className="w-28 text-neutral-500">
              {new Date(`${l.data}T00:00:00`).toLocaleDateString("pt-BR")}
            </span>
            <span className="flex-1">{l.descricao}</span>
            <span className={Number(l.valor) < 0 ? "text-red-600" : "text-green-700"}>
              {formatBRL(l.valor)}
            </span>
            <span className="text-xs text-neutral-400">
              {l.classificacao} {l.confianca ? `(${l.confianca})` : ""}
            </span>

            <select name="classificacao" required className="rounded border px-2 py-1" defaultValue="">
              <option value="" disabled>
                Classificação
              </option>
              {classificacaoContabil.enumValues.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select name="categoriaId" className="rounded border px-2 py-1" defaultValue={l.categoriaId ?? ""}>
              <option value="">Categoria (opcional)</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>

            <button type="submit" className="rounded bg-black px-2 py-1 text-white">
              Confirmar
            </button>
          </form>
        ))}

        {fila.length === 0 && (
          <p className="text-neutral-400">Nenhum lançamento pendente de revisão.</p>
        )}
      </section>
    </main>
  );
}

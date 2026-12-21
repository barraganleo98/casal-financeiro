"use client";

import { useActionState, useState } from "react";
import type { InferSelectModel } from "drizzle-orm";
import type { contasBancarias } from "@/db/schema";
import type { Entidade } from "@/db/queries/entidades";
import { importarAction, type ImportarState } from "./actions";

type ContaBancaria = InferSelectModel<typeof contasBancarias>;

const initialState: ImportarState = {};

export function ImportarForm({ entidades, contas }: { entidades: Entidade[]; contas: ContaBancaria[] }) {
  const [state, formAction, pending] = useActionState(importarAction, initialState);
  const [entidadeId, setEntidadeId] = useState(entidades[0]?.id ?? "");
  const contasDaEntidade = contas.filter((c) => c.entidadeId === entidadeId);

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded border p-3">
      <h2 className="text-sm font-semibold">Importar extrato (PDF)</h2>

      <select
        name="entidadeId"
        value={entidadeId}
        onChange={(e) => setEntidadeId(e.target.value)}
        className="rounded border px-3 py-2 text-sm"
      >
        {entidades.map((e) => (
          <option key={e.id} value={e.id}>
            {e.nome} ({e.tipo})
          </option>
        ))}
      </select>

      <select name="contaBancariaId" required className="rounded border px-3 py-2 text-sm" defaultValue="">
        <option value="" disabled>
          Conta bancária
        </option>
        {contasDaEntidade.map((c) => (
          <option key={c.id} value={c.id}>
            {c.bancoNome}
          </option>
        ))}
      </select>

      {/* R2.2: PDF, OFX e CSV — o formato é detectado pela extensão do
          arquivo em actions.ts, não escolhido aqui (ver importarAction). */}
      <input type="file" name="arquivo" accept=".pdf,.ofx,.csv" required className="text-sm" />

      {state.erro && <p className="text-sm text-red-600">{state.erro}</p>}
      {state.resultado && !state.resultado.sucesso && state.resultado.erro === "arquivo_ja_importado" && (
        <p className="text-sm text-amber-700">Esse arquivo já foi importado nessa conta antes. Nada foi alterado.</p>
      )}
      {state.resultado && !state.resultado.sucesso && "amostra" in state.resultado && (
        <div className="text-sm text-red-600">
          <p>Não reconheceu o layout ({state.resultado.erro}). Amostra do texto extraído:</p>
          <pre className="mt-1 max-h-32 overflow-auto rounded bg-neutral-100 p-2 text-xs">
            {state.resultado.amostra.join("\n")}
          </pre>
        </div>
      )}
      {state.resultado && state.resultado.sucesso && (
        <p className="text-sm text-green-700">
          {state.resultado.importados} importado(s), {state.resultado.duplicados} duplicado(s) de{" "}
          {state.resultado.total} lançamento(s) lido(s).
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {pending ? "Importando..." : "Importar"}
      </button>
    </form>
  );
}

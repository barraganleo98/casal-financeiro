"use client";

import { useActionState, useState } from "react";
import type { InferSelectModel } from "drizzle-orm";
import type { contasBancarias, categorias } from "@/db/schema";
import type { Entidade } from "@/db/queries/entidades";
import { criarRecorrenteAction, type RecorrenteActionState } from "./actions";

type ContaBancaria = InferSelectModel<typeof contasBancarias>;
type Categoria = InferSelectModel<typeof categorias>;

const initialState: RecorrenteActionState = {};

export function NovaRecorrenteForm({
  entidades,
  contas,
  categorias,
}: {
  entidades: Entidade[];
  contas: ContaBancaria[];
  categorias: Categoria[];
}) {
  const [state, formAction, pending] = useActionState(criarRecorrenteAction, initialState);
  const [entidadeId, setEntidadeId] = useState(entidades[0]?.id ?? "");
  const contasDaEntidade = contas.filter((c) => c.entidadeId === entidadeId);

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded border p-3">
      <h2 className="text-sm font-semibold">Nova recorrente</h2>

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
      {contasDaEntidade.length === 0 && (
        <p className="text-xs text-amber-600">
          Esta entidade não tem conta bancária — cadastre uma em /entidades.
        </p>
      )}

      <input name="nome" placeholder="Nome (ex.: Aluguel, Netflix, Salário)" required className="rounded border px-3 py-2 text-sm" />

      <div className="flex gap-2">
        <select name="tipo" required className="rounded border px-3 py-2 text-sm" defaultValue="despesa">
          <option value="despesa">Despesa</option>
          <option value="receita">Receita</option>
        </select>
        <input
          name="valor"
          placeholder="Valor (sempre positivo)"
          inputMode="decimal"
          required
          className="flex-1 rounded border px-3 py-2 text-sm"
        />
        <input
          name="dia"
          type="number"
          min={1}
          max={31}
          placeholder="Dia (1-31)"
          required
          className="w-28 rounded border px-3 py-2 text-sm"
        />
      </div>

      <select name="categoriaId" className="rounded border px-3 py-2 text-sm" defaultValue="">
        <option value="">Categoria (opcional)</option>
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>

      {state.erro && <p className="text-sm text-red-600">{state.erro}</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {pending ? "Salvando..." : "Criar recorrente"}
      </button>
    </form>
  );
}

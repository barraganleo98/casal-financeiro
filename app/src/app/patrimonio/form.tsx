"use client";

import { useActionState } from "react";
import { criarPatrimonioItemAction, type PatrimonioActionState } from "./actions";

const initialState: PatrimonioActionState = {};

export function NovoPatrimonioItemForm() {
  const [state, formAction, pending] = useActionState(criarPatrimonioItemAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded border p-3">
      <h2 className="text-sm font-semibold">Adicionar bem ou dívida</h2>
      <p className="text-xs text-neutral-500">
        Reserva de emergência e metas já entram automaticamente — aqui você adiciona o resto (imóvel, carro, saldo em
        conta, financiamento, cartão a pagar...).
      </p>
      <div className="flex gap-2">
        <input
          name="nome"
          placeholder="Nome (ex.: Apartamento, Financiamento do carro)"
          required
          className="flex-1 rounded border px-3 py-2 text-sm"
        />
        <select name="tipo" required defaultValue="ativo" className="rounded border px-3 py-2 text-sm">
          <option value="ativo">Ativo (bem)</option>
          <option value="divida">Dívida</option>
        </select>
        <input name="valor" placeholder="Valor (R$)" inputMode="decimal" required className="w-40 rounded border px-3 py-2 text-sm" />
      </div>
      {state.erro && <p className="text-sm text-red-600">{state.erro}</p>}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {pending ? "Salvando..." : "Adicionar"}
      </button>
    </form>
  );
}

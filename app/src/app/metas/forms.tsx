"use client";

import { useActionState, useState } from "react";
import type { InferSelectModel } from "drizzle-orm";
import type { pessoas } from "@/db/schema";
import {
  criarMetaAction,
  criarReservaAction,
  criarMovimentoReservaAction,
  type MetaActionState,
} from "./actions";

type Pessoa = InferSelectModel<typeof pessoas>;

const initialState: MetaActionState = {};

export function NovaMetaForm() {
  const [state, formAction, pending] = useActionState(criarMetaAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded border p-3">
      <h2 className="text-sm font-semibold">Nova meta</h2>
      <input name="nome" placeholder="Nome (ex.: Viagem)" required className="rounded border px-3 py-2 text-sm" />
      <div className="flex gap-2">
        <input
          name="valorAlvo"
          placeholder="Valor alvo (R$)"
          inputMode="decimal"
          required
          className="flex-1 rounded border px-3 py-2 text-sm"
        />
        <input
          name="valorAtual"
          placeholder="Já guardado (R$, opcional)"
          inputMode="decimal"
          className="flex-1 rounded border px-3 py-2 text-sm"
        />
        <input name="prazo" type="date" className="rounded border px-3 py-2 text-sm" />
      </div>
      {state.erro && <p className="text-sm text-red-600">{state.erro}</p>}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {pending ? "Salvando..." : "Criar meta"}
      </button>
    </form>
  );
}

export function NovaReservaForm() {
  const [state, formAction, pending] = useActionState(criarReservaAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded border p-3">
      <h2 className="text-sm font-semibold">Nova reserva</h2>
      <div className="flex gap-2">
        <input
          name="nome"
          placeholder="Nome (ex.: Reserva do casal)"
          required
          className="flex-1 rounded border px-3 py-2 text-sm"
        />
        <input name="valorAlvo" placeholder="Meta (R$, opcional)" inputMode="decimal" className="w-40 rounded border px-3 py-2 text-sm" />
        <input name="prazo" type="date" className="rounded border px-3 py-2 text-sm" />
      </div>
      {state.erro && <p className="text-sm text-red-600">{state.erro}</p>}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {pending ? "Salvando..." : "Criar reserva"}
      </button>
    </form>
  );
}

const ORIGENS = ["Sobra de salário", "13º salário", "Bônus", "Venda de algo", "Restituição de IR", "Outro"];
const LOCAIS = ["Poupança", "CDB", "Tesouro Selic", "Conta corrente", "Em casa"];

export function NovoMovimentoReservaForm({ reservaId, pessoas }: { reservaId: string; pessoas: Pessoa[] }) {
  const [state, formAction, pending] = useActionState(criarMovimentoReservaAction, initialState);
  const [tipo, setTipo] = useState<"aporte" | "retirada">("aporte");

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="reservaId" value={reservaId} />
      <div className="flex gap-2">
        <select
          name="tipo"
          value={tipo}
          onChange={(e) => setTipo(e.target.value as "aporte" | "retirada")}
          className="rounded border px-3 py-2 text-sm"
        >
          <option value="aporte">Aporte</option>
          <option value="retirada">Retirada</option>
        </select>
        <input name="valor" placeholder="Valor (R$)" inputMode="decimal" required className="flex-1 rounded border px-3 py-2 text-sm" />
        <input name="data" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="rounded border px-3 py-2 text-sm" />
      </div>
      <div className="flex gap-2">
        <input name="origem" list="origens-reserva" placeholder="Origem (de onde veio)" className="flex-1 rounded border px-3 py-2 text-sm" />
        <input name="local" list="locais-reserva" placeholder="Local (onde está guardado)" className="flex-1 rounded border px-3 py-2 text-sm" />
        <select name="pessoaId" defaultValue="" className="rounded border px-3 py-2 text-sm">
          <option value="">Pessoa (opcional)</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </div>
      <datalist id="origens-reserva">
        {ORIGENS.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <datalist id="locais-reserva">
        {LOCAIS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <input name="observacao" placeholder="Observação (opcional)" className="rounded border px-3 py-2 text-sm" />
      {state.erro && <p className="text-sm text-red-600">{state.erro}</p>}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {pending ? "Salvando..." : "Registrar movimento"}
      </button>
    </form>
  );
}

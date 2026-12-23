"use client";

import { useState } from "react";
import type { InferSelectModel } from "drizzle-orm";
import type { pessoas, contasBancarias } from "@/db/schema";
import type { Entidade } from "@/db/queries/entidades";
import { configurarBotPessoaAction } from "./actions";

type Pessoa = InferSelectModel<typeof pessoas>;
type ContaBancaria = InferSelectModel<typeof contasBancarias>;

/** R7.2: form de config do bot do Telegram pra uma pessoa — chat id +
 * entidade/conta padrão (nunca adivinhados pelo bot, sempre configurados
 * aqui, ver migration 0005 e app/src/app/api/telegram-webhook). */
export function BotPessoaForm({
  pessoa,
  entidades,
  contas,
}: {
  pessoa: Pessoa;
  entidades: Entidade[];
  contas: ContaBancaria[];
}) {
  const [entidadeId, setEntidadeId] = useState(pessoa.entidadePadraoId ?? "");
  const contasDaEntidade = contas.filter((c) => c.entidadeId === entidadeId);

  return (
    <form action={configurarBotPessoaAction} className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      <input type="hidden" name="pessoaId" value={pessoa.id} />
      <span className="text-neutral-500">Bot do Telegram:</span>
      <input
        name="telegramChatId"
        placeholder="Chat ID"
        defaultValue={pessoa.telegramChatId ?? ""}
        className="w-24 rounded border px-2 py-1"
      />
      <select
        name="entidadePadraoId"
        value={entidadeId}
        onChange={(e) => setEntidadeId(e.target.value)}
        className="rounded border px-2 py-1"
      >
        <option value="">Entidade padrão</option>
        {entidades.map((e) => (
          <option key={e.id} value={e.id}>
            {e.nome}
          </option>
        ))}
      </select>
      <select name="contaBancariaPadraoId" defaultValue={pessoa.contaBancariaPadraoId ?? ""} className="rounded border px-2 py-1">
        <option value="">Conta padrão</option>
        {contasDaEntidade.map((c) => (
          <option key={c.id} value={c.id}>
            {c.bancoNome}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded border px-2 py-1">
        Salvar
      </button>
    </form>
  );
}

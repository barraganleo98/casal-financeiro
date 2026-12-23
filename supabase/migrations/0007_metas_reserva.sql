-- R7.2 (prioridade 3, aprovado: "Sim, começar agora, em ordem de
-- importância"): metas de economia + reserva de emergência — ver
-- legacy/reserva-emergencia-e-whatsapp.md (documento de design já
-- existente, seção 2) e legacy/casal-financeiro.html (aba `Metas`,
-- funções addMeta/ajustarMeta/renderMetas/renderReserva).
--
-- Duas tabelas separadas, não uma só com `tipo` como o legado original
-- fazia (Metas.Tipo = 'meta'|'reserva'), porque o comportamento é
-- bem diferente: meta comum guarda `valor_atual` direto (ajustado por
-- "guardar"/"retirar", sem histórico — igual sempre foi no app antigo);
-- reserva de emergência passa a ter histórico de movimentos (aporte/
-- retirada, com origem e local), com o total **calculado** a partir
-- dele, nunca guardado solto — é exatamente o problema que o próprio
-- documento de design aponta ("não existe histórico... não existe
-- origem... é só um número") e propõe corrigir.
--
-- `reservas_emergencia` (não uma linha única) porque o documento de
-- design deixa em aberto "permitir mais de uma reserva" — o próprio
-- modelo proposto nele (ReservaMovimentos.MetaID aponta pra uma reserva
-- específica) já resolve isso dizendo que sim, então a tabela segue
-- esse modelo: cada reserva tem nome próprio (ex.: "Reserva do casal",
-- "Reserva pessoal"), permitindo uma ou várias por tenant.
create table metas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  nome text not null,
  valor_alvo numeric(14,2) not null,
  valor_atual numeric(14,2) not null default 0,
  prazo date,
  created_at timestamptz not null default now(),
  check (valor_alvo > 0),
  check (valor_atual >= 0)
);

alter table metas enable row level security;

create policy tenant_isolation on metas
  using (tenant_id = tenant_id_do_usuario_logado());
create policy tenant_isolation_app_guc on metas
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

grant select, insert, update, delete on metas to app_runtime;

create table reservas_emergencia (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  nome text not null,
  valor_alvo numeric(14,2),
  prazo date,
  created_at timestamptz not null default now(),
  check (valor_alvo is null or valor_alvo > 0)
);

alter table reservas_emergencia enable row level security;

create policy tenant_isolation on reservas_emergencia
  using (tenant_id = tenant_id_do_usuario_logado());
create policy tenant_isolation_app_guc on reservas_emergencia
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

grant select, insert, update, delete on reservas_emergencia to app_runtime;

-- Um lançamento por aporte/retirada (nunca editável, só criável/
-- removível — igual ReservaMovimentos do documento de design). `pessoa_id`
-- é opcional porque nem todo tenant necessariamente cadastra as duas
-- pessoas antes de começar a usar a reserva.
create table reserva_movimentos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  reserva_id uuid not null references reservas_emergencia(id),
  data date not null,
  tipo text not null,
  valor numeric(14,2) not null,
  origem text,
  local text,
  pessoa_id uuid references pessoas(id),
  observacao text,
  created_at timestamptz not null default now(),
  check (tipo in ('aporte', 'retirada')),
  check (valor > 0)
);

alter table reserva_movimentos enable row level security;

create policy tenant_isolation on reserva_movimentos
  using (tenant_id = tenant_id_do_usuario_logado());
create policy tenant_isolation_app_guc on reserva_movimentos
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

grant select, insert, delete on reserva_movimentos to app_runtime;

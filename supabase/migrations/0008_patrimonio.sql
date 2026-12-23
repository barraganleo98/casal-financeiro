-- R7.2 (prioridade 4, aprovado: "Sim, começar agora, em ordem de
-- importância"): patrimônio líquido — porta a aba `Patrimonio` do app
-- legado (legacy/casal-financeiro.html: addPatrimonio/renderPatrimonio).
--
-- Só os itens "soltos" (imóvel, carro, financiamento, saldo em conta
-- não rastreado etc.) viram tabela — investimentos, reserva e metas já
-- contam automaticamente no total, calculados a partir das tabelas que
-- já existem (reservas_emergencia/reserva_movimentos da 0007, metas da
-- 0007), exatamente como o app legado soma `invAtual+metasGuardado+
-- resTotal+outrosAtivos`.
--
-- ESCOPO HONESTO: o app legado também soma `state.investimentos` nesse
-- total (aba `Investimentos` — nome, classe, instituição, aporte,
-- atual). Essa aba nunca virou tabela nesta migração (não estava nem
-- na lista de prioridades do R7.2, nem no escopo deste schema ainda —
-- ver app/scripts/migrar-legado-xlsx.ts, que já documenta Investimentos
-- como não migrado). O patrimônio líquido calculado aqui, portanto, FICA
-- SEM o componente de investimentos até essa tabela existir — não é
-- aproximado nem inventado, só é honestamente menor do que seria com
-- investimentos incluídos. Documentado de novo em docs/SEGURANCA.md.
create table patrimonio_itens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  nome text not null,
  tipo text not null,
  valor numeric(14,2) not null,
  created_at timestamptz not null default now(),
  check (tipo in ('ativo', 'divida')),
  check (valor > 0)
);

alter table patrimonio_itens enable row level security;

create policy tenant_isolation on patrimonio_itens
  using (tenant_id = tenant_id_do_usuario_logado());
create policy tenant_isolation_app_guc on patrimonio_itens
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

grant select, insert, delete on patrimonio_itens to app_runtime;

-- R7.2 (prioridade 1, aprovado: "Sim, começar agora, em ordem de
-- importância"): tabela de lançamentos recorrentes (aluguel, assinatura,
-- salário fixo etc.) — equivalente à aba `Recorrentes` do legado
-- (legacy/casal-financeiro.html), adaptada ao modelo multi-entidade novo:
-- o legado linkava por Pessoa (texto livre), aqui linka por
-- entidade_id + conta_bancaria_id, igual a `lancamentos`, porque é disso
-- que a geração automática do lançamento (app/scripts/
-- gerar-lancamentos-recorrentes.ts) precisa pra criar a linha de verdade.
--
-- `dia` é o dia do mês em que o lançamento é gerado (1 a 31 — meses mais
-- curtos usam o último dia do mês, ver o script). `tipo` reaproveita o
-- enum tipo_lancamento, mas só receita/despesa fazem sentido aqui (uma
-- recorrente não é uma transferência) — o check abaixo trava isso no
-- banco, não só na UI.
create table recorrentes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  entidade_id uuid not null references entidades(id),
  conta_bancaria_id uuid not null references contas_bancarias(id),
  nome text not null,
  tipo tipo_lancamento not null,
  valor numeric(14,2) not null,              -- sempre positivo, sinal vem de `tipo` (igual a lancamentos)
  categoria_id uuid references categorias(id),
  dia int not null,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  check (tipo in ('receita','despesa')),
  check (dia between 1 and 31),
  check (valor > 0)
);

alter table recorrentes enable row level security;

create policy tenant_isolation on recorrentes
  using (tenant_id = tenant_id_do_usuario_logado());
create policy tenant_isolation_app_guc on recorrentes
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);

grant select, insert, update, delete on recorrentes to app_runtime;

-- lancamentos.recorrente_id já existia como coluna solta (sem FK) desde
-- 0001 — não dava pra apontar pra lugar nenhum antes desta tabela existir.
-- Agora que existe, fecha a referência.
alter table lancamentos add constraint lancamentos_recorrente_id_fkey
  foreign key (recorrente_id) references recorrentes(id);

-- Lançamento gerado automaticamente por uma recorrente não é nem 'manual'
-- (ninguém digitou aquela transação específica) nem pdf/ofx/csv/bot — é
-- origem própria, pra distinguir na auditoria e nos relatórios.
alter type origem_lancamento add value 'recorrente';

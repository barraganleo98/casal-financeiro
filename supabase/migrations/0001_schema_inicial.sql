-- Migration inicial — espelha docs/SCHEMA.md exatamente.
-- Esta migration é a ÚNICA fonte de verdade executável do schema v1.
-- Qualquer mudança de schema passa primeiro por docs/SCHEMA.md (aprovação do
-- dono do produto) e só depois vira uma nova migration — nunca o contrário.

create extension if not exists pgcrypto;

-- ============================================================
-- ENUMS
-- ============================================================
create type tipo_entidade as enum ('PJ','PF');
create type tipo_lancamento as enum ('receita','despesa','transferencia');
create type origem_lancamento as enum ('manual','pdf','ofx','csv','bot_telegram');
create type status_importacao as enum ('completa','parcial','falhou');
create type status_conciliacao as enum ('sugerida','confirmada','rejeitada');

create type classificacao_contabil as enum (
  'salario_clt','pro_labore','distribuicao_lucro',
  'receita_servico','receita_venda','freela',
  'mutuo_concedido','mutuo_devolucao','aporte_socio',
  'transferencia_interna',
  'despesa_operacional','despesa_pessoal',
  'imposto_das','imposto_outros','tarifa_bancaria',
  'estorno','investimento','nao_classificado'
);

create type natureza_conciliacao as enum (
  'pj_para_pf_prolabore','pj_para_pf_lucro','pj_para_pf_mutuo',
  'pf_para_pj_aporte','pf_para_pj_devolucao',
  'entre_pjs','entre_pfs','mesma_entidade_contas'
);

-- ============================================================
-- TENANCY
-- ============================================================
create table tenants (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  created_at timestamptz not null default now()
);

create table usuarios (
  id uuid primary key references auth.users(id),
  tenant_id uuid not null references tenants(id),
  email text not null,
  nome text not null,
  papel text not null default 'owner',       -- owner | editor | viewer
  created_at timestamptz not null default now()
);

-- ============================================================
-- PESSOAS E ENTIDADES
-- ============================================================
create table pessoas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  nome text not null,
  telegram_chat_id text,
  ativo boolean not null default true
);

create table entidades (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  nome text not null,
  tipo tipo_entidade not null,
  documento text,                            -- CNPJ ou CPF, só dígitos
  pessoa_id uuid references pessoas(id),     -- dono/sócio
  regime_tributario text,                    -- MEI | SN | LP | null p/ PF
  ativo boolean not null default true,
  unique (tenant_id, documento)
);

create table contas_bancarias (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  entidade_id uuid not null references entidades(id),
  banco_codigo text,                         -- COMPE: 341, 237, 260...
  banco_nome text not null,
  agencia text,
  numero text,
  tipo text not null default 'corrente',     -- corrente | poupanca | pagamento | cartao
  saldo_inicial numeric(14,2) not null default 0,
  data_saldo_inicial date,
  ativo boolean not null default true
);

-- ============================================================
-- CONTRAPARTES (pivô do matching)
-- ============================================================
create table contrapartes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  nome text not null,
  documento text,                            -- CNPJ/CPF quando o extrato traz
  entidade_propria_id uuid references entidades(id),  -- preenchido = é conta do próprio usuário
  unique (tenant_id, documento)
);

-- ============================================================
-- CATEGORIAS (compatível com o legado)
-- ============================================================
create table categorias (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  nome text not null,
  grupo text,
  apelidos text[] not null default '{}'      -- migra os apelidos do bot do Telegram
);

-- ============================================================
-- IMPORTAÇÕES
-- ============================================================
create table importacoes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  conta_bancaria_id uuid not null references contas_bancarias(id),
  arquivo_nome text not null,
  arquivo_hash text not null,                -- sha256 do arquivo inteiro
  formato text not null,                     -- pdf | ofx | csv
  banco_detectado text,
  periodo_inicio date,
  periodo_fim date,
  saldo_inicial_lido numeric(14,2),
  saldo_final_lido numeric(14,2),
  saldo_conferido boolean,                   -- saldo_inicial + soma dos lançamentos = saldo_final
  qtd_lida int not null default 0,
  qtd_importada int not null default 0,
  qtd_duplicada int not null default 0,
  status status_importacao not null,
  log jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (tenant_id, conta_bancaria_id, arquivo_hash)
);

-- ============================================================
-- LANÇAMENTOS
-- ============================================================
create table lancamentos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  entidade_id uuid not null references entidades(id),
  conta_bancaria_id uuid not null references contas_bancarias(id),
  data date not null,                        -- regime de caixa
  data_competencia date,                     -- regime de competência (default = data)
  valor numeric(14,2) not null,              -- negativo = saída
  tipo tipo_lancamento not null,
  categoria_id uuid references categorias(id),
  classificacao classificacao_contabil not null default 'nao_classificado',
  confianca numeric(3,2),                    -- 0.00 a 1.00
  revisado boolean not null default false,
  contraparte_id uuid references contrapartes(id),
  transferencia_par_id uuid references lancamentos(id),
  importacao_id uuid references importacoes(id),
  origem origem_lancamento not null,
  hash_dedup text not null,
  descricao text,
  descricao_original text,                   -- texto cru do extrato, nunca sobrescrito
  pagamento text,                            -- pix | ted | doc | boleto | debito | credito | dinheiro
  cartao_id uuid,
  parcela_atual int,
  parcela_total int,
  recorrente_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, conta_bancaria_id, hash_dedup)
);

create index on lancamentos (tenant_id, entidade_id, data);
create index on lancamentos (tenant_id, conta_bancaria_id, data);
create index on lancamentos (tenant_id, classificacao);

-- ============================================================
-- REGRAS DE CLASSIFICAÇÃO
-- ============================================================
create table regras_classificacao (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  prioridade int not null default 100,       -- menor roda primeiro
  padrao_descricao text,                     -- regex ou substring
  contraparte_documento text,
  entidade_id uuid references entidades(id),
  valor_min numeric(14,2),
  valor_max numeric(14,2),
  classificacao classificacao_contabil not null,
  categoria_id uuid references categorias(id),
  origem text not null default 'manual',     -- manual | aprendida
  acertos int not null default 0,
  erros int not null default 0,
  ativa boolean not null default true
);

-- ============================================================
-- CONCILIAÇÃO
-- ============================================================
create table conciliacoes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  lancamento_saida_id uuid not null references lancamentos(id),
  lancamento_entrada_id uuid not null references lancamentos(id),
  score numeric(3,2) not null,
  natureza natureza_conciliacao,
  status status_conciliacao not null default 'sugerida',
  confirmado_por uuid references usuarios(id),
  confirmado_em timestamptz,
  unique (lancamento_saida_id, lancamento_entrada_id)
);

-- ============================================================
-- AUDITORIA
-- ============================================================
create table log_acesso (
  id bigserial primary key,
  tenant_id uuid not null references tenants(id),
  usuario_id uuid references usuarios(id),
  acao text not null,                        -- login | read | create | update | delete | export
  tabela text,
  registro_id uuid,
  ip inet,
  created_at timestamptz not null default now()
);

-- ============================================================
-- VIEW DERIVADA — conta-corrente de sócios (ver docs/GLOSSARIO.md)
-- saldo = soma(mutuo_concedido) - soma(mutuo_devolucao) - soma(aporte_socio)
-- saldo positivo = o sócio deve à empresa
-- ============================================================
create view conta_corrente_socios as
select
  l.tenant_id,
  l.entidade_id,
  e.pessoa_id,
  sum(case when l.classificacao = 'mutuo_concedido' then l.valor else 0 end)
    - sum(case when l.classificacao = 'mutuo_devolucao' then l.valor else 0 end)
    - sum(case when l.classificacao = 'aporte_socio' then l.valor else 0 end) as saldo
from lancamentos l
join entidades e on e.id = l.entidade_id
where l.classificacao in ('mutuo_concedido', 'mutuo_devolucao', 'aporte_socio')
group by l.tenant_id, l.entidade_id, e.pessoa_id;

-- ============================================================
-- RLS — isolamento por tenant no banco, não na query da aplicação
-- ============================================================
alter table usuarios enable row level security;
alter table pessoas enable row level security;
alter table entidades enable row level security;
alter table contas_bancarias enable row level security;
alter table contrapartes enable row level security;
alter table categorias enable row level security;
alter table importacoes enable row level security;
alter table lancamentos enable row level security;
alter table regras_classificacao enable row level security;
alter table conciliacoes enable row level security;
alter table log_acesso enable row level security;

create policy tenant_isolation on usuarios
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on pessoas
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on entidades
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on contas_bancarias
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on contrapartes
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on categorias
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on importacoes
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on lancamentos
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on regras_classificacao
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on conciliacoes
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));
create policy tenant_isolation on log_acesso
  using (tenant_id = (select tenant_id from usuarios where id = auth.uid()));

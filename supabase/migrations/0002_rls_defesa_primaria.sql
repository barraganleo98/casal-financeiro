-- R6.1: torna RLS a defesa PRIMÁRIA também no caminho de conexão direta
-- (Drizzle via DATABASE_URL), não só no caminho PostgREST que o app não usa.
--
-- A policy `tenant_isolation` de 0001 depende de auth.uid(), que só resolve
-- dentro do mecanismo de JWT do PostgREST (request.jwt.claims) — uma
-- conexão direta via DATABASE_URL nunca populou isso, e se a role de
-- conexão for `postgres` (superuser), RLS é ignorado de qualquer jeito
-- (superuser sempre bypassa RLS, policy nenhuma muda isso).
--
-- Esta migration:
--   1. cria `app_runtime`, uma role SEM superuser/bypassrls/createrole;
--   2. dá a ela só os grants que o app precisa (não dono de nada, não dá
--      pra ela mesma desabilitar RLS ou criar roles novas);
--   3. adiciona policies PERMISSIVAS adicionais (somam com OR às de 0001,
--      não substituem) baseadas em `current_setting('app.*', true)` —
--      variáveis de sessão que o app seta via SET LOCAL a cada transação
--      (ver app/src/db/tenant.ts: withUsuario/withTenant).
--
-- Pré-requisito operacional (fora desta migration, cada ambiente faz o
-- seu): rodar `alter role app_runtime with password '...';` com uma senha
-- de verdade, e trocar o DATABASE_URL de produção pra conectar como
-- app_runtime em vez de postgres. Sem essa troca, esta migration não
-- muda nada na prática — continua sendo a role de conexão que decide se
-- RLS é a defesa que roda ou não.
--
-- BUG ENCONTRADO NA VALIDAÇÃO (corrigido abaixo, nesta mesma migration):
-- as policies `tenant_isolation` de 0001 fazem
--   using (tenant_id = (select tenant_id from usuarios where id = auth.uid()))
-- — inclusive a de `usuarios`, que faz esse subselect NA PRÓPRIA tabela
-- que a policy protege. Avaliar essa policy exige avaliar a RLS de
-- `usuarios` de novo (pro subselect), que é a mesma policy recursiva de
-- novo — Postgres estoura "infinite recursion detected in policy for
-- relation usuarios" em QUALQUER select que toque usuarios (direto ou
-- via subselect de outra tabela), com QUALQUER role que não bypasse RLS.
-- Isso nunca foi pego antes porque RLS nunca tinha sido exercitada de
-- verdade contra um Postgres real neste projeto (só testada via lógica
-- de negócio mockada) — ou seja, o caminho auth.uid()/PostgREST original
-- de 0001 JÁ estava quebrado, não é algo que esta migration introduziu.
--
-- Fix padrão (recomendado pela própria Supabase pra esse caso): isolar o
-- lookup num função SECURITY DEFINER. Dentro dela, quem executa a query
-- interna é o DONO da função (aqui, quem roda a migration — superuser em
-- todo ambiente Supabase), não quem chamou — e superuser bypassa RLS,
-- então o subselect não recursiona.
create or replace function tenant_id_do_usuario_logado() returns uuid
language sql stable security definer
set search_path = public
as $$
  select tenant_id from usuarios where id = auth.uid()
$$;

drop policy tenant_isolation on usuarios;
create policy tenant_isolation on usuarios
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on pessoas;
create policy tenant_isolation on pessoas
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on entidades;
create policy tenant_isolation on entidades
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on contas_bancarias;
create policy tenant_isolation on contas_bancarias
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on contrapartes;
create policy tenant_isolation on contrapartes
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on categorias;
create policy tenant_isolation on categorias
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on importacoes;
create policy tenant_isolation on importacoes
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on lancamentos;
create policy tenant_isolation on lancamentos
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on regras_classificacao;
create policy tenant_isolation on regras_classificacao
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on conciliacoes;
create policy tenant_isolation on conciliacoes
  using (tenant_id = tenant_id_do_usuario_logado());
drop policy tenant_isolation on log_acesso;
create policy tenant_isolation on log_acesso
  using (tenant_id = tenant_id_do_usuario_logado());

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
    create role app_runtime with login nosuperuser nocreatedb nocreaterole nobypassrls inherit;
  end if;
end
$$;

grant usage on schema public to app_runtime;

grant select, insert, update, delete on
  usuarios, pessoas, entidades, contas_bancarias, contrapartes, categorias,
  importacoes, lancamentos, regras_classificacao, conciliacoes, log_acesso,
  tenants
to app_runtime;

-- log_acesso.id é bigserial — insert precisa de usage na sequence.
grant usage, select on all sequences in schema public to app_runtime;

grant select on conta_corrente_socios to app_runtime;

-- Sem isso, a view roda com o privilégio de quem a CRIOU (geralmente o
-- superuser da migration), ignorando a RLS de quem está consultando —
-- um jeito clássico de uma view furar RLS sem ninguém perceber.
-- Precisa Postgres 15+ (Supabase já roda isso por padrão há anos).
alter view conta_corrente_socios set (security_invoker = true);

alter table tenants enable row level security;

-- bootstrap: a primeira query de cada request (requireUsuario() resolvendo
-- quem é o usuário logado) ainda não sabe o tenant_id — só o usuario_id
-- vindo da sessão Supabase. Sem esta policy, essa query ficaria presa
-- (não dá pra setar app.tenant_id antes de descobrir qual é).
create policy self_lookup_app_guc on usuarios
  using (id = current_setting('app.usuario_id', true)::uuid);

create policy tenant_isolation_app_guc on usuarios
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on pessoas
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on entidades
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on contas_bancarias
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on contrapartes
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on categorias
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on importacoes
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on lancamentos
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on regras_classificacao
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on conciliacoes
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);
create policy tenant_isolation_app_guc on log_acesso
  using (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- tenants não tem coluna tenant_id (a PK dela É o id do tenant).
create policy self_app_guc on tenants
  using (id = current_setting('app.tenant_id', true)::uuid);

-- R6.5: expurgo de log_acesso (app/scripts/expurgo-log-acesso.ts) é rotina
-- operacional entre tenants, não request de usuário — não dá pra escopar
-- com app.tenant_id porque ela própria não sabe de antemão quais tenants
-- têm linha vencida. Em vez de dar bypassrls geral (que furaria RLS pra
-- TODAS as tabelas se essa role vazasse ou um bug usasse ela em outro
-- lugar), app_maintenance bypassa RLS mas só tem GRANT em log_acesso —
-- o pior caso de uso indevido dela é log_acesso, nunca lançamentos/
-- entidades/etc. de outro tenant. Ver app/src/db/maintenance.ts.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_maintenance') then
    create role app_maintenance with login nosuperuser nocreatedb nocreaterole bypassrls inherit;
  end if;
end
$$;

grant usage on schema public to app_maintenance;
grant select, delete on log_acesso to app_maintenance;
grant usage, select on all sequences in schema public to app_maintenance;

-- Mesmo pré-requisito operacional de app_runtime: `alter role
-- app_maintenance with password '...';` fora do versionamento, e
-- DATABASE_URL_MANUTENCAO apontando pra ela (ver app/.env.example).

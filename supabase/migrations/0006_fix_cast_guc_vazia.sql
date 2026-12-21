-- BUG REAL ENCONTRADO NA VALIDAÇÃO AO VIVO (R7.2, bot do Telegram) — não é
-- algo que esta rodada introduziu, é um bug latente desde a 0002, só que
-- o bootstrap de login (self_lookup_app_guc) tinha sorte na ordem de
-- avaliação das policies e nunca bateu nele; o bootstrap novo do bot
-- (telegram_lookup_app_guc, 0005) não teve a mesma sorte e expôs.
--
-- O mecanismo: `current_setting('app.tenant_id', true)` devolve NULL
-- numa conexão que NUNCA tocou essa GUC. Mas o pool de conexões do
-- postgres.js REUSA conexões entre requests/transações — e depois que
-- QUALQUER transação naquela conexão física já rodou `set_config(
-- 'app.tenant_id', <valor>, true)` (SET LOCAL) uma vez (o que acontece
-- toda hora, é o que withTenant() faz em toda query tenant-scoped), o
-- placeholder da GUC fica instanciado na conexão pro resto da vida dela.
-- Da próxima vez que uma transação NÃO setar essa GUC de novo (como o
-- bootstrap de login via withUsuario, ou o bootstrap novo do bot via
-- withTelegramChatId), `current_setting('app.tenant_id', true)` não
-- volta a NULL — volta a STRING VAZIA (o valor de reset do placeholder,
-- não "nunca existiu"). `''::uuid` dá erro de sintaxe, não NULL — e
-- isso derruba a query inteira (não só aquela OR da policy), porque o
-- erro acontece na avaliação da expressão, antes de qualquer `ou` poder
-- "vencer".
--
-- Confirmado ao vivo: rodando getPessoaPorTelegramChatId depois de
-- QUALQUER chamada anterior a withTenant() na mesma conexão (exatamente
-- o padrão real de uso: configurar a pessoa primeiro, lançar via bot
-- depois), a query quebra com "invalid input syntax for type uuid: ''".
-- Isolado (conexão fresca, nunca tocou app.tenant_id antes), NÃO
-- reproduz — por isso não foi pego na validação do R6.1 original: aquele
-- teste não encadeou uma chamada withTenant() antes da chamada
-- withUsuario() na mesma conexão.
--
-- Isso significa que o MESMO bug podia derrubar o login de verdade em
-- produção, de forma intermitente (depende de qual conexão do pool o
-- request pegar) — self_lookup_app_guc tem exatamente o mesmo padrão
-- `current_setting(...)::uuid` sem guarda.
--
-- Fix: `nullif(x, '')` antes do cast — transforma string vazia em NULL
-- ANTES de castar, e `NULL::uuid` é sempre NULL (nunca erro). Reaplica
-- em TODAS as policies `*_app_guc` que fazem esse cast (0002 e 0004).
drop policy self_lookup_app_guc on usuarios;
create policy self_lookup_app_guc on usuarios
  using (id = nullif(current_setting('app.usuario_id', true), '')::uuid);

drop policy tenant_isolation_app_guc on usuarios;
create policy tenant_isolation_app_guc on usuarios
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on pessoas;
create policy tenant_isolation_app_guc on pessoas
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on entidades;
create policy tenant_isolation_app_guc on entidades
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on contas_bancarias;
create policy tenant_isolation_app_guc on contas_bancarias
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on contrapartes;
create policy tenant_isolation_app_guc on contrapartes
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on categorias;
create policy tenant_isolation_app_guc on categorias
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on importacoes;
create policy tenant_isolation_app_guc on importacoes
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on lancamentos;
create policy tenant_isolation_app_guc on lancamentos
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on regras_classificacao;
create policy tenant_isolation_app_guc on regras_classificacao
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on conciliacoes;
create policy tenant_isolation_app_guc on conciliacoes
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on log_acesso;
create policy tenant_isolation_app_guc on log_acesso
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
drop policy tenant_isolation_app_guc on recorrentes;
create policy tenant_isolation_app_guc on recorrentes
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

drop policy self_app_guc on tenants;
create policy self_app_guc on tenants
  using (id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- telegram_lookup_app_guc (0005) não precisa de fix — compara
-- telegram_chat_id (text) direto com current_setting (text), sem cast,
-- então string vazia só dá "não bate" (telegram_chat_id nunca é vazio
-- de verdade), nunca erro.

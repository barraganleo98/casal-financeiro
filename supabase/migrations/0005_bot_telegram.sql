-- R7.2 (prioridade 2, aprovado): porta o bot do Telegram do legado
-- (legacy/telegram-bot/worker.js) pro sistema novo.
--
-- Duas coisas que o legado não precisava decidir e este sistema precisa:
--
-- 1) O legado lançava sempre numa de duas "contas" em texto livre
--    ('Pessoal'/'Conjunta', adivinhada por palavra-chave na mensagem) e
--    não tinha conceito de entidade (PJ/PF). O modelo novo EXIGE
--    entidade_id + conta_bancaria_id em todo lançamento — e decidir pra
--    qual entidade uma mensagem de texto livre do Telegram pertence tem
--    consequência financeira real (ver mesmo princípio do R7.1: o script
--    de migração do .xlsx também nunca adivinha isso). Por isso cada
--    pessoa agora tem uma entidade/conta PADRÃO pra lançamento via bot —
--    configurada explicitamente no app (tela Pessoas), nunca adivinhada
--    por palavra-chave na mensagem. Sem isso configurado, o bot recusa
--    lançar e pede pra configurar (ver app/src/app/api/telegram-webhook).
--
-- 2) O webhook recebe só um chat_id do Telegram — não sabe de antemão o
--    tenant_id (mesmo problema de bootstrap que usuarios.self_lookup_app_guc
--    já resolve pra login, ver 0002_rls_defesa_primaria.sql). Resolve do
--    mesmo jeito: uma policy adicional baseada numa GUC de sessão
--    (app.telegram_chat_id), só pra SELECT, só pra achar QUEM é a pessoa
--    dona daquele chat específico — nunca um jeito de listar pessoas de
--    outro tenant sem saber o chat_id exato delas.
alter table pessoas add column entidade_padrao_id uuid references entidades(id);
alter table pessoas add column conta_bancaria_padrao_id uuid references contas_bancarias(id);

create policy telegram_lookup_app_guc on pessoas for select
  using (telegram_chat_id = current_setting('app.telegram_chat_id', true));

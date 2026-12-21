-- R6.2: criptografia em repouso pro CPF/CNPJ (`documento`) em `entidades` e
-- `contrapartes` — única coluna sensível candidata identificada na revisão
-- de segurança (ver docs/SEGURANCA.md). Aprovado pelo dono do produto
-- junto com R6.1 ("Sim, aprovo — pode implementar").
--
-- `documento` é usado em comparação EXATA (unique(tenant_id, documento),
-- auto-link de contraparte com entidade própria em
-- app/src/db/queries/contrapartes.ts) — cifra não-determinística (a única
-- forma correta de cifrar em repouso; determinística vaza padrão/permite
-- ataque de dicionário) não dá pra comparar nem indexar direto. Por isso:
--
--   - `documento` RENOMEADA pra `documento_cifrado` — guarda o valor
--     cifrado (AES-256-GCM, feito em app/src/lib/criptografia/documento.ts,
--     NUNCA no Postgres: a chave nunca entra numa migration/SQL
--     versionado — vem de DOCUMENTO_CIFRA_CHAVE, env var fora do repo).
--   - `documento_hash` (nova): HMAC-SHA256 determinístico do valor em
--     claro, derivado da MESMA env var com label diferente (separação de
--     domínio) — usado só pra comparação exata/unique constraint, não dá
--     pra voltar pro documento original a partir dele sozinho.
--
-- Sem dado real nas tabelas ainda (R7.1 — migração do .xlsx real — está
-- esperando o arquivo chegar, ver docs/SEGURANCA.md/pendências), então
-- não existe um valor em claro de produção pra re-cifrar: é só troca de
-- coluna. Se isso rodar depois de já ter dado real, as linhas existentes
-- ficam com documento_cifrado/hash NULL (perdem o valor, já que não tem
-- como cifrar no SQL sem a chave) — exigiria um backfill via app antes de
-- aplicar esta migration num ambiente com dado de verdade.

alter table entidades rename column documento to documento_cifrado;
alter table entidades add column documento_hash text;
alter table entidades drop constraint entidades_tenant_id_documento_key;
alter table entidades add constraint entidades_tenant_id_documento_hash_key unique (tenant_id, documento_hash);

alter table contrapartes rename column documento to documento_cifrado;
alter table contrapartes add column documento_hash text;
alter table contrapartes drop constraint contrapartes_tenant_id_documento_key;
alter table contrapartes add constraint contrapartes_tenant_id_documento_hash_key unique (tenant_id, documento_hash);

-- regras_classificacao.contraparte_documento FICA em claro de propósito —
-- é um padrão que o usuário digita pra definir uma regra (não é o
-- documento de uma pessoa/empresa real armazenado como registro), e cifrar
-- exigiria mudar o motor de matching (lib/classificacao/engine.ts) pra
-- comparar hash em vez de string — fora do escopo desta migration. Fica
-- documentado em docs/SEGURANCA.md como limitação conhecida.

-- Rodado automaticamente pelo `supabase start` / `supabase db reset`.
--
-- Cadastro está fechado (enable_signup = false em supabase/config.toml),
-- então os dois usuários do casal não se cadastram sozinhos. Passo a passo
-- pra provisionar localmente:
--
-- 1. Criar os dois usuários no Supabase Auth (local), por exemplo via
--    Supabase Studio (http://localhost:54323 > Authentication > Add user)
--    ou `supabase.auth.admin.createUser(...)` com a service role key.
-- 2. Pegar o `id` (uuid) de cada um em auth.users.
-- 3. Trocar os placeholders abaixo por esses ids e rodar este arquivo de
--    novo (`supabase db reset` reaplica seed.sql).

insert into tenants (id, nome)
values ('00000000-0000-0000-0000-000000000001', 'Casal')
on conflict (id) do nothing;

-- Descomente e preencha com os ids reais do passo 2:
--
-- insert into usuarios (id, tenant_id, email, nome, papel)
-- values
--   ('<uuid-do-auth-users-dele>', '00000000-0000-0000-0000-000000000001', 'dele@exemplo.com', 'Nome Dele', 'owner'),
--   ('<uuid-do-auth-users-dela>', '00000000-0000-0000-0000-000000000001', 'dela@exemplo.com', 'Nome Dela', 'owner')
-- on conflict (id) do nothing;

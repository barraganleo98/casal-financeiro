# tests/e2e/

Playwright, contra `app/` rodando localmente (`npm run dev`, subido
automaticamente por `playwright.config.ts` via `webServer`).

`entidades.spec.ts` (R1.1): loga, cadastra as 4 entidades do cliente-exemplo
(PJ1, PJ2, PF dele, PF dela) com uma conta cada, e confere que a visão
consolidada sobe exatamente a soma dos saldos iniciais informados (por
delta, não por total absoluto — o tenant pode já ter dados de execuções
anteriores).

Como o cadastro é fechado (`enable_signup = false`), não dá pra criar um
usuário pela própria UI: o teste precisa de `E2E_EMAIL`/`E2E_SENHA` de um
usuário já provisionado (ver `supabase/seed.sql`) contra uma instância
Supabase+Postgres real com `supabase/migrations/0001_schema_inicial.sql`
aplicada. Sem essas duas variáveis de ambiente, o teste é pulado (não
falha, não finge que rodou) — isso é esperado neste sandbox, que não tem
Supabase/Docker configurado. Pra rodar de verdade:

```
supabase start   # sobe Postgres + Auth local
# crie os 2 usuários conforme supabase/seed.sql e rode o seed
E2E_EMAIL=dele@exemplo.com E2E_SENHA=senha-do-usuario npx playwright test
```

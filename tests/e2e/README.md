# tests/e2e/

Playwright, contra `app/` rodando localmente (`npm run dev`, subido
automaticamente por `playwright.config.ts` via `webServer`).

Primeiro E2E que vale a pena escrever assim que houver tela: cadastrar as 4
entidades do cliente-exemplo (PJ1, PJ2, PF dele, PF dela — ver
`docs/REQUISITOS.md` R1.1) e confirmar que a visão consolidada soma os 4
saldos corretamente.

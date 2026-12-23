# Casal Financeiro — sistema multi-entidade

Reestruturação do sistema financeiro do casal pra suportar múltiplos CNPJs
(PJ) e PFs, extrato bancário automático e cruzamento entre contas. O app
anterior (planilha Excel + PWA + bot do Telegram) continua funcionando e
mora em [`legacy/`](legacy/) — nada ali foi apagado.

## Estrutura

```
├── docs/                 # as 4 fontes de verdade — só o dono do produto edita
│   ├── SCHEMA.md         # schema do banco, completo, em SQL
│   ├── API_CONTRACT.md   # contrato HTTP entre app/ e parser/
│   ├── REQUISITOS.md     # requisitos com ID, dono, fase e status
│   └── GLOSSARIO.md      # definições contábeis operacionais (pró-labore, mútuo, etc.)
├── supabase/
│   ├── config.toml
│   └── migrations/       # SQL hand-authored, espelha docs/SCHEMA.md
├── app/                  # Next.js 15 + Drizzle — frontend e API routes
│   ├── src/db/            # schema Drizzle (espelha supabase/migrations/)
│   ├── src/lib/classificacao/  # motor de regras (R3)
│   ├── src/lib/conciliacao/    # matching de transferências (R4)
│   └── src/app/            # rotas e telas
├── parser/                # FastAPI isolado — PDF/OFX/CSV entra, lançamento sai
│   ├── main.py
│   ├── bancos/             # um módulo por banco
│   └── fixtures/           # extratos anonimizados pros testes
├── tests/
│   ├── unit/               # Vitest
│   ├── e2e/                # Playwright
│   └── fixtures/
├── legacy/                 # o app antigo, de referência — ninguém mexe
│   ├── casal-financeiro.html
│   ├── mobile-lancar.html
│   └── telegram-bot/
└── docker-compose.yml      # sobe o parser/ localmente
```

## Quem escreve o quê

| Pasta | Quem escreve | Quem lê |
|---|---|---|
| `docs/*.md` | Só o dono do produto | Todo mundo |
| `supabase/migrations/` | Só o dono aprova; proposto por quem trabalha em `app/` | `app/`, `parser/` (pelo contrato) |
| `app/` | Quem implementa o backend/frontend | `parser/` (não lê `app/`, só o contrato), `tests/` |
| `parser/` | Quem implementa o parsing | `app/` (pelo contrato), `tests/` |
| `tests/` | QA | Todo mundo |
| `legacy/` | Ninguém | Todo mundo, como referência |

A regra que sustenta o resto: **nenhuma sessão/agente altera o schema**. Pede
pro dono do produto, ele decide, atualiza `docs/SCHEMA.md` e só depois nasce
uma migration nova em `supabase/migrations/`.

## Rodando localmente

```bash
# 1. Banco + Auth + Storage (Supabase CLI)
supabase start

# 2. Parser (PDF/OFX/CSV + OCR)
docker compose up

# 3. App
cd app
cp .env.example .env.local   # preencher com o que `supabase status` imprimir
npm install
npm run dev
```

Testes:

```bash
npm run test:unit --prefix app    # ou: npx vitest run (na raiz)
npm run test:e2e --prefix app     # ou: npx playwright test (na raiz)
```

## Status dos requisitos

Ver [`docs/REQUISITOS.md`](docs/REQUISITOS.md) — cada linha tem um ID
(R1.1, R2.3, ...) que toda entrega deve citar. Hoje tudo está como
"Não atende": é o ponto de partida, não um diagnóstico de qualidade do que
veio antes — o sistema anterior (`legacy/`) resolvia um problema mais
simples (controle pessoal do casal, não multi-CNPJ).

## Nota sobre os 4 prompts de sessão

O pacote de execução original menciona "os quatro prompts prontos para
colar em cada sessão" (A1 Construtor, A2 Parser, A3 QA, A4 Segurança), mas
eles não chegaram a ser colados nesta conversa — só a estrutura de pastas e
os 4 documentos congelados. Peça pro dono do produto completar isso, ou peça
pra sessão atual rascunhar um ponto de partida a partir do que já existe em
`docs/`.

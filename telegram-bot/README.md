# Bot de lançamento por Telegram

Manda uma mensagem tipo `45 mercado` ou `gastei 45 no mercado` pro bot, e ele grava
o lançamento direto na mesma planilha (`casal-financeiro.xlsx`) que o app já usa —
sem precisar abrir nada, sem precisar estar logado.

Roda de graça num Cloudflare Worker (sem servidor pra manter). O passo a passo
abaixo é de configuração única — depois de pronto, é só usar pelo Telegram.

## Como funciona (resumo)

1. Telegram → manda a mensagem pro webhook do Worker.
2. Worker identifica quem mandou (pelo Chat ID → aba `Pessoas`), extrai valor
   e categoria do texto, e grava uma linha na aba `Lancamentos` via Microsoft
   Graph — a mesma técnica que o `mobile-lancar.html` já usa.
3. Worker responde confirmando no próprio Telegram.

Detalhes do desenho em [`../docs/reserva-emergencia-e-whatsapp.md`](../docs/reserva-emergencia-e-whatsapp.md)
(esse documento fala de WhatsApp, mas a lógica é a mesma — só trocamos o canal
por Telegram, que é bem mais simples de configurar).

## Passo a passo

### 1. Criar o bot no Telegram

1. Abra uma conversa com **@BotFather** no Telegram.
2. Mande `/newbot`, escolha um nome e um username (precisa terminar em `bot`).
3. O BotFather te dá um **token** tipo `123456789:AAExxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`.
   Guarde — é o `TELEGRAM_BOT_TOKEN`.

### 2. Ajustar o registro do app no Azure

No mesmo registro de app que você já criou pro `mobile-lancar.html`
(entra.microsoft.com → Aplicativos → Registros de aplicativo):

1. Vá em **Autenticação**.
2. Ative **"Permitir fluxos de cliente público"** = **Sim**.
3. Salve.

Isso é necessário porque o passo 6 (pegar o refresh token) usa um tipo de
login que não passa pelo navegador.

### 3. Instalar as ferramentas

No seu computador:

```bash
npm install -g wrangler   # CLI do Cloudflare Workers
```

Crie uma conta gratuita em [cloudflare.com](https://cloudflare.com) se ainda
não tiver, e rode:

```bash
wrangler login
```

### 4. Criar o namespace do KV (onde o bot guarda o "login" com a Microsoft)

```bash
cd telegram-bot
wrangler kv namespace create KV
```

Isso imprime um `id`. Cole esse valor em `wrangler.toml`, na linha
`COLE_AQUI_O_ID_DO_KV_NAMESPACE`.

### 5. Colar o Client ID do Azure

Em `wrangler.toml`, troque `COLE_AQUI_O_CLIENT_ID_DO_AZURE` pelo mesmo Client
ID (GUID) que você usa no `mobile-lancar.html`.

### 6. Gerar o refresh token da Microsoft (uma vez só)

```bash
node get-refresh-token.mjs <SEU_CLIENT_ID>
```

O script mostra uma página + um código. Abra a página, cole o código, e
faça login com a conta Microsoft **onde está a planilha na OneDrive**
(a mesma conta que você usa no app). No final ele imprime o refresh token
e o comando pra salvar — copie e rode:

```bash
wrangler kv key put --binding=KV ms_refresh_token "<o token que apareceu>"
```

### 7. Configurar os segredos do Telegram

```bash
wrangler secret put TELEGRAM_BOT_TOKEN
# cola o token do passo 1

wrangler secret put TELEGRAM_WEBHOOK_SECRET
# invente uma senha aleatória qualquer (ex: gere com `openssl rand -hex 20`) —
# isso impede que qualquer um na internet chame seu webhook fingindo ser o Telegram
```

### 8. Publicar o Worker

```bash
wrangler deploy
```

Isso imprime uma URL tipo
`https://casal-financeiro-telegram-bot.SEU-USUARIO.workers.dev`.

### 9. Conectar o Telegram no Worker

Troque `<TOKEN>`, `<URL_DO_WORKER>` e `<WEBHOOK_SECRET>` pelos seus valores
(os mesmos dos passos 1, 8 e 7) e rode:

```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<URL_DO_WORKER>/webhook&secret_token=<WEBHOOK_SECRET>"
```

Deve responder `{"ok":true,"result":true,...}`.

### 10. Registrar quem é quem

1. No Telegram, abra uma conversa com o seu bot e mande `/id`.
2. Ele responde com o seu Chat ID.
3. Abra o app no computador → **Pessoas & Renda** → no campo **"Telegram Chat ID"**
   da sua pessoa, cole esse número → salve (o botão já salva na planilha).
4. Repita pra outra pessoa do casal, cada um mandando `/id` na própria conversa com o bot.

### 11. (Opcional) Ensinar o bot a reconhecer suas categorias

No app → **Categorias** → no campo **"Apelidos"** de cada categoria, cadastre
palavras que você costuma usar nas mensagens, separadas por vírgula. Ex.: na
categoria "Mercado", apelidos `supermercado, feira, hortifruti`. Sem isso o
bot ainda funciona, só usa "Outros" quando não reconhece a palavra.

## Testando

Manda pro bot: `45 mercado`. Ele deve responder algo como:

```
💸 Despesa de R$ 45,00 em Mercado (Pix, Conjunta) registrada para Leo.
```

E o lançamento aparece na aba `Lancamentos` da planilha — abra o app e clique
em **🔄 Sincronizar** pra ver.

## Como o bot entende a mensagem

- **Valor**: primeiro número que aparecer no texto.
- **Tipo**: Receita se a mensagem tiver "recebi", "ganhei", "entrou", "freela",
  "venda"/"vendi" ou "salário"; senão, Despesa.
- **Categoria**: compara o texto com o nome de cada categoria e seus apelidos
  (cadastrados no passo 11). Não achando nada, usa "Outros" e avisa na resposta
  que você pode corrigir no app.
- **Pagamento**: procura por "pix", "débito", "crédito", "dinheiro" ou "boleto"
  no texto; padrão é Pix.
- **Conta**: "Pessoal" se a palavra aparecer no texto; padrão é Conjunta.
- **Descrição**: a mensagem original inteira, pra sempre dar pra conferir depois.

Se o parser errar a categoria ou o pagamento, o lançamento já foi gravado —
é só corrigir na aba **Histórico** do app.

## Atualizando o bot depois de mudar `worker.js`

```bash
wrangler deploy
```

Não precisa mexer no webhook nem nos segredos de novo — só o código muda.

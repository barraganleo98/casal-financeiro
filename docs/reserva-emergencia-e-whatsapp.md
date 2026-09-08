# Reserva de Emergência + Lançamento por WhatsApp

> **Status**: a reserva de emergência (seção 2) já está implementada no app.
> O lançamento por mensagem (seção 3) foi implementado usando **Telegram**
> em vez de WhatsApp — mais simples de configurar, mesmo raciocínio. Ver
> [`../telegram-bot/README.md`](../telegram-bot/README.md) pra configurar e usar.

Documento de ideias e processos para duas evoluções do Casal Financeiro:

1. Controle de reserva de emergência com **origem** (de onde veio o dinheiro) e **local** (onde está guardado).
2. Lançar gastos mandando mensagem no WhatsApp, alimentando a mesma planilha que o app já usa.

Este documento registra o que já existe, o que falta, e as opções de implementação — para decidirmos o caminho antes de mexer no código.

## 1. Como o sistema funciona hoje

- **Onde roda**: `index.html` deixa escolher entre `casal-financeiro.html` (PC — dashboard completo) e `mobile-lancar.html` (celular/tablet — lançamento rápido). Ambos são PWA instalável (`manifest*.webmanifest`, `sw.js`).
- **Fonte da verdade**: um único arquivo `casal-financeiro.xlsx`.
  - No PC, o app abre o arquivo local via File System Access API (o "handle" fica salvo no IndexedDB do navegador).
  - No celular/tablet, o app não guarda arquivo local: ele loga com uma conta Microsoft (MSAL) e lê/escreve direto na planilha que está na **OneDrive**, via Microsoft Graph API. É por isso que os dois lados enxergam os mesmos dados.
- **Abas da planilha**: `Lancamentos`, `Categorias`, `Pessoas`, `Orcamento`, `Metas`, `Cartoes`, `Recorrentes`, `Investimentos`, `Patrimonio`.
- **Reserva de emergência hoje**: vive dentro da aba `Metas`, como uma meta com `tipo = reserva`. Tem nome, valor alvo, valor atual e prazo opcional. Dá pra "guardar" ou "retirar" um valor, que só ajusta o saldo (`atual += valor`). **Não existe histórico de aportes/retiradas, não existe origem do dinheiro, e não existe onde ele está guardado** (poupança, CDB, Tesouro Direto, carteira em casa, etc.) — é só um número.
- **Padrão parecido já existe** na aba `Investimentos`, que tem campo `Instituicao` (onde o dinheiro está aplicado) — dá pra usar o mesmo raciocínio na reserva.

## 2. Reserva de emergência: o que muda

**Problema**: hoje a reserva é 1 número só. Na prática, casais costumam ter a reserva espalhada (parte na poupança, parte em CDB, parte em outro banco) e formada por fontes diferentes (sobra de salário, 13º, bônus, venda de algo). Sem isso, não dá pra responder "quanto tenho guardado no Nubank" ou "quanto desse valor veio do meu 13º".

**Proposta de dado** — nova aba `ReservaMovimentos` (um lançamento por aporte/retirada, não só um saldo):

| Coluna | Descrição |
|---|---|
| ID | identificador único |
| Data | data do movimento |
| MetaID | qual reserva/meta esse movimento pertence (permite ter mais de uma reserva, ex: "Reserva casal" e "Reserva pessoal") |
| Tipo | Aporte / Retirada |
| Valor | valor do movimento |
| Origem | de onde veio: Sobra de salário, 13º salário, Bônus, Venda de algo, Restituição de IR, Outro (lista editável, igual às categorias) |
| Local | onde está guardado: Poupança Banco X, CDB Banco Y, Tesouro Selic, Conta corrente, Em casa... (lista editável) |
| Pessoa | quem fez o aporte/retirada |
| Observacao | texto livre opcional |

O saldo "atual" da meta passa a ser **calculado** (soma dos movimentos), não digitado à mão — então nunca fica dessincronizado.

**Na tela (Metas & Reserva)**, a reserva de emergência ganha uma visão própria, separada das metas comuns:
- Total guardado, com barra de progresso igual já existe.
- Divisão por **local** (quanto está em cada banco/aplicação) — gráfico de pizza, reaproveitando o Chart.js que o app já carrega.
- Divisão por **origem** (quanto veio de cada fonte).
- Histórico dos movimentos (tabela, com opção de excluir cada lançamento).
- Formulário de novo movimento: tipo, valor, origem, local, data, observação — mesmo estilo dos outros formulários do app.
- Um indicador de "meses de despesas cobertos" (reserva total ÷ média de gastos mensais), que é o número que realmente importa numa reserva de emergência.

Isso é uma extensão do app que **já existe** — não depende de nenhuma peça nova de infraestrutura, só de UI + uma aba nova na planilha.

## 3. Lançar gasto pelo WhatsApp: como pode funcionar

**Objetivo**: mandar algo como *"gastei 45 no mercado"* pro WhatsApp e o lançamento aparecer na aba `Lancamentos`, do mesmo jeito que o app mobile já grava (mesmas colunas: `ID, Data, Tipo, Valor, Categoria, Pessoa, Conta, Pagamento, Cartao, Parcela, RecorrenteID, Descricao`).

O app mobile hoje só grava quando **você abre o app e aperta o botão** — a conexão com a planilha (login Microsoft, token) só existe enquanto o app está aberto no navegador. Pra gravar a partir de uma mensagem de WhatsApp, é preciso algo rodando o tempo todo esperando a mensagem chegar: isso é necessariamente um **serviço/backend pequeno**, o app sozinho (rodando só no seu tablet) não recebe webhook de ninguém.

### Peças do processo

1. **Canal de mensagem** — de onde a mensagem chega:
   - **WhatsApp Business Cloud API (Meta)**: oficial, gratuito para uso pessoal/baixo volume, mas exige cadastro de app no Meta for Developers e verificação de número.
   - **Provedor terceirizado** (Twilio, 360dialog, Z-API): mais rápido de configurar, geralmente com custo por mensagem ou mensalidade.
   - **Telegram Bot**: alternativa muito mais simples de configurar (API gratuita, sem verificação de negócio) — se o objetivo é só "mandar uma mensagem e cair na planilha", dá pro mesmo resultado com bem menos burocracia, só não é o WhatsApp em si.
2. **Serviço que recebe e interpreta a mensagem** (o "webhook"): um pequeno programa hospedado em algum lugar (Cloudflare Workers, Azure Functions, Vercel, ou um servidorzinho simples) que:
   - Recebe o texto da mensagem.
   - Descobre **quem mandou** (pelo número de telefone → precisa de uma coluna `Telefone` na aba `Pessoas`).
   - Extrai **valor** e **categoria** do texto (ex.: número + palavra-chave batendo com uma lista de apelidos por categoria — precisa de uma coluna `Apelidos` na aba `Categorias`, tipo "mercado, supermercado, feira" → categoria Mercado).
   - Grava a linha na aba `Lancamentos` via Microsoft Graph — a mesma chamada que o `mobile-lancar.html` já faz, só que autenticada de um jeito que não depende de você estar logado na hora (token de aplicativo/refresh token guardado no servidor, já que ninguém vai clicar "entrar com Microsoft" no meio da noite).
   - Responde no WhatsApp confirmando: *"✅ Registrado: R$ 45,00 em Mercado, hoje"*, ou pede pra confirmar se não entendeu o valor/categoria.
3. **Planilha** — continua sendo a mesma `casal-financeiro.xlsx` na OneDrive, sem mudar de lugar.

### Fluxo passo a passo

```
Você manda "gastei 45 no mercado" no WhatsApp
        │
        ▼
Webhook recebe a mensagem
        │
        ▼
Identifica quem mandou (telefone → Pessoas)
Extrai valor (45) e categoria (mercado → Mercado)
        │
        ▼
Grava linha na aba Lancamentos (Graph API)
        │
        ▼
Responde no WhatsApp confirmando o lançamento
        │
        ▼
Na próxima vez que abrir o app (PC ou tablet), o gasto já está lá
```

### O que muda na planilha

- `Pessoas`: nova coluna `Telefone` (pra identificar quem mandou a mensagem).
- `Categorias`: nova coluna `Apelidos` (palavras-chave separadas por vírgula, usadas pra reconhecer a categoria no texto).

## 4. Decisões que só você pode tomar

- WhatsApp oficial (Meta) vs. um provedor terceirizado vs. Telegram como alternativa mais simples — cada um tem um trade-off diferente de custo/burocracia/robustez.
- Onde hospedar o webhook (tem preferência, ou parte pra uma opção gratuita tipo Cloudflare Workers/Azure Functions)?
- A reserva de emergência deve permitir mais de uma "reserva" (ex: uma do casal + uma individual), ou só uma é suficiente?
- Além de lançar gasto, você quer poder **perguntar** pelo WhatsApp (ex: "quanto gastei essa semana?") e receber a resposta, ou só o lançamento já resolve?

## 5. Ordem sugerida de implementação

1. Reserva de emergência com origem + local (só o app existente, sem infraestrutura nova) — dá pra fazer já.
2. Colunas novas em `Pessoas` (Telefone) e `Categorias` (Apelidos).
3. Protótipo do webhook usando Telegram (mais rápido de validar o fluxo ponta a ponta).
4. Se aprovado, migrar/adicionar o canal WhatsApp de verdade.
5. Testes de ponta a ponta e ajuste dos textos de confirmação.

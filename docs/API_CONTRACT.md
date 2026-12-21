# API_CONTRACT.md

Esta é a única fronteira entre A1 e A2. Nada além disso cruza.

## POST /parse

Recebe `multipart/form-data` com o arquivo e, opcionalmente, uma dica de banco.

| Campo | Tipo | Obrigatório |
|---|---|---|
| arquivo | file | sim |
| formato | pdf \| ofx \| csv | sim |
| banco_hint | string (código COMPE) | não |

Resposta 200:

```json
{
  "banco_detectado": "341",
  "banco_nome": "Itaú Unibanco",
  "formato": "pdf",
  "periodo": { "inicio": "2026-11-01", "fim": "2026-11-30" },
  "saldos": { "inicial": 4820.15, "final": 6103.42 },
  "saldo_conferido": true,
  "lancamentos": [
    {
      "data": "2026-11-05",
      "descricao_original": "PIX RECEBIDO BARBEARIA DO ZE 12345678000190",
      "valor": 350.00,
      "contraparte": { "nome": "BARBEARIA DO ZE", "documento": "12345678000190" },
      "pagamento": "pix",
      "hash_parcial": "a3f9...",
      "pagina": 1,
      "linha": 14
    }
  ],
  "nao_reconhecidas": [
    { "pagina": 2, "linha": 41, "texto": "SALDO ANTERIOR ........ 4.820,15" }
  ],
  "log": { "paginas": 3, "ocr_usado": false, "tempo_ms": 1240 }
}
```

Resposta 422, quando nenhum parser reconhece o layout:

```json
{
  "erro": "layout_nao_reconhecido",
  "banco_detectado": null,
  "amostra": ["primeiras 20 linhas de texto extraído, para você ajustar o parser"]
}
```

## GET /bancos

Retorna os bancos suportados e o estado de cada parser.

```json
[{ "codigo": "341", "nome": "Itaú Unibanco", "formatos": ["pdf","ofx"], "ocr": true }]
```

## GET /health

```json
200 {"status":"ok","tesseract":true}
```

## Regra do hash de deduplicação

O parser não conhece `conta_bancaria_id`, então ele devolve só a parte que
depende do conteúdo:

```
hash_parcial = sha256( data_iso + "|" + valor_em_centavos + "|" + normalizar(descricao_original) )
normalizar  = maiúsculas, colapsa espaços, remove acentos e pontuação
```

O A1 compõe o hash final antes de gravar:

```
hash_dedup = sha256( conta_bancaria_id + "|" + hash_parcial )
```

Os dois lados implementam `normalizar` exatamente igual. Qualquer divergência
aqui gera duplicata silenciosa — é o item que o A3 testa primeiro.

## O que o parser NUNCA devolve

Não devolve `entidade_id`, `tipo`, `classificacao`, `categoria_id`, nem decide
se algo é transferência. Ele entrega dado cru mais contraparte. Classificar é
do A1.

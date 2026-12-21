# parser/bancos/

Um módulo por banco. Cada arquivo aqui reconhece o layout de um banco
específico (PDF, OFX ou CSV) e devolve lançamentos na forma que
`docs/API_CONTRACT.md` define — nunca decide classificação, entidade ou
transferência, isso é trabalho do app.

Convenção por módulo, seguida por `generico.py` (o primeiro e único
implementado até agora):

```python
CODIGO = "341"
NOME = "Itaú Unibanco"
FORMATOS = ["pdf", "ofx"]

def reconhece(texto: str) -> bool:
    ...  # tenta identificar se o arquivo é desse banco

def extrair(texto: str) -> list[dict]:
    ...  # cada item: data (ISO), descricao_original, valor (float com sinal),
         # contraparte (dict ou None), pagamento (str ou None), pagina, linha
```

`main.py` registra o módulo em `_MODULOS_BANCO`/`BANCOS_SUPORTADOS` e tenta
cada um (ou só o indicado por `banco_hint`) até um `reconhece()` retornar
`True`; monta a resposta 200 completa (período, hash_parcial, log) — ver
`_montar_resposta` em `main.py`.

**`generico.py` não é nenhum banco real.** É um layout de texto simples
(data + descrição + valor em formato brasileiro) que prova a pipeline
inteira funcionando — extração via pdfplumber, reconhecimento, parsing,
hash de dedup, resposta no contrato — mas R2.3 ("3 bancos iniciais"
nomeados, ver `docs/REQUISITOS.md`) continua **não atendido**: escrever o
regex de Itaú/Nubank/Bradesco/etc sem um extrato real (anonimizado) desses
bancos pra olhar seria inventar o layout, não implementá-lo. Assim que o
cliente mandar um exemplo de cada banco que usa, criar `itau.py` (ou o que
for) seguindo exatamente essa convenção costuma ser rápido — o trabalho
pesado foi construir o resto da pipeline, que já está pronto.

# parser/bancos/

Um módulo por banco. Cada arquivo aqui reconhece o layout de um banco
específico (PDF, OFX ou CSV) e devolve lançamentos na forma que
`docs/API_CONTRACT.md` define — nunca decide classificação, entidade ou
transferência, isso é trabalho do app.

Convenção sugerida por módulo (`parser/bancos/itau.py`, por exemplo):

```python
CODIGO = "341"
NOME = "Itaú Unibanco"
FORMATOS = ["pdf", "ofx"]

def reconhece(texto_ou_bytes) -> bool:
    ...  # tenta identificar se o arquivo é desse banco

def extrair(texto_ou_bytes) -> dict:
    ...  # devolve o mesmo formato da resposta 200 de POST /parse
```

`main.py` registra o módulo em `BANCOS_SUPORTADOS` e tenta cada um (ou só o
indicado por `banco_hint`) até um `reconhece()` retornar `True`.

Comece pelos 2-3 bancos que o cliente mais usa (ver `docs/REQUISITOS.md`
R2.3) — cada banco novo depois do primeiro costuma ser rápido, o trabalho
pesado é descobrir o padrão da primeira vez.

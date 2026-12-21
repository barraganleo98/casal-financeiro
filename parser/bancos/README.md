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

def saldos(texto: str) -> dict:
    ...  # opcional (R2.6) — {"inicial": float|None, "final": float|None}.
         # Só implementa quem sabe ler saldo de forma confiável do próprio
         # texto; sem essa função, main.py assume {"inicial": None, "final": None}
         # e nunca marca saldo_conferido=True.
```

`main.py` registra o módulo em `_MODULOS_BANCO`/`BANCOS_SUPORTADOS` e tenta
cada um (ou só o indicado por `banco_hint`) até um `reconhece()` retornar
`True`; monta a resposta 200 completa (período, saldos, hash_parcial, log)
— ver `_montar_resposta` em `main.py`. Extração de CNPJ/CPF da descrição
(`contraparte`) é compartilhada em `_comum.py` — a mesma lógica em todo
módulo genérico, não um layout de banco, por isso não repetida.

**Nenhum módulo aqui é banco real ainda** (R2.3, ver `docs/REQUISITOS.md`,
continua **não atendido**: escrever o regex de Itaú/Nubank/Bradesco/etc
sem um extrato real anonimizado desses bancos pra olhar seria inventar o
layout, não implementá-lo). O que existe são 3 módulos **genéricos** —
provam a pipeline inteira funcionando ponta a ponta, prontos pra virar
`itau.py` (ou o que for) assim que o cliente mandar um exemplo real:

- `generico.py` (R2.3 parcial): PDF, layout de texto simples (data +
  descrição + valor em formato brasileiro, uma linha por lançamento). R2.4
  (OCR) e R2.6 (saldo inicial/final via linha "SALDO ANTERIOR"/"SALDO
  ATUAL"/"SALDO FINAL") estão ligados pra esse layout — ver `main.py`.
- `ofx_generico.py` (R2.2): lê `<STMTTRN>` — isso é o padrão do próprio
  formato OFX (SGML 1.x ou XML 2.x), não um layout proprietário de banco,
  então não é "inventar" do jeito que um regex "Itaú" seria.
- `csv_generico.py` (R2.2): 3 colunas (data/descrição/valor) por nome de
  cabeçalho ou por posição, delimitador vírgula ou ponto-e-vírgula, valor
  em formato brasileiro ou americano.

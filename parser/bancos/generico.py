"""
Layout genérico de extrato em texto: uma linha por lançamento, no formato

    DD/MM/AAAA  DESCRICAO (pode ter espaços e um CNPJ/CPF)   VALOR

com valor em formato brasileiro (vírgula decimal, ponto de milhar opcional)
e sinal de menos pra débito (`-89,90`) quando o extrato não separa colunas
de crédito/débito.

Isto NÃO é o layout real de nenhum banco específico (Itaú, Nubank, etc) —
sem um extrato de verdade (anonimizado) desses bancos pra olhar, escrever um
regex "Itaú" seria inventar, e a instrução deste projeto é não inventar
quando não dá pra confirmar (ver docs/REQUISITOS.md R2.3: ainda marcado como
não atendido pra bancos nomeados). O que este módulo prova é a pipeline
inteira funcionando de ponta a ponta — extração de texto, reconhecimento,
parsing de linha, hash de dedup — pronta pra virar um módulo por banco real
assim que o cliente mandar um extrato de exemplo.
"""

import re

from bancos._comum import extrair_contraparte

CODIGO = "000"
NOME = "Layout genérico (texto simples, data + descrição + valor)"
FORMATOS = ["pdf"]

_LINHA = re.compile(
    r"^(?P<data>\d{2}/\d{2}/\d{4})\s+(?P<descricao>.+?)\s+(?P<valor>-?[\d.]*\d,\d{2})\s*$"
)

# linhas de cabeçalho/rodapé comuns em extrato que não são lançamento, mesmo
# que por azar batam no regex acima (ex.: "SALDO ANTERIOR ... 1.234,56").
_IGNORAR = re.compile(r"SALDO|EXTRATO|PAGINA|PERIODO", re.IGNORECASE)


def _valor_para_float(valor_brl: str) -> float:
    return float(valor_brl.replace(".", "").replace(",", "."))


def _data_para_iso(data_br: str) -> str:
    dia, mes, ano = data_br.split("/")
    return f"{ano}-{mes}-{dia}"


def _linhas_validas(texto: str):
    for linha in texto.splitlines():
        linha = linha.strip()
        if not linha or _IGNORAR.search(linha):
            continue
        m = _LINHA.match(linha)
        if m:
            yield m


def reconhece(texto: str) -> bool:
    # exige pelo menos 2 linhas no formato esperado, pra não disparar em
    # qualquer PDF de texto aleatório que tenha uma data e um número.
    return sum(1 for _ in _linhas_validas(texto)) >= 2


# R2.6: linhas de saldo têm a MESMA forma numérica de um lançamento (valor
# em BRL no fim da linha) — por isso já eram excluídas de _linhas_validas
# via _IGNORAR, pra não virar lançamento fantasma. Aqui, as mesmas linhas
# ignoradas são lidas de novo, só pra extrair o valor, não pra lançar.
_SALDO_ANTERIOR = re.compile(r"SALDO\s+ANTERIOR.*?(-?[\d.]*\d,\d{2})", re.IGNORECASE)
_SALDO_FINAL = re.compile(r"SALDO\s+(?:ATUAL|FINAL).*?(-?[\d.]*\d,\d{2})", re.IGNORECASE)


def saldos(texto: str) -> dict:
    """Saldo inicial/final, só quando o extrato tem uma linha "SALDO
    ANTERIOR"/"SALDO ATUAL"/"SALDO FINAL" explícita — sem isso, fica None
    (não inventa um valor que o extrato não mostrou)."""
    inicial = None
    final = None
    for linha in texto.splitlines():
        linha = linha.strip()
        if inicial is None:
            m = _SALDO_ANTERIOR.search(linha)
            if m:
                inicial = _valor_para_float(m.group(1))
                continue
        if final is None:
            m = _SALDO_FINAL.search(linha)
            if m:
                final = _valor_para_float(m.group(1))
    return {"inicial": inicial, "final": final}


def extrair(texto: str) -> list[dict]:
    lancamentos = []
    for pagina_num, linha_texto in enumerate(texto.splitlines(), start=1):
        linha_texto = linha_texto.strip()
        if not linha_texto or _IGNORAR.search(linha_texto):
            continue
        m = _LINHA.match(linha_texto)
        if not m:
            continue

        descricao = m.group("descricao").strip()
        contraparte = extrair_contraparte(descricao)

        lancamentos.append(
            {
                "data": _data_para_iso(m.group("data")),
                "descricao_original": descricao,
                "valor": _valor_para_float(m.group("valor")),
                "contraparte": contraparte,
                "pagamento": None,
                "pagina": 1,
                "linha": pagina_num,
            }
        )
    return lancamentos

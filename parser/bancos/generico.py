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
        contraparte = _extrair_contraparte(descricao)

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


_CNPJ_OU_CPF = re.compile(r"\b(\d{14}|\d{11})\b")


def _extrair_contraparte(descricao: str) -> dict | None:
    m = _CNPJ_OU_CPF.search(descricao)
    if not m:
        return None
    documento = m.group(1)
    nome = descricao.replace(documento, "").strip()
    return {"nome": nome, "documento": documento}

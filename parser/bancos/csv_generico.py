"""
CSV genérico: 3 colunas — data, descrição, valor — por NOME de cabeçalho
(quando reconhecido) ou por POSIÇÃO (0, 1, 2) quando não tem cabeçalho
reconhecível. Aceita vírgula ou ponto e vírgula como delimitador (os dois
são comuns em export de banco brasileiro) e valor em formato brasileiro
(vírgula decimal) ou americano (ponto decimal).

Isto NÃO é o CSV real de nenhum banco específico — sem um export de
verdade pra olhar, não dá pra saber a ordem exata de coluna que um banco
nomeado usa (ver bancos/generico.py e docs/REQUISITOS.md R2.3). É uma
convenção genérica razoável (a mesma ideia de "data + descrição + valor"
de generico.py, só que em colunas em vez de posição na linha de texto).
"""

import csv
import io
import re

from bancos._comum import extrair_contraparte

CODIGO = "000-csv"
NOME = "CSV genérico (colunas data/descrição/valor por nome ou posição)"
FORMATOS = ["csv"]

_NOMES_DATA = {"data", "data lancamento", "data lanc", "dt", "date"}
_NOMES_DESCRICAO = {"descricao", "descrição", "historico", "histórico", "memo", "lancamento", "lançamento"}
_NOMES_VALOR = {"valor", "valor (r$)", "montante", "amount"}

_DATA_BR = re.compile(r"^\d{2}/\d{2}/\d{4}$")
_DATA_ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_VALOR_BR = re.compile(r"^-?[\d.]*\d,\d{2}$")
_VALOR_US = re.compile(r"^-?\d+\.\d{2}$")


def _normalizar_cabecalho(campo: str) -> str:
    return campo.strip().lower()


def _detectar_dialeto(texto: str) -> str:
    primeira_linha = texto.splitlines()[0] if texto.splitlines() else ""
    return ";" if primeira_linha.count(";") > primeira_linha.count(",") else ","


def _linhas(texto: str) -> list[list[str]]:
    delimitador = _detectar_dialeto(texto)
    return [linha for linha in csv.reader(io.StringIO(texto), delimiter=delimitador) if linha]


def _indices_por_cabecalho(cabecalho: list[str]) -> tuple[int, int, int] | None:
    normalizados = [_normalizar_cabecalho(c) for c in cabecalho]
    try:
        idx_data = next(i for i, c in enumerate(normalizados) if c in _NOMES_DATA)
        idx_descricao = next(i for i, c in enumerate(normalizados) if c in _NOMES_DESCRICAO)
        idx_valor = next(i for i, c in enumerate(normalizados) if c in _NOMES_VALOR)
    except StopIteration:
        return None
    return idx_data, idx_descricao, idx_valor


def _parece_cabecalho(linha: list[str]) -> bool:
    return _indices_por_cabecalho(linha) is not None


def _data_para_iso(valor: str) -> str | None:
    valor = valor.strip()
    if _DATA_ISO.match(valor):
        return valor
    if _DATA_BR.match(valor):
        dia, mes, ano = valor.split("/")
        return f"{ano}-{mes}-{dia}"
    return None


def _valor_para_float(valor: str) -> float | None:
    valor = valor.strip()
    if _VALOR_BR.match(valor):
        return float(valor.replace(".", "").replace(",", "."))
    if _VALOR_US.match(valor):
        return float(valor)
    return None


def _linhas_validas(texto: str):
    """Gera (data_iso, descricao, valor_float) pra cada linha de dado —
    pula cabeçalho (se tiver) e linhas que não batem nas 3 colunas."""
    linhas = _linhas(texto)
    if not linhas:
        return

    primeira = linhas[0]
    indices = _indices_por_cabecalho(primeira)
    dados = linhas[1:] if indices else linhas
    idx_data, idx_descricao, idx_valor = indices or (0, 1, 2)

    for linha in dados:
        if len(linha) <= max(idx_data, idx_descricao, idx_valor):
            continue
        data_iso = _data_para_iso(linha[idx_data])
        valor = _valor_para_float(linha[idx_valor])
        if data_iso is None or valor is None:
            continue
        yield data_iso, linha[idx_descricao].strip(), valor


def reconhece(texto: str) -> bool:
    # mesmo limiar de generico.py: pelo menos 2 linhas reconhecíveis, pra
    # não disparar em qualquer CSV aleatório que tenha uma data e um número.
    return sum(1 for _ in _linhas_validas(texto)) >= 2


def saldos(texto: str) -> dict:
    # CSV genérico não tem convenção de linha de saldo (isso é coisa de
    # extrato em texto/PDF, não de export tabular) — não inventa.
    return {"inicial": None, "final": None}


def extrair(texto: str) -> list[dict]:
    lancamentos = []
    for linha_num, (data_iso, descricao, valor) in enumerate(_linhas_validas(texto), start=1):
        lancamentos.append(
            {
                "data": data_iso,
                "descricao_original": descricao,
                "valor": valor,
                "contraparte": extrair_contraparte(descricao),
                "pagamento": None,
                "pagina": 1,
                "linha": linha_num,
            }
        )
    return lancamentos

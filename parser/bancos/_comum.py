"""Regex de contraparte (CNPJ/CPF na descrição) compartilhada pelos módulos
genéricos — a mesma lógica, não um layout de banco, por isso não repetida
em cada módulo (generico.py, ofx_generico.py, csv_generico.py)."""

import re

_CNPJ_OU_CPF = re.compile(r"\b(\d{14}|\d{11})\b")


def extrair_contraparte(descricao: str) -> dict | None:
    m = _CNPJ_OU_CPF.search(descricao)
    if not m:
        return None
    documento = m.group(1)
    nome = descricao.replace(documento, "").strip()
    return {"nome": nome, "documento": documento}

"""
OFX genérico — lê o padrão `<STMTTRN>` do formato OFX em si (Open Financial
Exchange, SGML 1.x ou XML 2.x, ambos aceitos pelo mesmo regex abaixo porque
OFX 1.x não fecha tag e 2.x fecha, e o valor capturado para tanto numa
tag de fechamento quanto numa quebra de linha). Isto NÃO é o layout de
nenhum banco específico — OFX é um formato
padronizado, não um layout proprietário de banco, então ler `<STMTTRN>`
não é "inventar" do jeito que escrever um regex pro extrato do Itaú seria
(ver bancos/generico.py e docs/REQUISITOS.md R2.3).

Campos que o OFX não garante de forma padronizada (TRNTYPE não mapeia pra
pix/ted/doc/boleto — esses são códigos brasileiros, OFX usa DEBIT/CREDIT/
XFER/CHECK/etc) não são inventados: `pagamento` só é preenchido quando o
texto livre de MEMO/NAME contém literalmente uma dessas palavras.
"""

import re

from bancos._comum import extrair_contraparte

CODIGO = "000-ofx"
NOME = "OFX genérico (padrão STMTTRN do formato, não layout de banco específico)"
FORMATOS = ["ofx"]

_STMTTRN = re.compile(r"<STMTTRN>(.*?)</STMTTRN>", re.IGNORECASE | re.DOTALL)


def _campo(bloco: str, tag: str) -> str | None:
    m = re.search(rf"<{tag}>([^<\n]*)", bloco, re.IGNORECASE)
    return m.group(1).strip() or None if m else None


def _data_para_iso(dtposted: str) -> str | None:
    # formato OFX: YYYYMMDD[HHMMSS[.sss][gmt offset]] — só a data importa.
    m = re.match(r"(\d{4})(\d{2})(\d{2})", dtposted)
    if not m:
        return None
    ano, mes, dia = m.groups()
    return f"{ano}-{mes}-{dia}"


_PAGAMENTOS_LITERAIS = ["pix", "ted", "doc", "boleto"]


def _extrair_pagamento(descricao: str) -> str | None:
    descricao_lower = descricao.lower()
    for palavra in _PAGAMENTOS_LITERAIS:
        if palavra in descricao_lower:
            return palavra
    return None


def reconhece(texto: str) -> bool:
    return bool(re.search(r"<OFX", texto, re.IGNORECASE)) and len(_STMTTRN.findall(texto)) >= 1


def extrair(texto: str) -> list[dict]:
    lancamentos = []
    for linha_num, bloco in enumerate(_STMTTRN.findall(texto), start=1):
        dtposted = _campo(bloco, "DTPOSTED")
        trnamt = _campo(bloco, "TRNAMT")
        if not dtposted or not trnamt:
            continue
        data_iso = _data_para_iso(dtposted)
        if not data_iso:
            continue

        descricao = _campo(bloco, "MEMO") or _campo(bloco, "NAME") or ""

        lancamentos.append(
            {
                "data": data_iso,
                "descricao_original": descricao,
                "valor": float(trnamt),
                "contraparte": extrair_contraparte(descricao),
                "pagamento": _extrair_pagamento(descricao),
                "pagina": 1,
                "linha": linha_num,
            }
        )
    return lancamentos

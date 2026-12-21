"""
Serviço de parsing de extrato/fatura — PDF, OFX e CSV entram, lançamento
estruturado sai. Não sabe nada de contabilidade (classificação, entidade,
transferência): isso é trabalho do app (A1). Contrato completo em
docs/API_CONTRACT.md — esta é a fronteira única entre parser/ e app/.

Primeiro módulo plugado: parser/bancos/generico.py (layout genérico de
texto, NÃO é nenhum banco real — ver o docstring dele pro porquê). R2.3
("3 bancos iniciais" nomeados) continua não atendido: sem um extrato real
anonimizado de Itaú/Nubank/etc pra olhar, escrever o regex seria inventar.
OCR (R2.4) também não está ligado ainda — só texto nativo do PDF.
"""

import hashlib
import io
import re
import time
import unicodedata

import pdfplumber
from fastapi import FastAPI, UploadFile, Form
from fastapi.responses import JSONResponse

from bancos import generico

app = FastAPI(title="Parser de extrato/fatura — Casal Financeiro")

_MODULOS_BANCO = [generico]

BANCOS_SUPORTADOS: list[dict] = [
    {
        "codigo": modulo.CODIGO,
        "nome": modulo.NOME,
        "formatos": modulo.FORMATOS,
        "ocr": False,
    }
    for modulo in _MODULOS_BANCO
]


@app.get("/health")
def health():
    tesseract_ok = False
    try:
        import pytesseract  # noqa: F401
        tesseract_ok = True
    except ImportError:
        pass
    return {"status": "ok", "tesseract": tesseract_ok}


@app.get("/bancos")
def bancos():
    return BANCOS_SUPORTADOS


@app.post("/parse")
async def parse(arquivo: UploadFile, formato: str = Form(...), banco_hint: str | None = Form(None)):
    inicio = time.perf_counter()
    conteudo = await arquivo.read()
    texto, num_paginas = _extrair_texto(conteudo, formato)

    candidatos = _MODULOS_BANCO
    if banco_hint:
        candidatos = [m for m in _MODULOS_BANCO if m.CODIGO == banco_hint] or _MODULOS_BANCO

    for modulo in candidatos:
        if formato not in modulo.FORMATOS:
            continue
        if modulo.reconhece(texto):
            lancamentos_extraidos = modulo.extrair(texto)
            tempo_ms = round((time.perf_counter() - inicio) * 1000)
            return _montar_resposta(modulo, formato, lancamentos_extraidos, num_paginas, tempo_ms)

    return JSONResponse(
        status_code=422,
        content={
            "erro": "layout_nao_reconhecido",
            "banco_detectado": banco_hint,
            "amostra": _texto_amostra(texto),
        },
    )


def _extrair_texto(conteudo: bytes, formato: str) -> tuple[str, int | None]:
    if formato == "pdf":
        try:
            with pdfplumber.open(io.BytesIO(conteudo)) as pdf:
                texto = "\n".join(pagina.extract_text() or "" for pagina in pdf.pages)
                return texto, len(pdf.pages)
        except Exception:
            return "", None
    try:
        return conteudo.decode("utf-8", errors="ignore"), None
    except Exception:
        return "", None


def _montar_resposta(
    modulo, formato: str, lancamentos_extraidos: list[dict], num_paginas: int | None, tempo_ms: int
) -> dict:
    datas = [l["data"] for l in lancamentos_extraidos]
    lancamentos = [
        {
            **l,
            "hash_parcial": hash_parcial(
                l["data"], round(l["valor"] * 100), l["descricao_original"]
            ),
        }
        for l in lancamentos_extraidos
    ]
    return {
        "banco_detectado": modulo.CODIGO,
        "banco_nome": modulo.NOME,
        "formato": formato,
        "periodo": {
            "inicio": min(datas) if datas else None,
            "fim": max(datas) if datas else None,
        },
        # este layout genérico não carrega saldo inicial/final de forma
        # confiável (não tem uma linha "SALDO ANTERIOR" padronizada pra
        # ler) — fica null até um banco real (com saldo no extrato) entrar.
        "saldos": {"inicial": None, "final": None},
        "saldo_conferido": False,
        "lancamentos": lancamentos,
        "nao_reconhecidas": [],
        "log": {"paginas": num_paginas, "ocr_usado": False, "tempo_ms": tempo_ms},
    }


def _texto_amostra(texto: str) -> list[str]:
    """Primeiras ~20 linhas de texto, só para ajudar a escrever o parser do banco."""
    linhas = [l.strip() for l in texto.splitlines() if l.strip()]
    return linhas[:20]


def normalizar(descricao: str) -> str:
    """Mesma regra dos dois lados do contrato (ver docs/API_CONTRACT.md) —
    maiúsculas, colapsa espaços, remove acentos e pontuação. Qualquer
    divergência aqui gera duplicata silenciosa no app."""
    s = unicodedata.normalize("NFKD", descricao).encode("ascii", "ignore").decode("ascii")
    s = s.upper()
    s = re.sub(r"[^\w\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def hash_parcial(data_iso: str, valor_centavos: int, descricao_original: str) -> str:
    base = f"{data_iso}|{valor_centavos}|{normalizar(descricao_original)}"
    return hashlib.sha256(base.encode("utf-8")).hexdigest()

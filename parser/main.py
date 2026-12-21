"""
Serviço de parsing de extrato/fatura — PDF, OFX e CSV entram, lançamento
estruturado sai. Não sabe nada de contabilidade (classificação, entidade,
transferência): isso é trabalho do app (A1). Contrato completo em
docs/API_CONTRACT.md — esta é a fronteira única entre parser/ e app/.

Esqueleto por enquanto: os três endpoints existem com a forma certa da
resposta, mas /parse ainda não reconhece nenhum banco de verdade (devolve
sempre "layout_nao_reconhecido"). Cada banco vira um módulo novo em
parser/bancos/ que BANCOS_SUPORTADOS referencia.
"""

import hashlib
import re
import unicodedata

from fastapi import FastAPI, UploadFile, Form
from fastapi.responses import JSONResponse

app = FastAPI(title="Parser de extrato/fatura — Casal Financeiro")

# Cada entrada aqui é um banco com parser implementado em parser/bancos/.
# Preencher conforme docs/REQUISITOS.md R2.3 (começar pelos 3 bancos que o
# cliente mais usa).
BANCOS_SUPORTADOS: list[dict] = []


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
    conteudo = await arquivo.read()

    # TODO(A2): detectar o banco (por banco_hint, ou testando cada parser em
    # parser/bancos/ até um reconhecer o layout) e delegar a extração real.
    # Por enquanto nenhum parser está plugado, então toda chamada cai no 422
    # de "não reconhecido" — é o estado esperado até o primeiro banco entrar.
    amostra = _texto_amostra(conteudo, formato)
    return JSONResponse(
        status_code=422,
        content={
            "erro": "layout_nao_reconhecido",
            "banco_detectado": banco_hint,
            "amostra": amostra,
        },
    )


def _texto_amostra(conteudo: bytes, formato: str) -> list[str]:
    """Primeiras ~20 linhas de texto, só para ajudar a escrever o parser do banco."""
    try:
        texto = conteudo.decode("utf-8", errors="ignore")
    except Exception:
        texto = ""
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

"""
Serviço de parsing de extrato/fatura — PDF, OFX e CSV entram, lançamento
estruturado sai. Não sabe nada de contabilidade (classificação, entidade,
transferência): isso é trabalho do app (A1). Contrato completo em
docs/API_CONTRACT.md — esta é a fronteira única entre parser/ e app/.

Módulos plugados hoje são todos GENÉRICOS (não são o layout de nenhum
banco real nomeado — ver o docstring de cada um pro porquê):
  - bancos/generico.py: texto simples (PDF), data+descrição+valor por linha.
  - bancos/ofx_generico.py: <STMTTRN> padrão do formato OFX em si.
  - bancos/csv_generico.py: colunas data/descrição/valor por nome ou posição.
R2.3 ("3 bancos iniciais" nomeados) continua não atendido: sem um extrato
real anonimizado de Itaú/Nubank/etc pra olhar, escrever o regex de um
banco específico seria inventar.

R2.4 (OCR): quando o PDF não tem texto nativo o bastante (extrato
escaneado), `_extrair_texto` cai pra OCR via pytesseract — ver
`_texto_insuficiente`/`_ocr_paginas` abaixo.
"""

import hashlib
import io
import re
import time
import unicodedata

import pdfplumber
from fastapi import FastAPI, UploadFile, Form
from fastapi.responses import JSONResponse

from bancos import generico, ofx_generico, csv_generico

app = FastAPI(title="Parser de extrato/fatura — Casal Financeiro")

_MODULOS_BANCO = [generico, ofx_generico, csv_generico]

BANCOS_SUPORTADOS: list[dict] = [
    {
        "codigo": modulo.CODIGO,
        "nome": modulo.NOME,
        "formatos": modulo.FORMATOS,
        # só "pdf" passa pelo fallback de OCR (R2.4) — OFX/CSV são sempre
        # texto, nunca imagem escaneada.
        "ocr": "pdf" in modulo.FORMATOS,
    }
    for modulo in _MODULOS_BANCO
]


def _tesseract_disponivel() -> bool:
    try:
        import pytesseract

        pytesseract.get_tesseract_version()
        return True
    except Exception:
        # ImportError (pacote não instalado) ou qualquer erro do
        # get_tesseract_version() (binário tesseract ausente do PATH).
        return False


@app.get("/health")
def health():
    return {"status": "ok", "tesseract": _tesseract_disponivel()}


@app.get("/bancos")
def bancos():
    return BANCOS_SUPORTADOS


@app.post("/parse")
async def parse(arquivo: UploadFile, formato: str = Form(...), banco_hint: str | None = Form(None)):
    inicio = time.perf_counter()
    conteudo = await arquivo.read()
    texto, num_paginas, ocr_usado = _extrair_texto(conteudo, formato)

    candidatos = _MODULOS_BANCO
    if banco_hint:
        candidatos = [m for m in _MODULOS_BANCO if m.CODIGO == banco_hint] or _MODULOS_BANCO

    for modulo in candidatos:
        if formato not in modulo.FORMATOS:
            continue
        if modulo.reconhece(texto):
            lancamentos_extraidos = modulo.extrair(texto)
            tempo_ms = round((time.perf_counter() - inicio) * 1000)
            return _montar_resposta(modulo, formato, texto, lancamentos_extraidos, num_paginas, ocr_usado, tempo_ms)

    return JSONResponse(
        status_code=422,
        content={
            "erro": "layout_nao_reconhecido",
            "banco_detectado": banco_hint,
            "amostra": _texto_amostra(texto),
        },
    )


# Abaixo deste número de caracteres por página, texto nativo do PDF é
# tratado como "não tem" (PDF escaneado, sem camada de texto) — aciona o
# fallback de OCR (R2.4). Threshold baixo de propósito: um extrato de
# verdade tem muito mais que isso por página; isto só pega o caso "quase
# vazio" (imagem pura, talvez com metadado/rodapé residual).
_MIN_CARACTERES_POR_PAGINA = 20


def _texto_insuficiente(texto: str, num_paginas: int) -> bool:
    minimo = _MIN_CARACTERES_POR_PAGINA * max(num_paginas, 1)
    return len(texto.strip()) < minimo


def _ocr_paginas(paginas) -> str:
    try:
        import pytesseract
    except ImportError:
        return ""
    textos = []
    for pagina in paginas:
        try:
            imagem = pagina.to_image(resolution=300).original
            textos.append(pytesseract.image_to_string(imagem, lang="por"))
        except Exception:
            # uma página que falha no OCR (imagem corrompida, tesseract
            # indisponível no meio do lote) não derruba as outras.
            continue
    return "\n".join(textos)


def _extrair_texto(conteudo: bytes, formato: str) -> tuple[str, int | None, bool]:
    if formato == "pdf":
        try:
            with pdfplumber.open(io.BytesIO(conteudo)) as pdf:
                texto_nativo = "\n".join(pagina.extract_text() or "" for pagina in pdf.pages)
                num_paginas = len(pdf.pages)
                if not _texto_insuficiente(texto_nativo, num_paginas):
                    return texto_nativo, num_paginas, False
                texto_ocr = _ocr_paginas(pdf.pages)
                if texto_ocr.strip():
                    return texto_ocr, num_paginas, True
                # OCR indisponível (pytesseract/tesseract ausente) ou não
                # achou nada — devolve o que tinha (provavelmente vazio),
                # sem fingir que OCR rodou.
                return texto_nativo, num_paginas, False
        except Exception:
            return "", None, False
    try:
        return conteudo.decode("utf-8", errors="ignore"), None, False
    except Exception:
        return "", None, False


def _montar_resposta(
    modulo,
    formato: str,
    texto: str,
    lancamentos_extraidos: list[dict],
    num_paginas: int | None,
    ocr_usado: bool,
    tempo_ms: int,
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

    # R2.6: só os módulos que sabem ler saldo do próprio texto (hoje, só
    # o layout genérico de PDF, via linha "SALDO ANTERIOR"/"SALDO
    # ATUAL"/"SALDO FINAL") expõem `saldos()` — os demais ficam None,
    # não inventado.
    saldos = modulo.saldos(texto) if hasattr(modulo, "saldos") else {"inicial": None, "final": None}
    saldo_conferido = False
    if saldos["inicial"] is not None and saldos["final"] is not None:
        soma_centavos = sum(round(l["valor"] * 100) for l in lancamentos_extraidos)
        esperado_centavos = round(saldos["inicial"] * 100) + soma_centavos
        saldo_conferido = esperado_centavos == round(saldos["final"] * 100)

    return {
        "banco_detectado": modulo.CODIGO,
        "banco_nome": modulo.NOME,
        "formato": formato,
        "periodo": {
            "inicio": min(datas) if datas else None,
            "fim": max(datas) if datas else None,
        },
        "saldos": saldos,
        "saldo_conferido": saldo_conferido,
        "lancamentos": lancamentos,
        "nao_reconhecidas": [],
        "log": {"paginas": num_paginas, "ocr_usado": ocr_usado, "tempo_ms": tempo_ms},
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

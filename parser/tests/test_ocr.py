"""Testa o fallback de OCR (R2.4): gera um PDF com uma PÁGINA-IMAGEM (texto
desenhado numa imagem PNG e embutido no PDF, sem nenhuma camada de texto
nativo — simula um extrato escaneado de verdade) e confere que
`_extrair_texto` recai pro OCR via pytesseract/tesseract real."""

import io

import pytest
from fastapi.testclient import TestClient
from fpdf import FPDF
from PIL import Image, ImageDraw, ImageFont

from main import _tesseract_disponivel, app

pytestmark = pytest.mark.skipif(
    not _tesseract_disponivel(), reason="tesseract não instalado neste ambiente"
)

LINHAS_EXTRATO = [
    "05/03/2026 PIX RECEBIDO BARBEARIA DO ZE 12345678000190 350,00",
    "06/03/2026 COMPRA CARTAO MERCADO SAO PAULO -89,90",
]


def _gerar_pdf_escaneado(linhas: list[str]) -> bytes:
    largura, altura = 1600, 300 + 80 * len(linhas)
    imagem = Image.new("RGB", (largura, altura), "white")
    desenho = ImageDraw.Draw(imagem)
    fonte = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 36)
    y = 100
    for linha in linhas:
        desenho.text((60, y), linha, fill="black", font=fonte)
        y += 80

    buffer_imagem = io.BytesIO()
    imagem.save(buffer_imagem, format="PNG")
    buffer_imagem.seek(0)

    pdf = FPDF(unit="pt", format=(largura, altura))
    pdf.add_page()
    pdf.image(buffer_imagem, x=0, y=0, w=largura, h=altura)
    # nenhuma chamada a pdf.cell/pdf.text — o PDF não tem camada de texto
    # nativo nenhuma, só a imagem, igual um extrato escaneado de verdade.
    return bytes(pdf.output())


class TestFallbackOcr:
    def setup_method(self):
        self.client = TestClient(app)

    def test_pdf_so_imagem_reconhece_via_ocr(self):
        pdf_bytes = _gerar_pdf_escaneado(LINHAS_EXTRATO)
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("escaneado.pdf", pdf_bytes, "application/pdf")},
            data={"formato": "pdf"},
        )
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["log"]["ocr_usado"] is True
        assert len(corpo["lancamentos"]) == 2
        assert corpo["lancamentos"][0]["data"] == "2026-03-05"
        assert corpo["lancamentos"][0]["valor"] == 350.00
        assert corpo["lancamentos"][1]["valor"] == -89.90

    def test_pdf_com_texto_nativo_nao_usa_ocr(self):
        # mesmo conteúdo, mas como texto nativo (via fpdf cell, não imagem)
        # — não deve acionar OCR.
        pdf = FPDF()
        pdf.add_page()
        pdf.set_font("Helvetica", size=11)
        for linha in LINHAS_EXTRATO:
            pdf.cell(0, 8, linha, new_x="LMARGIN", new_y="NEXT")
        pdf_bytes = bytes(pdf.output())

        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("extrato.pdf", pdf_bytes, "application/pdf")},
            data={"formato": "pdf"},
        )
        corpo = resposta.json()
        assert corpo["log"]["ocr_usado"] is False
        assert len(corpo["lancamentos"]) == 2

    def test_health_relata_tesseract_disponivel(self):
        resposta = self.client.get("/health")
        assert resposta.json() == {"status": "ok", "tesseract": True}

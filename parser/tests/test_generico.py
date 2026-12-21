"""
Testa o módulo parser/bancos/generico.py isolado (parsing de texto puro) e
a pipeline inteira (PDF real -> pdfplumber -> reconhece -> extrair -> hash)
através do endpoint /parse de verdade. O PDF é gerado na hora com fpdf2 —
não é extrato de ninguém, é só pra provar que a extração de texto do
pdfplumber bate com o que o regex espera.
"""

import io

import pytest
from fastapi.testclient import TestClient
from fpdf import FPDF

from bancos import generico
from main import app, hash_parcial


def _gerar_pdf(linhas: list[str]) -> bytes:
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=11)
    for linha in linhas:
        pdf.cell(0, 8, linha, new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())


EXTRATO_EXEMPLO = [
    "EXTRATO DE CONTA CORRENTE - PERIODO 01/03/2026 A 31/03/2026",
    "SALDO ANTERIOR ........ 1.234,56",
    "05/03/2026 PIX RECEBIDO BARBEARIA DO ZE 12345678000190 350,00",
    "06/03/2026 COMPRA CARTAO MERCADO SAO PAULO -89,90",
    "10/03/2026 TARIFA MANUTENCAO CONTA -29,90",
]


class TestModuloGenerico:
    def test_reconhece_retorna_false_para_texto_sem_padrao(self):
        assert generico.reconhece("texto qualquer sem nenhuma linha de lancamento") is False

    def test_reconhece_retorna_true_com_pelo_menos_duas_linhas(self):
        texto = "\n".join(EXTRATO_EXEMPLO)
        assert generico.reconhece(texto) is True

    def test_extrai_tres_lancamentos_ignorando_cabecalho_e_saldo(self):
        texto = "\n".join(EXTRATO_EXEMPLO)
        lancamentos = generico.extrair(texto)
        assert len(lancamentos) == 3
        assert lancamentos[0]["data"] == "2026-03-05"
        assert lancamentos[0]["valor"] == 350.00
        assert lancamentos[0]["contraparte"] == {
            "nome": "PIX RECEBIDO BARBEARIA DO ZE",
            "documento": "12345678000190",
        }
        assert lancamentos[1]["valor"] == -89.90
        assert lancamentos[1]["contraparte"] is None

    def test_valor_com_milhar_e_decimal_brasileiro(self):
        texto = "15/03/2026 TRANSFERENCIA RECEBIDA 1.500,00"
        lancamentos = generico.extrair(texto)
        assert lancamentos[0]["valor"] == 1500.00


class TestEndpointParse:
    def setup_method(self):
        self.client = TestClient(app)

    def test_pdf_reconhecido_devolve_200_com_lancamentos_e_hash(self):
        pdf_bytes = _gerar_pdf(EXTRATO_EXEMPLO)
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("extrato.pdf", pdf_bytes, "application/pdf")},
            data={"formato": "pdf"},
        )
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["banco_detectado"] == "000"
        assert len(corpo["lancamentos"]) == 3
        assert corpo["periodo"]["inicio"] == "2026-03-05"
        assert corpo["periodo"]["fim"] == "2026-03-10"
        assert corpo["saldos"] == {"inicial": None, "final": None}
        assert corpo["log"]["paginas"] == 1

        primeiro = corpo["lancamentos"][0]
        esperado = hash_parcial("2026-03-05", 35000, primeiro["descricao_original"])
        assert primeiro["hash_parcial"] == esperado

    def test_pdf_sem_padrao_reconhecivel_devolve_422(self):
        pdf_bytes = _gerar_pdf(["Documento qualquer sem formato de extrato."])
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("qualquer.pdf", pdf_bytes, "application/pdf")},
            data={"formato": "pdf"},
        )
        assert resposta.status_code == 422
        assert resposta.json()["erro"] == "layout_nao_reconhecido"

    def test_banco_hint_desconhecido_nao_quebra_e_ainda_tenta_todos(self):
        pdf_bytes = _gerar_pdf(EXTRATO_EXEMPLO)
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("extrato.pdf", pdf_bytes, "application/pdf")},
            data={"formato": "pdf", "banco_hint": "999"},
        )
        assert resposta.status_code == 200

    def test_bancos_endpoint_lista_o_modulo_registrado(self):
        resposta = self.client.get("/bancos")
        assert resposta.status_code == 200
        codigos = [b["codigo"] for b in resposta.json()]
        assert "000" in codigos

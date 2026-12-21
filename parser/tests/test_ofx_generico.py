"""Testa bancos/ofx_generico.py isolado e via /parse — OFX de exemplo
escrito à mão (SGML 1.x, o estilo mais comum em export de banco
brasileiro), não é extrato de ninguém."""

from fastapi.testclient import TestClient

from bancos import ofx_generico
from main import app

OFX_EXEMPLO = """OFXHEADER:100
DATA:OFXSGML
VERSION:102

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260305120000[-3:BRT]
<TRNAMT>350.00
<FITID>202603050001
<MEMO>PIX RECEBIDO BARBEARIA DO ZE 12345678000190
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260306120000[-3:BRT]
<TRNAMT>-89.90
<FITID>202603060001
<MEMO>COMPRA CARTAO MERCADO SAO PAULO
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>1494.66
<DTASOF>20260306120000[-3:BRT]
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>
"""


class TestModuloOfxGenerico:
    def test_reconhece_retorna_false_sem_stmttrn(self):
        assert ofx_generico.reconhece("<OFX>sem nenhuma transação aqui</OFX>") is False

    def test_reconhece_retorna_true_com_stmttrn(self):
        assert ofx_generico.reconhece(OFX_EXEMPLO) is True

    def test_extrai_dois_lancamentos(self):
        lancamentos = ofx_generico.extrair(OFX_EXEMPLO)
        assert len(lancamentos) == 2
        assert lancamentos[0]["data"] == "2026-03-05"
        assert lancamentos[0]["valor"] == 350.00
        assert lancamentos[0]["contraparte"] == {
            "nome": "PIX RECEBIDO BARBEARIA DO ZE",
            "documento": "12345678000190",
        }
        assert lancamentos[0]["pagamento"] == "pix"
        assert lancamentos[1]["valor"] == -89.90
        assert lancamentos[1]["contraparte"] is None
        assert lancamentos[1]["pagamento"] is None

    def test_aceita_xml_2x_com_tag_de_fechamento(self):
        texto = (
            "<OFX><STMTTRN>"
            "<TRNTYPE>DEBIT</TRNTYPE>"
            "<DTPOSTED>20260310</DTPOSTED>"
            "<TRNAMT>-29.90</TRNAMT>"
            "<MEMO>TARIFA MANUTENCAO CONTA</MEMO>"
            "</STMTTRN></OFX>"
        )
        lancamentos = ofx_generico.extrair(texto)
        assert len(lancamentos) == 1
        assert lancamentos[0]["data"] == "2026-03-10"
        assert lancamentos[0]["valor"] == -29.90


class TestEndpointParseOfx:
    def setup_method(self):
        self.client = TestClient(app)

    def test_ofx_reconhecido_devolve_200(self):
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("extrato.ofx", OFX_EXEMPLO.encode("utf-8"), "application/x-ofx")},
            data={"formato": "ofx"},
        )
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["banco_detectado"] == "000-ofx"
        assert len(corpo["lancamentos"]) == 2
        assert corpo["periodo"] == {"inicio": "2026-03-05", "fim": "2026-03-06"}

    def test_ofx_nao_reconhecido_devolve_422(self):
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("qualquer.ofx", b"isto nao e um OFX de verdade", "application/x-ofx")},
            data={"formato": "ofx"},
        )
        assert resposta.status_code == 422

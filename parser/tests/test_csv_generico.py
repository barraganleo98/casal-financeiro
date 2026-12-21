"""Testa bancos/csv_generico.py isolado e via /parse — CSVs de exemplo
escritos à mão, não é export de nenhum banco real."""

from fastapi.testclient import TestClient

from bancos import csv_generico
from main import app

CSV_COM_CABECALHO = (
    # delimitador vírgula exige valor com ponto decimal (vírgula decimal
    # colidiria com o próprio delimitador) — ver test_valor_e_data_... pra
    # BRL de verdade (vírgula decimal) com ponto e vírgula como delimitador.
    "Data,Descricao,Valor\n"
    "05/03/2026,PIX RECEBIDO BARBEARIA DO ZE 12345678000190,350.00\n"
    "06/03/2026,COMPRA CARTAO MERCADO SAO PAULO,-89.90\n"
)

CSV_SEM_CABECALHO_COM_PONTO_VIRGULA = (
    "05/03/2026;PIX RECEBIDO BARBEARIA DO ZE 12345678000190;350,00\n"
    "06/03/2026;COMPRA CARTAO MERCADO SAO PAULO;-89,90\n"
)

CSV_VALOR_AMERICANO = "2026-03-05,TRANSFERENCIA RECEBIDA,1500.00\n2026-03-06,PAGAMENTO,-200.50\n"


class TestModuloCsvGenerico:
    def test_reconhece_false_para_texto_aleatorio(self):
        assert csv_generico.reconhece("isto,nao,e\num csv,de,lancamento") is False

    def test_reconhece_true_com_cabecalho_por_nome(self):
        assert csv_generico.reconhece(CSV_COM_CABECALHO) is True

    def test_extrai_por_nome_de_coluna_ignorando_cabecalho(self):
        lancamentos = csv_generico.extrair(CSV_COM_CABECALHO)
        assert len(lancamentos) == 2
        assert lancamentos[0]["data"] == "2026-03-05"
        assert lancamentos[0]["valor"] == 350.00
        assert lancamentos[0]["contraparte"] == {
            "nome": "PIX RECEBIDO BARBEARIA DO ZE",
            "documento": "12345678000190",
        }
        assert lancamentos[1]["valor"] == -89.90

    def test_extrai_por_posicao_sem_cabecalho_com_ponto_e_virgula(self):
        lancamentos = csv_generico.extrair(CSV_SEM_CABECALHO_COM_PONTO_VIRGULA)
        assert len(lancamentos) == 2
        assert lancamentos[0]["data"] == "2026-03-05"
        assert lancamentos[0]["valor"] == 350.00

    def test_extrai_valor_e_data_em_formato_americano(self):
        lancamentos = csv_generico.extrair(CSV_VALOR_AMERICANO)
        assert len(lancamentos) == 2
        assert lancamentos[0]["data"] == "2026-03-05"
        assert lancamentos[0]["valor"] == 1500.00
        assert lancamentos[1]["valor"] == -200.50

    def test_saldos_sempre_none(self):
        assert csv_generico.saldos(CSV_COM_CABECALHO) == {"inicial": None, "final": None}


class TestEndpointParseCsv:
    def setup_method(self):
        self.client = TestClient(app)

    def test_csv_reconhecido_devolve_200(self):
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("extrato.csv", CSV_COM_CABECALHO.encode("utf-8"), "text/csv")},
            data={"formato": "csv"},
        )
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["banco_detectado"] == "000-csv"
        assert len(corpo["lancamentos"]) == 2
        assert corpo["saldos"] == {"inicial": None, "final": None}
        assert corpo["saldo_conferido"] is False

    def test_csv_nao_reconhecido_devolve_422(self):
        resposta = self.client.post(
            "/parse",
            files={"arquivo": ("qualquer.csv", b"a,b,c\nx,y,z\n", "text/csv")},
            data={"formato": "csv"},
        )
        assert resposta.status_code == 422

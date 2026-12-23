import { NextResponse } from "next/server";
import { requireUsuario } from "@/lib/auth";
import { listLancamentosParaRelatorioCompleto } from "@/db/queries/relatorios";
import { escaparCampoCsv } from "@/lib/relatorios/csv";
import { registrarAcesso } from "@/lib/auditoria/log";

/** R5.7: pacote de exportação pro contador — CSV com o que o lançamento tem,
 * por entidade e ano. Ainda não é um "pacote" completo (DRE formatado,
 * anexos) — é a base mínima que já serve pra conferência externa. */
export async function GET(request: Request) {
  const usuario = await requireUsuario();
  const { searchParams } = new URL(request.url);
  const entidadeId = searchParams.get("entidadeId") || undefined;
  const ano = Number(searchParams.get("ano") || new Date().getFullYear());

  const linhas = await listLancamentosParaRelatorioCompleto(usuario.tenantId, ano, entidadeId);

  // R6.4: dado saindo do sistema — o ponto mais importante pra auditar.
  await registrarAcesso({
    tenantId: usuario.tenantId,
    usuarioId: usuario.id,
    acao: "export",
    tabela: "lancamentos",
  });

  const cabecalho = [
    "data",
    "data_competencia",
    "entidade",
    "conta_bancaria",
    "descricao",
    "valor",
    "tipo",
    "classificacao",
    "categoria",
    "pagamento",
  ];
  const escapar = escaparCampoCsv;
  const csv = [
    cabecalho.join(","),
    ...linhas.map((l) =>
      [
        l.data,
        l.dataCompetencia ?? l.data,
        escapar(l.entidadeNome),
        escapar(l.contaBancariaNome),
        escapar(l.descricao),
        l.valor,
        l.tipo,
        l.classificacao,
        escapar(l.categoriaNome),
        l.pagamento ?? "",
      ].join(","),
    ),
  ].join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lancamentos-${ano}.csv"`,
    },
  });
}

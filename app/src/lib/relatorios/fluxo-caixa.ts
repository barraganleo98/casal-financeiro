export type LancamentoParaFluxo = {
  data: string; // ISO yyyy-mm-dd — regime de CAIXA (não usa data_competencia aqui)
  valor: string;
  tipo: "receita" | "despesa" | "transferencia";
};

export type MesFluxo = {
  mes: string; // "yyyy-mm"
  entradas: number;
  saidas: number;
  saldoMes: number;
  saldoAcumulado: number;
};

/**
 * R5.2 (só a parte "realizado" — "projetado" não está implementado nesta
 * fase, precisa do motor de recorrentes que ainda não existe no schema
 * novo, ver docs/REQUISITOS.md R7.2). Agrupa por mês em regime de CAIXA
 * (campo `data`, não `data_competencia` — ver docs/SCHEMA.md), excluindo
 * transferência interna confirmada.
 */
export function agruparFluxoCaixaPorMes(
  lancamentos: LancamentoParaFluxo[],
  saldoInicial: number,
): MesFluxo[] {
  const porMes = new Map<string, { entradas: number; saidas: number }>();

  for (const l of lancamentos) {
    if (l.tipo === "transferencia") continue;
    const mes = l.data.slice(0, 7);
    const bucket = porMes.get(mes) ?? { entradas: 0, saidas: 0 };
    const valor = Number(l.valor);
    if (valor >= 0) bucket.entradas += valor;
    else bucket.saidas += valor;
    porMes.set(mes, bucket);
  }

  const meses = [...porMes.keys()].sort();
  let acumulado = saldoInicial;
  return meses.map((mes) => {
    const { entradas, saidas } = porMes.get(mes)!;
    const saldoMes = entradas + saidas;
    acumulado += saldoMes;
    return { mes, entradas, saidas, saldoMes, saldoAcumulado: acumulado };
  });
}

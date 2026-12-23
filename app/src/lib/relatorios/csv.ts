/**
 * Escapa um campo pro export CSV do R5.7 (`/api/export`). Dois cuidados:
 * aspas duplicadas (CSV padrão) e, mais importante, formula injection —
 * `descricao` pode vir de um extrato importado (texto de terceiro, não
 * confiável, ver parser/bancos/generico.py) e um valor começando com
 * `= + - @` dispara fórmula no Excel/Sheets/LibreOffice quando o contador
 * abre o arquivo. Prefixar com `'` neutraliza isso sem mudar o valor visível.
 */
export function escaparCampoCsv(valor: string | null): string {
  let texto = valor ?? "";
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replace(/"/g, '""')}"`;
}

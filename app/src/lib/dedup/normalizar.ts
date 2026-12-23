import { createHash } from "node:crypto";

/**
 * Espelho EXATO de parser/main.py:normalizar() (ver docs/API_CONTRACT.md).
 * Maiúsculas, remove acentos/pontuação, colapsa espaços. Qualquer
 * divergência entre os dois lados gera duplicata silenciosa na importação
 * (R2.5) — testado em tests/unit/dedup_hash.test.ts.
 */
export function normalizar(descricao: string): string {
  const semAcento = descricao
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, ""); // equivalente a encode("ascii","ignore") em Python
  const maiuscula = semAcento.toUpperCase();
  const semPontuacao = maiuscula.replace(/[^\w\s]/g, " ");
  return semPontuacao.replace(/\s+/g, " ").trim();
}

/** valor em reais (ex.: "12.50" ou -12.5) -> inteiro em centavos, igual ao parser. */
export function valorEmCentavos(valor: number | string): number {
  return Math.round(Number(valor) * 100);
}

/**
 * Mesma fórmula que parser/main.py:hash_parcial() — usado tanto para o que
 * vem do parser (R2) quanto para lançamento manual (pra dedup funcionar
 * entre os dois caminhos de entrada).
 */
export function hashParcial(
  dataIso: string,
  valorCentavos: number,
  descricaoOriginal: string,
): string {
  const base = `${dataIso}|${valorCentavos}|${normalizar(descricaoOriginal)}`;
  return createHash("sha256").update(base, "utf-8").digest("hex");
}

/** hash_dedup = sha256(conta_bancaria_id + "|" + hash_parcial), ver API_CONTRACT.md. */
export function hashDedup(contaBancariaId: string, hashParcialValor: string): string {
  return createHash("sha256")
    .update(`${contaBancariaId}|${hashParcialValor}`, "utf-8")
    .digest("hex");
}

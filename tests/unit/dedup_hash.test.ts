/**
 * Primeiro teste que A3 deve manter verde: a regra de `normalizar()` do
 * docs/API_CONTRACT.md precisa ser EXATAMENTE igual nos dois lados do
 * contrato (parser/main.py em Python, e o lado que compõe o hash final em
 * app/). Qualquer divergência aqui gera duplicata silenciosa na importação
 * (R2.5) — é por isso que este teste vem antes de qualquer outro.
 *
 * Ainda não há implementação do lado do app/ pra importar aqui (é trabalho
 * da sessão A1) — este arquivo é o lembrete de que o teste precisa nascer
 * junto com a função, não depois.
 */
import { describe, it, expect } from "vitest";

describe.todo("normalizar() bate com parser/main.py:normalizar() para os mesmos casos", () => {
  // Casos a cobrir quando a função existir em app/src/lib/.../normalizar.ts:
  // - acentos: "PADARIA DO JOÃO" -> "PADARIA DO JOAO"
  // - pontuação: "PIX - TRANSF. 123" -> "PIX TRANSF 123"
  // - espaços duplicados: "A   B" -> "A B"
  // - maiúsculas já normalizadas não mudam
});

describe.todo("hash_dedup é estável para o mesmo lançamento reimportado", () => {
  // Reimportar o mesmo arquivo duas vezes não deve gerar duas linhas em
  // `lancamentos` (constraint unique (tenant_id, conta_bancaria_id, hash_dedup)
  // no schema cobre isso no banco; este teste cobre a composição do hash
  // antes de chegar lá).
});

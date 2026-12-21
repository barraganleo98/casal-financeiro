/**
 * Porta de legacy/telegram-bot/worker.js:parseMensagem — mesma heurística
 * de texto livre ("45 mercado", "gastei 45 no mercado"), com uma diferença
 * deliberada: o legado filtrava categorias candidatas por `c.tipo===tipo`
 * (Categorias tinha uma coluna Tipo); a tabela `categorias` do sistema
 * novo não guarda tipo (ver docs/SEGURANCA.md R7.2 e a nota de escopo em
 * scripts/migrar-legado-xlsx.ts — o tipo de cada LANÇAMENTO já vem do
 * sinal do valor, uma categoria em si não precisa ser só-receita ou
 * só-despesa). Por isso aqui a busca por apelido/nome roda em TODAS as
 * categorias do tenant, não só nas "do tipo certo" — resultado prático
 * igual na esmagadora maioria dos casos (ninguém chama uma despesa de
 * "salário"), e sem perder a possibilidade de reaproveitar a mesma
 * categoria nos dois sentidos (ex.: "Reembolso" pode ser receita ou
 * estorno de despesa).
 *
 * O "Conta" (Pessoal/Conjunta, adivinhado por palavra-chave) do legado
 * NÃO foi portado — o sistema novo exige entidade_id/conta_bancaria_id
 * estruturados, e adivinhar isso por palavra-chave teria consequência
 * financeira real (ver migration 0005). Em vez disso, o webhook usa a
 * entidade/conta PADRÃO configurada pra cada pessoa.
 */

export type CategoriaParaParsing = { nome: string; apelidos: string[] };

export type MensagemParseada = {
  valor: number;
  tipo: "receita" | "despesa";
  categoriaNome: string;
  categoriaCerta: boolean; // false = caiu no fallback "Outros", não achou por palavra-chave
  pagamento: string;
};

const RECEITA_KEYWORDS = ["recebi", "ganhei", "entrou", "freela", "venda", "vendi", "salário", "salario"];

const PAGAMENTOS: Record<string, string> = {
  pix: "pix",
  débito: "debito",
  debito: "debito",
  crédito: "credito",
  credito: "credito",
  dinheiro: "dinheiro",
  boleto: "boleto",
};

export function parseMensagem(texto: string, categorias: CategoriaParaParsing[]): MensagemParseada | null {
  const lower = texto.toLowerCase();
  const numMatch = texto.match(/(\d+(?:[.,]\d{1,2})?)/);
  if (!numMatch) return null;
  const valor = parseFloat(numMatch[1].replace(",", "."));
  if (!valor || valor <= 0) return null;

  const tipo: "receita" | "despesa" = RECEITA_KEYWORDS.some((k) => lower.includes(k)) ? "receita" : "despesa";

  const restante = lower.replace(numMatch[0], "");
  let categoriaNome: string | null = null;
  for (const c of categorias) {
    const chaves = [c.nome, ...(c.apelidos || [])].map((s) => s.toLowerCase().trim()).filter(Boolean);
    if (chaves.some((chave) => restante.includes(chave))) {
      categoriaNome = c.nome;
      break;
    }
  }
  const categoriaCerta = !!categoriaNome;
  if (!categoriaNome) categoriaNome = "Outros";

  let pagamento = "pix";
  for (const [chave, nome] of Object.entries(PAGAMENTOS)) {
    if (lower.includes(chave)) {
      pagamento = nome;
      break;
    }
  }

  return { valor, tipo, categoriaNome, categoriaCerta, pagamento };
}

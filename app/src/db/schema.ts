/**
 * Camada tipada (Drizzle) sobre o schema definido em docs/SCHEMA.md e
 * aplicado via supabase/migrations/. Este arquivo NÃO gera migrations —
 * o schema SQL é hand-authored e só o dono do produto aprova mudança nele
 * (ver docs/SCHEMA.md). Quando o schema mudar lá, espelhe aqui.
 */
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  timestamp,
  numeric,
  integer,
  jsonb,
  bigserial,
  date,
  unique,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// ============================================================
// ENUMS
// ============================================================
export const tipoEntidade = pgEnum("tipo_entidade", ["PJ", "PF"]);
export const tipoLancamento = pgEnum("tipo_lancamento", [
  "receita",
  "despesa",
  "transferencia",
]);
export const origemLancamento = pgEnum("origem_lancamento", [
  "manual",
  "pdf",
  "ofx",
  "csv",
  "bot_telegram",
  "recorrente", // R7.2 — gerado por app/scripts/gerar-lancamentos-recorrentes.ts
]);
export const statusImportacao = pgEnum("status_importacao", [
  "completa",
  "parcial",
  "falhou",
]);
export const statusConciliacao = pgEnum("status_conciliacao", [
  "sugerida",
  "confirmada",
  "rejeitada",
]);

export const classificacaoContabil = pgEnum("classificacao_contabil", [
  "salario_clt",
  "pro_labore",
  "distribuicao_lucro",
  "receita_servico",
  "receita_venda",
  "freela",
  "mutuo_concedido",
  "mutuo_devolucao",
  "aporte_socio",
  "transferencia_interna",
  "despesa_operacional",
  "despesa_pessoal",
  "imposto_das",
  "imposto_outros",
  "tarifa_bancaria",
  "estorno",
  "investimento",
  "nao_classificado",
]);

export const naturezaConciliacao = pgEnum("natureza_conciliacao", [
  "pj_para_pf_prolabore",
  "pj_para_pf_lucro",
  "pj_para_pf_mutuo",
  "pf_para_pj_aporte",
  "pf_para_pj_devolucao",
  "entre_pjs",
  "entre_pfs",
  "mesma_entidade_contas",
]);

// ============================================================
// TENANCY
// ============================================================
export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const usuarios = pgTable("usuarios", {
  id: uuid("id").primaryKey(), // references auth.users(id) — gerenciado pelo Supabase Auth
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  email: text("email").notNull(),
  nome: text("nome").notNull(),
  papel: text("papel").notNull().default("owner"), // owner | editor | viewer
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================
// PESSOAS E ENTIDADES
// ============================================================
export const pessoas = pgTable("pessoas", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  nome: text("nome").notNull(),
  telegramChatId: text("telegram_chat_id"),
  // R7.2 (bot do Telegram): entidade/conta padrão pra lançamento via bot —
  // nunca adivinhada por palavra-chave na mensagem, só configurada aqui
  // (ver migration 0005). Forward ref: entidades/contasBancarias ainda
  // não existem neste ponto do arquivo — `references` toma uma função
  // por causa exatamente disso (mesmo padrão de lancamentos.recorrenteId).
  entidadePadraoId: uuid("entidade_padrao_id").references((): AnyPgColumn => entidades.id),
  contaBancariaPadraoId: uuid("conta_bancaria_padrao_id").references((): AnyPgColumn => contasBancarias.id),
  ativo: boolean("ativo").notNull().default(true),
});

export const entidades = pgTable(
  "entidades",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    nome: text("nome").notNull(),
    tipo: tipoEntidade("tipo").notNull(),
    // R6.2: cifrado (AES-256-GCM, app/src/lib/criptografia/documento.ts) —
    // nunca o CNPJ/CPF em claro. documentoHash é o HMAC determinístico
    // usado pra comparação exata/unique (ver migration 0003).
    documentoCifrado: text("documento_cifrado"),
    documentoHash: text("documento_hash"),
    pessoaId: uuid("pessoa_id").references(() => pessoas.id),
    regimeTributario: text("regime_tributario"), // MEI | SN | LP | null p/ PF
    ativo: boolean("ativo").notNull().default(true),
  },
  (t) => ({
    tenantDocumentoHashUnique: unique().on(t.tenantId, t.documentoHash),
  }),
);

export const contasBancarias = pgTable("contas_bancarias", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  entidadeId: uuid("entidade_id").notNull().references(() => entidades.id),
  bancoCodigo: text("banco_codigo"), // COMPE: 341, 237, 260...
  bancoNome: text("banco_nome").notNull(),
  agencia: text("agencia"),
  numero: text("numero"),
  tipo: text("tipo").notNull().default("corrente"), // corrente | poupanca | pagamento | cartao
  saldoInicial: numeric("saldo_inicial", { precision: 14, scale: 2 }).notNull().default("0"),
  dataSaldoInicial: date("data_saldo_inicial"),
  ativo: boolean("ativo").notNull().default(true),
});

// ============================================================
// CONTRAPARTES (pivô do matching)
// ============================================================
export const contrapartes = pgTable(
  "contrapartes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    nome: text("nome").notNull(),
    // R6.2: cifrado — mesmo esquema de entidades.documentoCifrado/documentoHash acima.
    documentoCifrado: text("documento_cifrado"),
    documentoHash: text("documento_hash"),
    entidadePropriaId: uuid("entidade_propria_id").references(() => entidades.id), // preenchido = é conta do próprio usuário
  },
  (t) => ({
    tenantDocumentoHashUnique: unique().on(t.tenantId, t.documentoHash),
  }),
);

// ============================================================
// CATEGORIAS (compatível com o legado)
// ============================================================
export const categorias = pgTable("categorias", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  nome: text("nome").notNull(),
  grupo: text("grupo"),
  apelidos: text("apelidos").array().notNull().default([]), // migra os apelidos do bot do Telegram
});

// ============================================================
// IMPORTAÇÕES
// ============================================================
export const importacoes = pgTable(
  "importacoes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    contaBancariaId: uuid("conta_bancaria_id").notNull().references(() => contasBancarias.id),
    arquivoNome: text("arquivo_nome").notNull(),
    arquivoHash: text("arquivo_hash").notNull(), // sha256 do arquivo inteiro
    formato: text("formato").notNull(), // pdf | ofx | csv
    bancoDetectado: text("banco_detectado"),
    periodoInicio: date("periodo_inicio"),
    periodoFim: date("periodo_fim"),
    saldoInicialLido: numeric("saldo_inicial_lido", { precision: 14, scale: 2 }),
    saldoFinalLido: numeric("saldo_final_lido", { precision: 14, scale: 2 }),
    saldoConferido: boolean("saldo_conferido"), // saldo_inicial + soma dos lançamentos = saldo_final
    qtdLida: integer("qtd_lida").notNull().default(0),
    qtdImportada: integer("qtd_importada").notNull().default(0),
    qtdDuplicada: integer("qtd_duplicada").notNull().default(0),
    status: statusImportacao("status").notNull(),
    log: jsonb("log").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    tenantContaHashUnique: unique().on(t.tenantId, t.contaBancariaId, t.arquivoHash),
  }),
);

// ============================================================
// LANÇAMENTOS
// ============================================================
export const lancamentos = pgTable(
  "lancamentos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    entidadeId: uuid("entidade_id").notNull().references(() => entidades.id),
    contaBancariaId: uuid("conta_bancaria_id").notNull().references(() => contasBancarias.id),
    data: date("data").notNull(), // regime de caixa
    dataCompetencia: date("data_competencia"), // regime de competência (default = data)
    valor: numeric("valor", { precision: 14, scale: 2 }).notNull(), // negativo = saída
    tipo: tipoLancamento("tipo").notNull(),
    categoriaId: uuid("categoria_id").references(() => categorias.id),
    classificacao: classificacaoContabil("classificacao").notNull().default("nao_classificado"),
    confianca: numeric("confianca", { precision: 3, scale: 2 }), // 0.00 a 1.00
    revisado: boolean("revisado").notNull().default(false),
    contraparteId: uuid("contraparte_id").references(() => contrapartes.id),
    transferenciaParId: uuid("transferencia_par_id"),
    importacaoId: uuid("importacao_id").references(() => importacoes.id),
    origem: origemLancamento("origem").notNull(),
    hashDedup: text("hash_dedup").notNull(),
    descricao: text("descricao"),
    descricaoOriginal: text("descricao_original"), // texto cru do extrato, nunca sobrescrito
    pagamento: text("pagamento"), // pix | ted | doc | boleto | debito | credito | dinheiro
    cartaoId: uuid("cartao_id"),
    parcelaAtual: integer("parcela_atual"),
    parcelaTotal: integer("parcela_total"),
    recorrenteId: uuid("recorrente_id").references((): AnyPgColumn => recorrentes.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    tenantContaHashUnique: unique().on(t.tenantId, t.contaBancariaId, t.hashDedup),
  }),
);

// ============================================================
// RECORRENTES (R7.2)
// ============================================================
export const recorrentes = pgTable("recorrentes", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  entidadeId: uuid("entidade_id").notNull().references(() => entidades.id),
  contaBancariaId: uuid("conta_bancaria_id").notNull().references(() => contasBancarias.id),
  nome: text("nome").notNull(),
  tipo: tipoLancamento("tipo").notNull(), // só receita|despesa — check no banco (0004)
  valor: numeric("valor", { precision: 14, scale: 2 }).notNull(), // sempre positivo, sinal vem de `tipo`
  categoriaId: uuid("categoria_id").references(() => categorias.id),
  dia: integer("dia").notNull(), // dia do mês, 1-31 — check no banco (0004)
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================
// METAS + RESERVA DE EMERGÊNCIA (0007)
// ============================================================
export const metas = pgTable("metas", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  nome: text("nome").notNull(),
  valorAlvo: numeric("valor_alvo", { precision: 14, scale: 2 }).notNull(),
  valorAtual: numeric("valor_atual", { precision: 14, scale: 2 }).notNull().default("0"),
  prazo: date("prazo"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reservasEmergencia = pgTable("reservas_emergencia", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  nome: text("nome").notNull(),
  valorAlvo: numeric("valor_alvo", { precision: 14, scale: 2 }),
  prazo: date("prazo"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reservaMovimentos = pgTable("reserva_movimentos", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  reservaId: uuid("reserva_id").notNull().references(() => reservasEmergencia.id),
  data: date("data").notNull(),
  tipo: text("tipo").notNull(), // aporte | retirada — check no banco (0007)
  valor: numeric("valor", { precision: 14, scale: 2 }).notNull(), // sempre positivo, sinal vem de `tipo`
  origem: text("origem"),
  local: text("local"),
  pessoaId: uuid("pessoa_id").references(() => pessoas.id),
  observacao: text("observacao"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================
// PATRIMÔNIO (0008)
// ============================================================
export const patrimonioItens = pgTable("patrimonio_itens", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  nome: text("nome").notNull(),
  tipo: text("tipo").notNull(), // ativo | divida — check no banco (0008)
  valor: numeric("valor", { precision: 14, scale: 2 }).notNull(), // sempre positivo, sinal vem de `tipo`
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================
// REGRAS DE CLASSIFICAÇÃO
// ============================================================
export const regrasClassificacao = pgTable("regras_classificacao", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  prioridade: integer("prioridade").notNull().default(100), // menor roda primeiro
  padraoDescricao: text("padrao_descricao"), // regex ou substring
  contraparteDocumento: text("contraparte_documento"),
  entidadeId: uuid("entidade_id").references(() => entidades.id),
  valorMin: numeric("valor_min", { precision: 14, scale: 2 }),
  valorMax: numeric("valor_max", { precision: 14, scale: 2 }),
  classificacao: classificacaoContabil("classificacao").notNull(),
  categoriaId: uuid("categoria_id").references(() => categorias.id),
  origem: text("origem").notNull().default("manual"), // manual | aprendida
  acertos: integer("acertos").notNull().default(0),
  erros: integer("erros").notNull().default(0),
  ativa: boolean("ativa").notNull().default(true),
});

// ============================================================
// CONCILIAÇÃO
// ============================================================
export const conciliacoes = pgTable(
  "conciliacoes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    lancamentoSaidaId: uuid("lancamento_saida_id").notNull().references(() => lancamentos.id),
    lancamentoEntradaId: uuid("lancamento_entrada_id").notNull().references(() => lancamentos.id),
    score: numeric("score", { precision: 3, scale: 2 }).notNull(),
    natureza: naturezaConciliacao("natureza"),
    status: statusConciliacao("status").notNull().default("sugerida"),
    confirmadoPor: uuid("confirmado_por").references(() => usuarios.id),
    confirmadoEm: timestamp("confirmado_em", { withTimezone: true }),
  },
  (t) => ({
    parUnique: unique().on(t.lancamentoSaidaId, t.lancamentoEntradaId),
  }),
);

// ============================================================
// AUDITORIA
// ============================================================
export const logAcesso = pgTable("log_acesso", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  usuarioId: uuid("usuario_id").references(() => usuarios.id),
  acao: text("acao").notNull(), // login | read | create | update | delete | export
  tabela: text("tabela"),
  registroId: uuid("registro_id"),
  ip: text("ip"), // inet no Postgres; texto aqui, sem custom type por ora
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// `conta_corrente_socios` é uma VIEW (ver supabase/migrations/0001_schema_inicial.sql),
// não uma tabela — consultar com SQL puro (`db.execute(sql\`select * from conta_corrente_socios ...\`)`)
// em vez de mapear como pgTable.

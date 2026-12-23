/**
 * R7.2: porta de legacy/telegram-bot/worker.js — recebe mensagens do
 * Telegram e lança direto no sistema novo (antes era Microsoft
 * Graph/OneDrive; agora é a mesma `pessoas`/`categorias`/`lancamentos`
 * que o resto do app usa, via a mesma camada de query/RLS).
 *
 * Sem sessão Supabase (quem chama é o Telegram, não alguém logado) — por
 * isso esta rota está em PUBLIC_PATHS (src/lib/supabase/middleware.ts) e
 * se autentica sozinha pelo header X-Telegram-Bot-Api-Secret-Token
 * (configurado no setWebhook, ver .env.example), igual o Worker antigo.
 *
 * Sempre responde 200 "ok" pro Telegram (ele reenvia em loop se não
 * receber 2xx) — o resultado de verdade vai na mensagem de resposta pro
 * chat, não no status HTTP.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getPessoaPorTelegramChatId } from "@/db/queries/pessoas";
import { listCategorias, getOuCriarCategoriaPorNome } from "@/db/queries/categorias";
import { getContaBancaria } from "@/db/queries/contas-bancarias";
import { createLancamentoBotTelegram } from "@/db/queries/lancamentos";
import { parseMensagem } from "@/lib/bot-telegram/parseMensagem";
import { registrarAcesso } from "@/lib/auditoria/log";

function segredoValido(recebido: string | null): boolean {
  const esperado = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function enviarTelegram(chatId: string, texto: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("[telegram-webhook] TELEGRAM_BOT_TOKEN não configurado — não consigo responder.");
    return;
  }
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: texto }),
    });
  } catch (err) {
    console.error("[telegram-webhook] falha ao enviar resposta pro Telegram:", err);
  }
}

function brl(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export async function POST(request: Request) {
  if (!segredoValido(request.headers.get("X-Telegram-Bot-Api-Secret-Token"))) {
    return new NextResponse("forbidden", { status: 403 });
  }

  let update: unknown;
  try {
    update = await request.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  const msg = (update as { message?: { chat?: { id?: number }; text?: string } } | null)?.message;
  const chatIdNum = msg?.chat?.id;
  const texto = msg?.text?.trim();
  if (chatIdNum === undefined || !texto) return NextResponse.json({ ok: true });
  const chatId = String(chatIdNum);

  if (texto === "/start" || texto === "/id") {
    await enviarTelegram(
      chatId,
      `Seu Chat ID é: ${chatId}\n\nPeça pra quem administra o app configurar esse número na sua pessoa (tela Pessoas, com uma entidade/conta padrão). Depois disso dá pra lançar gastos por aqui, tipo:\n"45 mercado" ou "gastei 45 no mercado"`,
    );
    return NextResponse.json({ ok: true });
  }

  try {
    const pessoa = await getPessoaPorTelegramChatId(chatId);
    if (!pessoa) {
      await enviarTelegram(
        chatId,
        `Não encontrei ninguém cadastrado com este chat (${chatId}). Manda /id, copia o número e peça pra configurar na sua pessoa dentro do app.`,
      );
      return NextResponse.json({ ok: true });
    }

    if (!pessoa.entidadePadraoId || !pessoa.contaBancariaPadraoId) {
      await enviarTelegram(
        chatId,
        `Seu chat já está vinculado a ${pessoa.nome}, mas falta configurar a entidade/conta padrão pra lançamento via bot — peça pra configurar na tela Pessoas do app.`,
      );
      return NextResponse.json({ ok: true });
    }

    // confirma que a conta configurada ainda existe e pertence à mesma
    // entidade — mesma checagem de posse do resto do app (R6.1), aqui
    // mais defensiva ainda porque veio de uma config antiga, não de um
    // formulário preenchido agora.
    const conta = await getContaBancaria(pessoa.tenantId, pessoa.contaBancariaPadraoId);
    if (!conta || conta.entidadeId !== pessoa.entidadePadraoId) {
      await enviarTelegram(
        chatId,
        "A entidade/conta padrão configurada pra você não é mais válida — peça pra reconfigurar na tela Pessoas do app.",
      );
      return NextResponse.json({ ok: true });
    }

    const categorias = await listCategorias(pessoa.tenantId);
    const parsed = parseMensagem(texto, categorias);
    if (!parsed) {
      await enviarTelegram(chatId, 'Não entendi o valor. Manda assim: "45 mercado" ou "gastei 45 no mercado".');
      return NextResponse.json({ ok: true });
    }

    const categoria = await getOuCriarCategoriaPorNome(pessoa.tenantId, parsed.categoriaNome);
    const hoje = new Date().toISOString().slice(0, 10);

    const criado = await createLancamentoBotTelegram(pessoa.tenantId, {
      entidadeId: pessoa.entidadePadraoId,
      contaBancariaId: pessoa.contaBancariaPadraoId,
      data: hoje,
      valorAbsoluto: parsed.valor.toFixed(2),
      tipo: parsed.tipo,
      descricao: texto,
      categoriaId: categoria.id,
      pagamento: parsed.pagamento,
    });

    if (!criado) {
      await enviarTelegram(chatId, "Essa mensagem já tinha sido lançada antes (mesmo valor/descrição/dia) — não lancei de novo.");
      return NextResponse.json({ ok: true });
    }

    await registrarAcesso({
      tenantId: pessoa.tenantId,
      usuarioId: null, // bot não tem usuario_id de login — fica null, só o tenant/registro ficam no log
      acao: "create",
      tabela: "lancamentos",
      registroId: criado.id,
    });

    const icone = parsed.tipo === "despesa" ? "💸" : "💰";
    let resposta = `${icone} ${parsed.tipo === "despesa" ? "Despesa" : "Receita"} de ${brl(parsed.valor)} em ${categoria.nome} (${parsed.pagamento}) registrada para ${pessoa.nome}.`;
    if (!parsed.categoriaCerta) {
      resposta += `\n(não identifiquei a categoria com certeza, usei "${categoria.nome}" — corrija no app se precisar)`;
    }
    await enviarTelegram(chatId, resposta);
  } catch (err) {
    console.error("[telegram-webhook] falha ao processar mensagem:", err);
    await enviarTelegram(chatId, "❌ Deu erro ao lançar. Tenta de novo em alguns minutos ou avisa quem administra o app.");
  }

  return NextResponse.json({ ok: true });
}

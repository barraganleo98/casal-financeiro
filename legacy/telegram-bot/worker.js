/*
 * Bot de lançamento por Telegram — Casal Financeiro
 *
 * Recebe mensagens do Telegram, entende valor/categoria/tipo por texto livre
 * e grava direto na mesma planilha (OneDrive) que o app usa, via Microsoft
 * Graph — a mesma técnica de mobile-lancar.html, só que rodando num servidor
 * (Cloudflare Worker) em vez de no navegador de alguém logado.
 *
 * Setup completo em README.md.
 */

const ARQUIVO = 'casal-financeiro.xlsx';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const COLS = ['ID','Data','Tipo','Valor','Categoria','Pessoa','Conta','Pagamento','Cartao','Parcela','RecorrenteID','Descricao'];
const MS_SCOPE = 'Files.ReadWrite offline_access User.Read';

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response('ok');
    const url = new URL(request.url);
    if (url.pathname !== '/webhook') return new Response('not found', { status: 404 });

    // só aceita chamadas que tragam o segredo configurado no setWebhook (ver README)
    if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) {
      return new Response('forbidden', { status: 403 });
    }

    let update;
    try { update = await request.json(); } catch (e) { return new Response('ok'); }
    const msg = update.message;
    if (!msg || !msg.text) return new Response('ok');

    const chatId = msg.chat.id;
    const texto = msg.text.trim();

    try {
      if (texto === '/start' || texto === '/id') {
        await enviarTelegram(env, chatId,
          `Seu Chat ID é: ${chatId}\n\nCole esse número no campo "Telegram Chat ID" da sua pessoa, na tela Pessoas & Renda do app (computador). Depois disso já dá pra lançar gastos por aqui, tipo:\n"45 mercado" ou "gastei 45 no mercado"`);
        return new Response('ok');
      }

      const token = await obterAccessToken(env);
      const itemId = await acharArquivo(env, token);
      const [pessoas, categorias] = await Promise.all([lerPessoas(itemId, token), lerCategorias(itemId, token)]);

      const pessoa = pessoas.find(p => p.telegramChatId && String(p.telegramChatId) === String(chatId));
      if (!pessoa) {
        await enviarTelegram(env, chatId,
          `Não encontrei ninguém cadastrado com este chat (${chatId}). Manda /id, copia o número e cola no campo "Telegram Chat ID" em Pessoas & Renda no app.`);
        return new Response('ok');
      }

      const parsed = parseMensagem(texto, categorias);
      if (!parsed) {
        await enviarTelegram(env, chatId, 'Não entendi o valor. Manda assim: "45 mercado" ou "gastei 45 no mercado".');
        return new Response('ok');
      }

      await lancar(itemId, token, { ...parsed, pessoa: pessoa.nome, descricao: texto });

      const icone = parsed.tipo === 'Despesa' ? '💸' : '💰';
      let resposta = `${icone} ${parsed.tipo} de ${brl(parsed.valor)} em ${parsed.categoria} (${parsed.pagamento}, ${parsed.conta}) registrada para ${pessoa.nome}.`;
      if (!parsed.categoriaCerta) resposta += '\n(não identifiquei a categoria com certeza, usei "' + parsed.categoria + '" — corrija no app se precisar)';
      await enviarTelegram(env, chatId, resposta);
    } catch (e) {
      await enviarTelegram(env, chatId, '❌ Erro ao lançar: ' + e.message);
    }
    return new Response('ok');
  },
};

/* ========== Entender a mensagem ========== */
function parseMensagem(texto, categorias) {
  const lower = texto.toLowerCase();
  const numMatch = texto.match(/(\d+(?:[.,]\d{1,2})?)/);
  if (!numMatch) return null;
  const valor = parseFloat(numMatch[1].replace(',', '.'));
  if (!valor || valor <= 0) return null;

  const RECEITA_KEYWORDS = ['recebi', 'ganhei', 'entrou', 'freela', 'venda', 'vendi', 'salário', 'salario'];
  const tipo = RECEITA_KEYWORDS.some(k => lower.includes(k)) ? 'Receita' : 'Despesa';

  const restante = lower.replace(numMatch[0], '');
  const candidatas = categorias.filter(c => c.tipo === tipo);
  let categoria = null;
  for (const c of candidatas) {
    const chaves = [c.nome, ...(c.apelidos || [])].map(s => s.toLowerCase().trim()).filter(Boolean);
    if (chaves.some(chave => restante.includes(chave))) { categoria = c.nome; break; }
  }
  const categoriaCerta = !!categoria;
  if (!categoria) categoria = 'Outros';

  const PAGAMENTOS = { pix: 'Pix', 'débito': 'Débito', debito: 'Débito', 'crédito': 'Crédito', credito: 'Crédito', dinheiro: 'Dinheiro', boleto: 'Boleto' };
  let pagamento = 'Pix';
  for (const [chave, nome] of Object.entries(PAGAMENTOS)) { if (lower.includes(chave)) { pagamento = nome; break; } }

  const conta = lower.includes('pessoal') ? 'Pessoal' : 'Conjunta';

  return { valor, tipo, categoria, categoriaCerta, pagamento, conta };
}

/* ========== Microsoft Graph (mesma planilha do app) ========== */
async function obterAccessToken(env) {
  const refreshToken = await env.KV.get('ms_refresh_token');
  if (!refreshToken) throw new Error('refresh token não configurado no KV — veja o passo 6 do README.');
  const body = new URLSearchParams({
    client_id: env.MS_CLIENT_ID,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    scope: MS_SCOPE,
  });
  const r = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await r.json();
  if (!r.ok) throw new Error('falha ao renovar token Microsoft: ' + (data.error_description || JSON.stringify(data)));
  // a Microsoft às vezes troca o refresh token — guarda o novo pra próxima vez
  if (data.refresh_token) await env.KV.put('ms_refresh_token', data.refresh_token);
  return data.access_token;
}

function graphFetch(path, token, opt = {}) {
  return fetch(`${GRAPH}${path}`, {
    ...opt,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opt.headers || {}) },
  });
}

async function acharArquivo(env, token) {
  const cached = await env.KV.get('ms_item_id');
  if (cached) {
    const check = await graphFetch(`/me/drive/items/${cached}`, token);
    if (check.ok) return cached;
  }
  const res = await graphFetch(`/me/drive/root/search(q='${ARQUIVO}')?$select=id,name`, token);
  const data = await res.json();
  const hit = (data.value || []).find(f => /\.xlsx$/i.test(f.name));
  if (!hit) throw new Error(`não achei "${ARQUIVO}" na OneDrive.`);
  await env.KV.put('ms_item_id', hit.id);
  return hit.id;
}

async function lerPessoas(itemId, token) {
  const r = await graphFetch(`/me/drive/items/${itemId}/workbook/worksheets('Pessoas')/usedRange(valuesOnly=true)?$select=values`, token);
  if (!r.ok) return [];
  const { values } = await r.json();
  if (!values || values.length < 2) return [];
  const head = values[0].map(String);
  const iNome = head.indexOf('Nome'), iChat = head.indexOf('TelegramChatId');
  return values.slice(1).filter(row => row[iNome]).map(row => ({
    nome: String(row[iNome]),
    telegramChatId: iChat >= 0 ? row[iChat] : '',
  }));
}

async function lerCategorias(itemId, token) {
  const r = await graphFetch(`/me/drive/items/${itemId}/workbook/worksheets('Categorias')/usedRange(valuesOnly=true)?$select=values`, token);
  if (!r.ok) return [];
  const { values } = await r.json();
  if (!values || values.length < 2) return [];
  const head = values[0].map(String);
  const iNome = head.indexOf('Nome'), iTipo = head.indexOf('Tipo'), iApel = head.indexOf('Apelidos');
  return values.slice(1).filter(row => row[iNome]).map(row => ({
    nome: String(row[iNome]),
    tipo: String(row[iTipo] || 'Despesa'),
    apelidos: iApel >= 0 && row[iApel] ? String(row[iApel]).split(',').map(s => s.trim()).filter(Boolean) : [],
  }));
}

async function lancar(itemId, token, reg) {
  const usedR = await graphFetch(`/me/drive/items/${itemId}/workbook/worksheets('Lancamentos')/usedRange?$select=rowCount`, token);
  const used = usedR.ok ? await usedR.json() : null;
  const prox = (used && used.rowCount ? used.rowCount : 1) + 1;
  const ultimaCol = String.fromCharCode(64 + COLS.length); // L (12 colunas) — igual mobile-lancar.html
  const addr = `A${prox}:${ultimaCol}${prox}`;
  const linha = {
    ID: uid(), Data: new Date().toISOString().slice(0, 10), Tipo: reg.tipo, Valor: reg.valor,
    Categoria: reg.categoria, Pessoa: reg.pessoa, Conta: reg.conta, Pagamento: reg.pagamento,
    Cartao: '', Parcela: '', RecorrenteID: '', Descricao: reg.descricao,
  };
  const valores = [COLS.map(c => linha[c])];
  const w = await graphFetch(`/me/drive/items/${itemId}/workbook/worksheets('Lancamentos')/range(address='${addr}')`, token, {
    method: 'PATCH',
    body: JSON.stringify({ values: valores }),
  });
  if (!w.ok) throw new Error('falha ao gravar na planilha: ' + (await w.text()).slice(0, 180));
}

/* ========== Telegram ========== */
async function enviarTelegram(env, chatId, texto) {
  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: texto }),
  });
}

/* ========== Helpers ========== */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function brl(v) { return 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

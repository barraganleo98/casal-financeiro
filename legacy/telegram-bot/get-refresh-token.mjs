// Uso único, roda no SEU computador (não no Cloudflare):
//   node get-refresh-token.mjs <CLIENT_ID>
//
// Faz o "device code flow" da Microsoft: mostra um código, você abre uma
// página, cola o código, loga com a conta da OneDrive — e o script devolve
// um refresh token que o bot usa depois pra escrever na planilha sem
// precisar de ninguém logado o tempo todo.
//
// Pré-requisito: no registro do app no Azure (o mesmo Client ID do
// mobile-lancar.html), em Autenticação, marque "Permitir fluxos de cliente
// público" = Sim. Sem isso a Microsoft recusa esse tipo de login.

const clientId = process.argv[2];
if (!clientId) {
  console.error('Uso: node get-refresh-token.mjs <CLIENT_ID>');
  process.exit(1);
}
const scope = 'Files.ReadWrite offline_access User.Read';

async function main() {
  const devRes = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/devicecode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, scope }),
  });
  const dev = await devRes.json();
  if (!devRes.ok) { console.error(dev); process.exit(1); }
  console.log('\n' + dev.message + '\n');

  const intervalMs = (dev.interval || 5) * 1000;
  const expiraEm = Date.now() + (dev.expires_in || 900) * 1000;

  while (Date.now() < expiraEm) {
    await new Promise(r => setTimeout(r, intervalMs));
    const tokRes = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        client_id: clientId,
        device_code: dev.device_code,
      }),
    });
    const tok = await tokRes.json();
    if (tokRes.ok) {
      console.log('✅ Login feito. Refresh token (guarde com carinho, não compartilhe):\n');
      console.log(tok.refresh_token);
      console.log('\nAgora salve isso no KV do Cloudflare Worker (passo 9 do README.md):');
      console.log(`  wrangler kv key put --binding=KV ms_refresh_token "${tok.refresh_token}"`);
      return;
    }
    if (tok.error === 'authorization_pending') continue;
    if (tok.error === 'authorization_declined') { console.error('Login cancelado.'); process.exit(1); }
    console.error(tok);
    process.exit(1);
  }
  console.error('Tempo esgotado — rode de novo.');
  process.exit(1);
}
main();

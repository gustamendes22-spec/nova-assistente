// Spotify na NOVA.
// - Controle de mídia (play/pause/próxima/volume) pelas teclas de mídia do Windows: funciona sem configurar nada.
// - Spotify conectado (Web API, login PKCE): tocar curtidas, playlists, músicas, artistas e álbuns pelo nome.
//   Dar play pela API exige Spotify Premium; sem Premium a NOVA abre a página certa no app do Spotify.
const crypto = require('crypto');
const { execFile } = require('child_process');
const tools = require('./tools');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const shell = electron && electron.shell;

const PORT = 47811;
const REDIRECT = `http://127.0.0.1:${PORT}/spotify/callback`;
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-modify-private playlist-read-collaborative user-library-read';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function cfg() { const c = tools.getConfig(); return (c.spotify ||= {}); }
function save() { tools.saveConfig(); }
function notify(text) { try { tools.pushEvent('spotify', text); } catch (_) {} }

/* ------------------------------------------------------------------ */
/* Teclas de mídia (funciona com Spotify, YouTube, qualquer player)    */
/* ------------------------------------------------------------------ */
const VK = { tocar_pausar: 0xB3, proxima: 0xB0, anterior: 0xB1, parar: 0xB2, volume_mais: 0xAF, volume_menos: 0xAE, mudo: 0xAD };
function mediaKey(vk, times = 1) {
  if (process.platform !== 'win32') return Promise.reject(new Error('Teclas de mídia só no Windows.'));
  const n = Math.max(1, Math.min(50, times | 0));
  const ps = `$s='[DllImport("user32.dll")] public static extern void keybd_event(byte b, byte s, uint f, System.UIntPtr e);';` +
    `Add-Type -MemberDefinition $s -Name K -Namespace NovaW;` +
    `for($i=0;$i -lt ${n};$i++){[NovaW.K]::keybd_event(${vk},0,1,[System.UIntPtr]::Zero);[NovaW.K]::keybd_event(${vk},0,3,[System.UIntPtr]::Zero);Start-Sleep -Milliseconds 40}`;
  return new Promise((res, rej) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 }, err => err ? rej(err) : res()));
}
async function controlar_midia({ acao, vezes }) {
  const vk = VK[acao]; if (!vk) throw new Error('Ação de mídia inválida.');
  const n = vezes || (/volume/.test(acao) ? 5 : 1);
  await mediaKey(vk, n);
  return { feito: acao, vezes: n };
}

/* ------------------------------------------------------------------ */
/* Login (OAuth PKCE)                                                  */
/* ------------------------------------------------------------------ */
let pending = null; // { state, verifier }
async function spotify_conectar({ client_id } = {}) {
  const c = cfg();
  if (client_id) { c.clientId = String(client_id).trim(); save(); }
  if (!c.clientId) return { precisa_client_id: true, instrucoes: `Crie um app grátis em developer.spotify.com/dashboard, marque "Web API", use o Redirect URI ${REDIRECT} e cole o Client ID em Configurar → Spotify.` };
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  pending = { state: b64url(crypto.randomBytes(16)), verifier, at: Date.now() };
  const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: c.clientId, response_type: 'code', redirect_uri: REDIRECT,
    code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state: pending.state });
  if (shell) await shell.openExternal(url);
  return { abrindo_login: true, aviso: 'Abri a página de login do Spotify no navegador. Depois de autorizar, volte aqui.' };
}
async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', signal:AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Spotify recusou o login: ' + (j.error_description || j.error || r.status));
  const c = cfg();
  if(params.grant_type==='authorization_code'){
    c.session=crypto.randomUUID();delete c.user;delete c.refresh;
  }
  if (j.scope || params.grant_type === 'authorization_code') c.scopes = String(j.scope || '').split(' ');
  c.access = j.access_token; c.exp = Date.now() + (j.expires_in - 60) * 1000;
  if (j.refresh_token) c.refresh = j.refresh_token;
  save();
}
// rota /spotify/callback (chamada pelo server.js)
async function handleCallback(url, res) {
  const page = (msg, ok) => { res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><title>NOVA · Spotify</title><body style="background:#0a1f78;color:#fff;font:18px system-ui;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${ok ? '✅' : '⚠️'} ${msg}</h2><p>Pode fechar esta aba e voltar para a NOVA.</p></div>`); };
  try {
    const code = url.searchParams.get('code'), state = url.searchParams.get('state');
    if (!pending || state !== pending.state || Date.now() - pending.at > 10 * 60 * 1000) return page('Login expirado. Peça para a NOVA conectar o Spotify de novo.', false);
    if (!code) return page('Login cancelado.', false);
    const { verifier } = pending; pending = null;
    await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: cfg().clientId, code_verifier: verifier });
    try { const me = await api('GET', '/me'); cfg().user = { id: me.id, nome: me.display_name, premium: me.product ? me.product === 'premium' : null }; save(); } catch (_) {}
    notify(`Spotify conectado${cfg().user?.nome ? ' como ' + cfg().user.nome : ''}.`);
    page('Spotify conectado!', true);
  } catch (e) { page(e.message, false); }
}
async function accessToken() {
  const c = cfg();
  if (!c.refresh) throw Object.assign(new Error('Spotify não conectado.'), { code: 'NOT_CONNECTED' });
  if (!c.access || Date.now() > c.exp) await tokenRequest({ grant_type: 'refresh_token', refresh_token: c.refresh, client_id: c.clientId });
  return c.access;
}
async function api(method, path, body, retry = true) {
  const t = await accessToken();
  const r = await fetch('https://api.spotify.com/v1' + path, { method, signal: AbortSignal.timeout(20000), headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401 && retry) { cfg().access = null; return api(method, path, body, false); }
  if (r.status === 204 || r.status === 202) return {};
  const txt = await r.text(); let j = {}; try { j = txt ? JSON.parse(txt) : {}; } catch (_) {}
  if (!r.ok) {
    if (r.status === 429) throw Object.assign(Error('Limite do Spotify. Aguarde '+(Number(r.headers.get('retry-after'))||30)+' segundos.'),{code:429,retryAfter:Number(r.headers.get('retry-after'))||30});
    const reason = j.error?.reason || '';
    const msg = j.error?.message || ('HTTP ' + r.status);
    throw Object.assign(new Error(reason === 'PREMIUM_REQUIRED' ? 'Dar play pela NOVA exige Spotify Premium.' : reason === 'NO_ACTIVE_DEVICE' ? 'Nenhum Spotify aberto.' : 'Spotify: ' + msg), { code: reason || r.status });
  }
  return j;
}

/* ------------------------------------------------------------------ */
/* Tocar                                                               */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Spotify em segundo plano: abrir minimizado e esconder depois do play */
/* ------------------------------------------------------------------ */
const WIN_PS = `$ErrorActionPreference='SilentlyContinue'
Add-Type -Name W -Namespace NovaSp -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindowAsync(System.IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h); [DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);'
$p = Get-Process Spotify | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$any = Get-Process Spotify | Select-Object -First 1
if ($env:NOVA_ACAO -eq 'minimizar') { if ($p) { [void][NovaSp.W]::ShowWindowAsync($p.MainWindowHandle, 7); 'MINIMIZADO' } else { 'SEM_JANELA' }; exit }
if (-not $any) { 'fechado' } elseif (-not $p -or -not [NovaSp.W]::IsWindowVisible($p.MainWindowHandle)) { 'escondido' } elseif ([NovaSp.W]::IsIconic($p.MainWindowHandle)) { 'minimizado' } else { 'visivel' }`;
function spWin(acao) {
  if (process.platform !== 'win32') return Promise.resolve('');
  const enc = Buffer.from(WIN_PS, 'utf16le').toString('base64');
  return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc],
    { windowsHide: true, timeout: 15000, env: { ...process.env, NOVA_ACAO: acao } }, (err, out) => res(String(out || '').trim().split(/\r?\n/).pop() || '')));
}
const spEstado = () => spWin('estado');
const spMinimizar = () => spWin('minimizar');
// abre o Spotify já minimizado (versão instalada do site aceita --minimized; a da Microsoft Store abre normal e é minimizada logo em seguida)
async function abrirEmSegundoPlano() {
  const fs = require('fs'), path = require('path');
  const exe = process.env.APPDATA && path.join(process.env.APPDATA, 'Spotify', 'Spotify.exe');
  if (exe && fs.existsSync(exe)) {
    try { const { spawn } = require('child_process'); spawn(exe, ['--minimized'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); return 'exe'; } catch (_) {}
  }
  if (shell) await shell.openExternal('spotify:');
  return 'protocolo';
}

async function ensureDevice() {
  let d = (await api('GET', '/me/player/devices')).devices || [];
  let dev = d.find(x => x.is_active) || d.find(x => x.type === 'Computer') || d[0];
  if (dev) return dev;
  await abrirEmSegundoPlano();
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    if (i === 1 || i === 3 || i === 6) spMinimizar();   // se a janela aparecer, some com ela
    d = (await api('GET', '/me/player/devices')).devices || [];
    dev = d.find(x => x.type === 'Computer') || d[0];
    if (dev) return dev;
  }
  throw new Error('Não achei o Spotify aberto. Abra o app do Spotify e tente de novo.');
}
async function openUri(uri) { if (!shell) throw new Error('Sem acesso ao sistema.'); await shell.openExternal(uri); }

// o microfone troca o som: "no metal", "new metal" = "Nu Metal". Só vale se uma delas for bem mais parecida que as outras
const parecidas = (l, nq) => { const { parecido } = require('./playlist-entender')._t; return l.map(pl => ({ pl, p: parecido(pl.name, nq) })).sort((a, b) => b.p - a.p); };
function maisParecida(l, nq) { if (!nq || nq.length < 5) return null; const [a, b] = parecidas(l, nq); return a && a.p >= .75 && (!b || a.p - b.p >= .08) ? a.pl : null; }
async function findTarget(o_que, busca, dele) {
  const q = String(busca || '').trim();
  if (o_que === 'curtidas') {
    const j = await api('GET', '/me/tracks?limit=50');
    return { nome: 'Músicas Curtidas', uris: (j.items || []).map(i => i.track.uri), abrir: 'spotify:collection:tracks' };
  }
  if (o_que === 'playlist') {
    // primeiro nas playlists do usuário
    let next = '/me/playlists?limit=50', mine = [];
    for (let i = 0; i < 4 && next; i++) { const j = await api('GET', next); mine.push(...(j.items || []).filter(Boolean)); next = j.next ? j.next.replace('https://api.spotify.com/v1', '') : null; }
    const nq = norm(q);
    const hit = mine.find(p => norm(p.name) === nq) || mine.find(p => norm(p.name).includes(nq) || (nq && norm(p.name).length > 1 && nq.includes(norm(p.name)))) || maisParecida(mine, nq);
    if (hit) return { nome: hit.name, context: hit.uri, abrir: hit.uri };
    if (dele && nq) { const p = parecidas(mine, nq).filter(x => x.p >= .4).slice(0, 3).map(x => `“${x.pl.name}”`); throw new Error(`Não achei uma playlist sua com o nome “${q}” no Spotify.` + (p.length ? ` Tem ${p.join(', ')}.` : '')); }   // "minha": não troca pela de um estranho
  }
  if (!q) throw new Error('Diga o nome do que quer ouvir.');
  const type = { musica: 'track', playlist: 'playlist', album: 'album', artista: 'artist' }[o_que] || 'track';
  const j = await api('GET', `/search?type=${type}&limit=5&q=${encodeURIComponent(q)}`);
  const item = (j[type + 's']?.items || []).filter(Boolean)[0];
  if (!item) throw new Error(`Não encontrei "${q}" no Spotify.`);
  const nome = item.name + (item.artists ? ' — ' + item.artists.map(a => a.name).join(', ') : '');
  return type === 'track' ? { nome, uris: [item.uri], abrir: item.uri } : { nome, context: item.uri, abrir: item.uri };
}

/* ------------------------------------------------------------------ */
/* Tocar no aplicativo SEM conectar a conta: abre a página certa e     */
/* aperta o botão de play do próprio app (UI Automation do Windows).   */
/* ------------------------------------------------------------------ */
const UIA_PS = `
$ErrorActionPreference='SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -Name W -Namespace NovaUia -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h,int c);[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);[DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,System.UIntPtr e);'
$A=[System.Windows.Automation.AutomationElement]
$match=$env:NOVA_MATCH
Start-Sleep -Milliseconds ([int]$env:NOVA_WAIT)
$deadline=(Get-Date).AddSeconds(16)
while((Get-Date) -lt $deadline){
  $p = Get-Process Spotify | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if($p){
    [NovaUia.W]::ShowWindow($p.MainWindowHandle,9) | Out-Null
    [NovaUia.W]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
    $root=$A::FromHandle($p.MainWindowHandle)
    $r=$root.Current.BoundingRectangle
    $cond=New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
    $all=@($root.FindAll([System.Windows.Automation.TreeScope]::Descendants,$cond))
    $main = { param($b) $br=$b.Current.BoundingRectangle; ($br.X -gt ($r.X + $r.Width*0.18)) -and ($br.Y -lt ($r.Y + $r.Height*0.80)) -and -not $b.Current.IsOffscreen }
    if($match){
      $playing=@($all | Where-Object { $_.Current.Name -match '^(Pausar|Pause)\b' -and $_.Current.Name -match $match })
      if($playing.Count -gt 0){ 'JA_TOCANDO'; exit }
    }
    $c=@()
    if($match){ $c=@($all | Where-Object { $_.Current.Name -match '^(Tocar|Play)\b' -and $_.Current.Name -match $match -and -not $_.Current.IsOffscreen }) }
    if($c.Count -eq 0){ $c=@($all | Where-Object { $_.Current.Name -match '^(Tocar|Play)\b' -and (& $main $_) }) }
    $c=@($c | Sort-Object { $_.Current.BoundingRectangle.Y }, { $_.Current.BoundingRectangle.X })
    if($c.Count -gt 0){
      $b=$c[0]
      $ok=$false
      try { $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); $ok=$true } catch {}
      if(-not $ok){ $br=$b.Current.BoundingRectangle; [NovaUia.W]::SetCursorPos([int]($br.X+$br.Width/2),[int]($br.Y+$br.Height/2)); [NovaUia.W]::mouse_event(2,0,0,0,[System.UIntPtr]::Zero); [NovaUia.W]::mouse_event(4,0,0,0,[System.UIntPtr]::Zero) }
      'CLICOU:' + $b.Current.Name; exit
    }
  }
  Start-Sleep -Milliseconds 700
}
$p = Get-Process Spotify | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if(-not $p){ 'NAO_ACHOU:sem_janela'; exit }
'NAO_ACHOU:botoes=' + @($A::FromHandle($p.MainWindowHandle).FindAll([System.Windows.Automation.TreeScope]::Descendants,(New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)))).Count
`;
const escRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function clickPlay(nameHint, waitMs = 1800) {
  if (process.platform !== 'win32') return Promise.resolve({ ok: false });
  // procura o botão "Tocar <nome>" (ou "Play <nome>") do que foi aberto
  const words = String(nameHint || '').split(/\s+—\s+/)[0].trim();
  const ACC = { a: '[aáàâã]', e: '[eéê]', i: '[ií]', o: '[oóôõ]', u: '[uúü]', c: '[cç]' };
  const firstWords = words.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean).slice(0, 3).join(' ').slice(0, 40);
  const match = firstWords ? escRe(firstWords).replace(/[aeiouc]/gi, ch => ACC[ch.toLowerCase()] || ch).replace(/ /g, '\\s+') : '';
  const enc = Buffer.from(UIA_PS, 'utf16le').toString('base64');
  return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', enc],
    { windowsHide: true, timeout: 30000, env: { ...process.env, NOVA_MATCH: match, NOVA_WAIT: String(waitMs) } },
    (err, out) => { const o = String(out || '').trim().split(/\r?\n/).pop() || ''; res({ ok: /^(CLICOU|JA_TOCANDO)/.test(o), saida: o }); }));
}
// acha o link de uma música/álbum/playlist do Spotify por uma busca na web (sem precisar da conta)
async function webFind(kind, q) {
  try {
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(`site:open.spotify.com/${kind} ${q}`), { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36' } });
    clearTimeout(to);
    const html = await r.text();
    const m = decodeURIComponent(html).match(new RegExp(`open\\.spotify\\.com/(?:intl-[a-z-]+/)?${kind}/([A-Za-z0-9]{22})`));
    return m ? `spotify:${kind}:${m[1]}` : null;
  } catch (_) { return null; }
}
async function playInApp(o_que, busca) {
  const q = String(busca || '').trim();
  let uri, hint = q;
  if (o_que === 'curtidas') { uri = 'spotify:collection:tracks'; hint = 'Músicas Curtidas|Liked Songs'; }
  else {
    const kind = { musica: 'track', album: 'album', playlist: 'playlist', artista: 'artist' }[o_que] || 'track';
    uri = (q && await webFind(kind, q)) || 'spotify:search:' + encodeURIComponent(q);
  }
  await openUri(uri);
  const r = await clickPlay(o_que === 'curtidas' ? '' : hint, uri.startsWith('spotify:search') ? 2600 : 1800).catch(() => ({ ok: false }));
  if (o_que === 'curtidas' && !r.ok) { const r2 = await clickPlay('', 300); if (r2.ok) return { tocando: 'Músicas Curtidas', via: 'aplicativo' }; }
  if (r.ok) return { tocando: o_que === 'curtidas' ? 'Músicas Curtidas' : q, via: 'aplicativo', detalhe: r.saida };
  return { abriu_no_app: o_que === 'curtidas' ? 'Músicas Curtidas' : q, precisa_clique: true, aviso: 'Abri no app do Spotify, mas ainda não dei play.', detalhe: r.saida };
}

// dá play sem deixar o Spotify na frente: se ele estava fechado ou minimizado, volta a ficar minimizado depois
async function spotify_tocar(args) {
  const antes = await spEstado().catch(() => '');
  const r = await tocar(args || {});
  if (r && (r.tocando || r.abriu_no_app) && antes !== 'visivel' && args?.mostrar !== true) {
    await sleep(r.tocando ? 700 : 0);
    if (r.tocando) { const m = await spMinimizar(); if (m === 'MINIMIZADO') r.em_segundo_plano = true; }
  }
  return r;
}
// "minha playlist de rock" pedida como se fosse música: é a playlist, e o nome é só "rock"
function pedidoDePlaylist(o_que, busca) {
  const b = String(busca || '').trim(), i = b.search(/\bplaylists?\b/i);
  if (i < 0 || o_que === 'curtidas') return { o_que, busca: b };
  const antes = b.slice(0, i), nome = b.slice(i).replace(/^playlists?\s*/i, '').replace(/^(?:(?:de|do|da|dos|das|com|chamada|que (?:se )?chama)\s+)+/i, '').replace(/\s+(?:no|do|pelo) spotify$/i, '').replace(/\s+(?:para|pra) tocar$/i, '').trim();
  return { o_que: 'playlist', busca: nome || antes.replace(/\b(?:toca|toque|tocar|coloca|bota|abre|o|a|e|minha|uma|spotify)\b/gi, ' ').replace(/\s+/g, ' ').trim(), dele: /\bminhas?\b/i.test(antes) };
}
async function tocar({ o_que = 'musica', busca = '', posicao = 1, aleatorio }) {
  // "playlist curtidas", "músicas curtidas", "liked songs" = Músicas Curtidas (não é uma playlist pública chamada "curtidas")
  const nb = norm(busca);
  if (o_que !== 'curtidas' && /^(a |as |minhas? |da |de |das )*(playlist (de |das )?)?(musicas? )?(curtid|liked|favorit|que eu curti|que curti|gostei)/.test(nb) && nb.split(' ').length <= 5) { o_que = 'curtidas'; busca = ''; }
  let dele = false; ({ o_que, busca, dele } = pedidoDePlaylist(o_que, busca));
  const c = cfg();
  if (!c.refresh) return playInApp(o_que, busca);
  const t = await findTarget(o_que, busca, dele);
  try {
    let dev = await ensureDevice();
    if (aleatorio !== undefined) await api('PUT', `/me/player/shuffle?state=${!!aleatorio}&device_id=${dev.id}`).catch(() => {});
    const pos = Math.max(0, (posicao | 0) - 1);
    const body = t.context ? { context_uri: t.context, offset: { position: pos } } : { uris: t.uris, offset: { position: Math.min(pos, Math.max(0, t.uris.length - 1)) } };
    const play = async () => { try { await api('PUT', `/me/player/play?device_id=${dev.id}`, body); }
      catch (e) { if (t.context && pos && e.code !== 404) { delete body.offset; await api('PUT', `/me/player/play?device_id=${dev.id}`, body); } else throw e; } };
    // o Spotify que acabou de abrir já aparece na lista, mas ainda responde "Not found": espera e tenta de novo
    for (let i = 0; ; i++) { try { await play(); break; } catch (e) { if (e.code !== 404 || i >= 3) throw e; await sleep(1500); dev = await ensureDevice(); } }
    return { tocando: t.nome, dispositivo: dev.name, posicao: pos + 1 };
  } catch (e) {
    if (e.code === 'PREMIUM_REQUIRED' || e.code === 'NO_ACTIVE_DEVICE' || e.code === 404) { await openUri(t.abrir); const r = await clickPlay(t.nome); return r.ok ? { tocando: t.nome, via: 'aplicativo' } : { abriu_no_app: t.nome, precisa_clique: true, aviso: 'Abri no app do Spotify, mas ainda não dei play.', detalhe: r.saida }; }
    throw e;
  }
}

async function spotify_controle({ acao, valor }) {
  const c = cfg();
  const keyMap = { pausar: 'tocar_pausar', continuar: 'tocar_pausar', proxima: 'proxima', anterior: 'anterior' };
  if (!c.refresh) {
    // sem conta conectada: se o Spotify estiver fechado, abre minimizado e dá play pela tecla de mídia
    if (acao === 'continuar' && (await spEstado().catch(() => '')) === 'fechado') {
      await abrirEmSegundoPlano();
      for (let i = 0; i < 6; i++) { await sleep(1000); if (i === 1 || i === 3) spMinimizar(); }
      await controlar_midia({ acao: 'tocar_pausar' }); await sleep(500); spMinimizar();
      return { feito: acao, em_segundo_plano: true };
    }
    if (keyMap[acao]) return controlar_midia({ acao: keyMap[acao] });
    throw new Error('Para isso, conecte o Spotify em Configurar → Spotify.');
  }
  try {
    if (acao === 'pausar') await api('PUT', '/me/player/pause');
    else if (acao === 'continuar') await api('PUT', '/me/player/play');
    else if (acao === 'proxima') await api('POST', '/me/player/next');
    else if (acao === 'anterior') await api('POST', '/me/player/previous');
    else if (acao === 'volume') await api('PUT', `/me/player/volume?volume_percent=${Math.max(0, Math.min(100, +valor || 50))}`);
    else if (acao === 'aleatorio_ligar' || acao === 'aleatorio_desligar') await api('PUT', `/me/player/shuffle?state=${acao === 'aleatorio_ligar'}`);
    else if (acao === 'repetir') await api('PUT', `/me/player/repeat?state=${['track', 'context', 'off'].includes(valor) ? valor : 'context'}`);
    else throw new Error('Ação inválida.');
    return { feito: acao, valor };
  } catch (e) {
    // "continuar" com o Spotify fechado: abre minimizado e retoma a última música nele, sem mostrar a janela
    if (e.code === 'NO_ACTIVE_DEVICE' && acao === 'continuar') {
      const antes = await spEstado().catch(() => '');
      const dev = await ensureDevice();
      await api('PUT', '/me/player', { device_ids: [dev.id], play: true });
      if (antes !== 'visivel') { await sleep(700); spMinimizar(); }
      return { feito: acao, dispositivo: dev.name, em_segundo_plano: antes !== 'visivel' };
    }
    if ((e.code === 'PREMIUM_REQUIRED' || e.code === 'NO_ACTIVE_DEVICE') && keyMap[acao]) return controlar_midia({ acao: keyMap[acao] });
    throw e;
  }
}

async function spotify_tocando() {
  if (!cfg().refresh) return { conectado: false };
  const j = await api('GET', '/me/player/currently-playing');
  if (!j || !j.item) return { tocando: null };
  return { tocando: j.item.name, artistas: (j.item.artists || []).map(a => a.name).join(', '), album: j.item.album?.name, pausado: !j.is_playing };
}
async function spotify_minhas_playlists() {
  const j = await api('GET', '/me/playlists?limit=50');
  return { playlists: (j.items || []).filter(Boolean).map(p => p.name), total: j.total };
}
async function spotify_status() {
  const c = cfg();
  return { pode_criar: !!c.refresh && !!c.scopes?.includes('playlist-modify-private'), client_id: !!c.clientId, conectado: !!c.refresh, usuario: c.user?.nome || null, premium: c.user ? c.user.premium : null, redirect_uri: REDIRECT };
}
async function spotify_desconectar() { const c = cfg(); delete c.session; delete c.scopes; delete c.refresh; delete c.access; delete c.exp; delete c.user; save(); return { desconectado: true }; }

/* ------------------------------------------------------------------ */
/* Abrir o app do Spotify instalado (já logado), nunca o site          */
/* ------------------------------------------------------------------ */
function webToUri(u) {
  try {
    const x = new URL(u);
    if (!/(^|\.)spotify\.com$/.test(x.hostname)) return null;
    const parts = x.pathname.split('/').filter(p => p && !/^intl-/.test(p));
    if (parts[0] === 'search' && parts[1]) return 'spotify:search:' + encodeURIComponent(decodeURIComponent(parts[1]));
    if (parts[0] === 'collection' && parts[1] === 'tracks') return 'spotify:collection:tracks';
    if (['track', 'album', 'playlist', 'artist', 'show', 'episode'].includes(parts[0]) && parts[1]) return `spotify:${parts[0]}:${parts[1]}`;
    return 'spotify:';
  } catch (_) { return null; }
}
async function spotify_abrir({ pagina = 'inicio', busca = '', url } = {}) {
  let uri = url ? webToUri(url) : pagina === 'curtidas' ? 'spotify:collection:tracks' : pagina === 'busca' && busca ? 'spotify:search:' + encodeURIComponent(busca) : null;
  if (!uri || uri === 'spotify:') {
    // abre o aplicativo instalado pelo menu Iniciar; se não achar, pelo protocolo spotify:
    try { await tools.TOOLS.abrir_programa({ nome: 'Spotify' }); return { aberto: 'Spotify (aplicativo)' }; } catch (_) {}
    uri = 'spotify:';
  }
  await openUri(uri);
  return { aberto: 'Spotify (aplicativo)', pagina: uri };
}
// qualquer link do Spotify pedido como site vai para o aplicativo
const origAbrirSite = tools.TOOLS.abrir_site;
tools.TOOLS.abrir_site = async a => (a && a.url && webToUri(String(a.url).match(/^https?:/) ? a.url : 'https://' + a.url)) ? spotify_abrir({ url: /^https?:/.test(a.url) ? a.url : 'https://' + a.url }) : origAbrirSite(a);

const TOOLS = { spotify_abrir, controlar_midia, spotify_conectar, spotify_tocar, spotify_controle, spotify_tocando, spotify_minhas_playlists, spotify_status, spotify_desconectar };
module.exports = { _t: { maisParecida, parecidas }, TOOLS, handleCallback, REDIRECT, api, session:()=>cfg().session };

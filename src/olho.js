// NOVA — OLHO DE DEUS: câmeras PÚBLICAS de órgãos de trânsito no globo + situação das rodovias de SP.
// • Câmeras: base Live Environment Streams v4.0.0 (CC BY 4.0, William Ricchiuti), só transmissões que órgãos públicos
//   publicam (DOTs dos EUA, Noruega, Taiwan, Tailândia, Indonésia, Alemanha), com a licença revisada fonte por fonte.
//   Cada câmera guarda o crédito do órgão. Nada de câmera privada/sem senha, reconhecimento de rosto ou rastrear pessoas.
// • Trânsito: CCI da ARTESP (governo de SP), página pública com a situação de cada trecho das rodovias concedidas
//   (normal/interditado, local, causa). As concessionárias da região não publicam câmeras ao vivo.
// • Repasse de vídeo (/olho/proxy): só para os servidores que estão na base (evita usar a NOVA como ponte para outros sites).
const fs = require('fs');
const path = require('path');

let BASE = null;
function base() {
  if (BASE) return BASE;
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'dados', 'olho-cameras.json'), 'utf8'));
  const hosts = new Set();
  for (const c of j.cams) { try { hosts.add(new URL(c[4]).hostname.toLowerCase()); } catch (_) {} }
  BASE = { ...j, hosts, dominios: new Set([...hosts].map(dominio)) };
  return BASE;
}
// domínio "registrável" aproximado: segmentos de CDN do mesmo órgão (ex.: cdn.x.gov e video.x.gov)
function dominio(h) {
  const p = String(h || '').toLowerCase().split('.').filter(Boolean);
  if (p.length <= 2) return p.join('.');
  const dois = p.slice(-2).join('.');
  return /^(co|go|or|ac|gov|com|net|org|edu|mil)\.[a-z]{2}$/.test(dois) ? p.slice(-3).join('.') : dois;
}
const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const PAISES = { US: 'Estados Unidos', ID: 'Indonésia', TH: 'Tailândia', NO: 'Noruega', TW: 'Taiwan', DE: 'Alemanha' };
const PAIS_DE = { 'estados unidos': 'US', eua: 'US', usa: 'US', america: 'US', indonesia: 'ID', tailandia: 'TH', noruega: 'NO', taiwan: 'TW', alemanha: 'DE' };
function distKm(a, b, c, d) { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); }
function camera(i) {
  const b = base(), c = b.cams[i]; if (!c) return null;
  const f = b.fontes[c[5]];
  return { id: i, nome: c[2], lon: c[0], lat: c[1], tipo: c[3], url: c[4], pais: c[6], pais_nome: PAISES[c[6]] || c[6], posicao_exata: !!c[7], ambiente: c[8], credito: f.credito };
}

async function olho_base() {
  const b = base();
  return { versao: b.versao, licenca: b.licenca, campos: b.campos, fontes: b.fontes, cams: b.cams, paises: PAISES };
}
async function cameras_buscar({ texto = '', pais, lat, lon, limite = 20 } = {}) {
  const b = base();
  let cc = pais ? (String(pais).length === 2 ? String(pais).toUpperCase() : PAIS_DE[N(pais)]) : null;
  const palavras = N(texto).split(/\s+/).filter(w => w.length > 1 && !PAIS_DE[w]);
  if (!cc) for (const w of N(texto).split(/\s+/)) if (PAIS_DE[w]) cc = PAIS_DE[w];
  const temPerto = Number.isFinite(+lat) && Number.isFinite(+lon) && lat !== null && lon !== null && lat !== '' && lon !== '';
  let r = [];
  b.cams.forEach((c, i) => {
    if (cc && c[6] !== cc) return;
    if (palavras.length) { const n = N(c[2]); if (!palavras.every(w => n.includes(w))) return; }
    r.push(i);
  });
  let lista = r.map(camera);
  if (temPerto) lista = lista.map(c => ({ ...c, distancia_km: Math.round(distKm(+lat, +lon, c.lat, c.lon)) })).sort((a, b2) => a.distancia_km - b2.distancia_km);
  const total = lista.length;
  lista = lista.slice(0, Math.max(1, Math.min(100, +limite || 20)));
  return { total, cameras: lista, paises_disponiveis: Object.values(PAISES), aviso: total ? undefined : 'Não achei câmera pública com isso. A base tem câmeras de trânsito de órgãos públicos dos EUA, Indonésia, Tailândia, Noruega, Taiwan e Alemanha; no Brasil as concessionárias não publicam câmeras ao vivo.' };
}
async function camera_ver({ id } = {}) { const c = camera(+id); if (!c) throw new Error('Câmera não encontrada.'); return c; }

/* ---------------- trânsito: CCI da ARTESP ---------------- */
const CCI = 'https://cci.artesp.sp.gov.br/';
let cache = null;   // { quando, trechos }
let buscarHtml = async () => {
  const r = await fetch(CCI, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 NOVA (assistente pessoal)' } });
  if (!r.ok) throw new Error('a ARTESP respondeu ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  const ct = r.headers.get('content-type') || '';
  let cs = (ct.match(/charset=([\w-]+)/i) || [])[1] || (buf.toString('latin1', 0, 3000).match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(/8859-1|latin|1252/i.test(cs) ? 'windows-1252' : cs).decode(buf); } catch (_) { return buf.toString('utf8'); }
};
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', atilde: 'ã', otilde: 'õ', acirc: 'â', ecirc: 'ê', ocirc: 'ô', ccedil: 'ç', agrave: 'à', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Atilde: 'Ã', Otilde: 'Õ', Ccedil: 'Ç', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô' };
function htmlParaLinhas(html) {
  let t = String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|tr|td|th|h\d|span|section|article|table)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/&(\w+);/g, (m, e) => ENT[e] ?? m);
  const ls = t.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // rótulo sozinho numa linha ("km inicial:") + valor na seguinte
  const out = [];
  for (let i = 0; i < ls.length; i++) { if (/:$/.test(ls[i]) && ls[i + 1] && !/:/.test(ls[i + 1].slice(0, 12))) { out.push(ls[i] + ' ' + ls[i + 1]); i++; } else out.push(ls[i]); }
  return out;
}
const num = s => s == null ? null : +String(s).replace(/\./g, '').replace(',', '.');
const CAB = /^(L\d+)\s*-\s*(.+?)\s*\|\s*(.+)$/;
function lerCci(html) {
  const ls = htmlParaLinhas(html), trechos = [];
  let t = null;
  for (const l of ls) {
    const m = l.match(CAB);
    if (m) {
      if (t) trechos.push(t);
      const nomeSent = m[3].match(/^(.*)\(([^()]+)\)\s*$/);
      t = { lote: m[1], concessionaria: m[2].trim(), trecho: (nomeSent ? nomeSent[1] : m[3]).trim(), sentido: nomeSent ? nomeSent[2].trim().toLowerCase() : '', km_inicial: null, km_final: null, destino: '', rodovia: '', trafego: '', operacoes: [], interdicao: null };
      continue;
    }
    if (!t) continue;
    let x;
    if (!t.trafego && (x = l.match(/km inicial:\s*([\d.,]+)\s*km final:\s*([\d.,]+)/i))) { t.km_inicial = num(x[1]); t.km_final = num(x[2]); continue; }
    if (!t.trafego && (x = l.match(/^km inicial:\s*([\d.,]+)$/i))) { t.km_inicial = num(x[1]); continue; }
    if (!t.trafego && (x = l.match(/^km final:\s*([\d.,]+)$/i))) { t.km_final = num(x[1]); continue; }
    if ((x = l.match(/^Destino\(s\):\s*(.*)$/i))) { t.destino = x[1].trim(); continue; }
    if ((x = l.match(/^tr[aá]fego:\s*(.+)$/i))) { t.trafego = x[1].trim().toLowerCase(); if (!/normal/.test(t.trafego)) t.interdicao = {}; continue; }
    if (/^Opera/i.test(l)) { t.operacoes.push(l); continue; }
    if (!t.rodovia && /^(SP[AI]?|BR)\s*[\d/ ]+$/i.test(l)) { t.rodovia = l.replace(/\s+/g, ' ').toUpperCase(); continue; }
    if (t.interdicao) {
      if ((x = l.match(/^local:\s*(.*)$/i))) t.interdicao.local = x[1];
      else if ((x = l.match(/km inicial:\s*([\d.,]+)/i))) { t.interdicao.km_inicial = num(x[1]); const y = l.match(/km final:\s*([\d.,]+)/i); if (y) t.interdicao.km_final = num(y[1]); }
      else if ((x = l.match(/^km final:\s*([\d.,]+)/i))) t.interdicao.km_final = num(x[1]);
      else if ((x = l.match(/^causa:\s*(.*)$/i))) t.interdicao.causa = x[1];
      else if ((x = l.match(/^tempo:\s*(.*)$/i))) t.interdicao.tempo = x[1];
      else if ((x = l.match(/^(OC\d+)\s+(\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2})/))) { t.interdicao.registro = x[1]; t.interdicao.quando = x[2]; }
    }
  }
  if (t) trechos.push(t);
  return trechos.filter(x => x.trecho && x.trafego);
}
const APELIDOS = [
  [/castell?o|sp ?-?280\b/, 'castello'], [/raposo|sp ?-?270\b/, 'raposo'], [/castelinho|jose ermirio|sp ?-?075\b|sp ?-?75\b/, 'jose ermirio'],
  [/bandeirantes|sp ?-?348\b/, 'bandeirantes'], [/anhanguera|sp ?-?330\b/, 'anhanguera'], [/imigrantes|sp ?-?160\b/, 'imigrantes'], [/anchieta|sp ?-?150\b/, 'anchieta'],
  [/rodoanel|sp ?-?021\b/, 'rodoanel'], [/ayrton senna|sp ?-?070\b/, 'ayrton senna'], [/carvalho pinto/, 'carvalho pinto'], [/tamoios|sp ?-?099\b/, 'tamoios'],
  [/dom pedro|sp ?-?065\b/, 'dom pedro'], [/washington luis|sp ?-?310\b/, 'washington'], [/regis|fernao dias|dutra/, '__federal'],
];
let PADRAO = ['castello', 'raposo'];
function chaves(rodovia) {
  const n = N(rodovia).replace(/[-–]/g, ' ');
  if (!n) return PADRAO;
  const ks = APELIDOS.filter(([re]) => re.test(n)).map(([, k]) => k);
  return ks.length ? ks : [n];
}
async function transito_rodovias({ rodovia = '', forcar = false } = {}) {
  const ks = chaves(rodovia);
  if (ks.includes('__federal')) return { federal: true, resposta: 'Essa é federal (concessão da ANTT), e a ARTESP só mostra as estaduais. Veja no site da concessionária dela.', fonte: CCI };
  if (forcar || !cache || Date.now() - cache.quando > 2 * 60000) {
    let html;
    try { html = await buscarHtml(); } catch (e) { const m = e.name === 'TimeoutError' ? 'demorou demais' : String(e.message || e).slice(0, 160); if (cache) return { ...montar(cache.trechos, ks, rodovia), aviso: `não consegui atualizar agora (${m}); mostrando a leitura de ${new Date(cache.quando).toLocaleTimeString('pt-BR')}.` }; throw new Error('Não consegui ler o site da ARTESP (' + m + '). Abra ' + CCI); }
    const trechos = lerCci(html);
    if (!trechos.length) throw new Error('O site da ARTESP mudou e não consegui ler a situação. Abra ' + CCI);
    cache = { quando: Date.now(), trechos };
  }
  return montar(cache.trechos, ks, rodovia);
}
function montar(todos, ks, rodovia) {
  const sel = todos.filter(t => ks.some(k => N(t.trecho).includes(k) || N(t.rodovia).replace(/\s/g, '').includes(k.replace(/\s/g, ''))));
  const lido = cache ? new Date(cache.quando).toISOString() : null;
  if (!sel.length) return { rodovias: [], trechos: [], resposta: `A ARTESP não lista "${rodovia}". Ela cobre as rodovias estaduais concedidas de SP (Castello, Raposo, Bandeirantes, Anhanguera, Imigrantes, Anchieta…).`, fonte: CCI, lido_em: lido };
  const grupos = {};
  for (const t of sel) (grupos[t.trecho] ||= []).push(t);
  const partes = [];
  for (const [nome, ts] of Object.entries(grupos)) {
    const ruins = ts.filter(t => !/normal/.test(t.trafego));
    if (!ruins.length) { partes.push(`${nome}: normal nos dois sentidos`); continue; }
    for (const t of ruins) {
      const i = t.interdicao || {};
      partes.push(`${nome} sentido ${t.destino || t.sentido}: ${t.trafego}${i.km_inicial != null ? ' no km ' + String(i.km_inicial).replace('.', ',') : ''}${i.local ? ' (' + i.local + ')' : ''}${i.causa ? ', ' + i.causa : ''}${i.quando ? ', registrado ' + i.quando.split(' ')[1] : ''}`);
    }
  }
  const ops = [...new Set(sel.flatMap(t => t.operacoes))];
  return {
    resposta: partes.join('. ') + '.' + (ops.length ? ' Operação: ' + ops.join('; ') + '.' : ''),
    trechos: sel, interdicoes: sel.filter(t => !/normal/.test(t.trafego)).length, fonte: CCI, lido_em: lido,
    observacao: 'A ARTESP informa interdições e operações, não o nível de lentidão.',
  };
}

/* ---------------- repasse do vídeo (quando a transmissão não libera o navegador direto) ---------------- */
async function proxy(req, res, url, token) {
  const fim = (c, m) => { if (!res.headersSent) res.writeHead(c, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(m || ''); };
  if (url.searchParams.get('t') !== token) return fim(403, 'sem autorização');
  let alvo; try { alvo = new URL(url.searchParams.get('u') || ''); } catch (_) { return fim(400, 'endereço inválido'); }
  const b = base();
  const ok = h => b.hosts.has(h.toLowerCase()) || b.dominios.has(dominio(h));
  if (!/^https?:$/.test(alvo.protocol) || alvo.username || alvo.password || !ok(alvo.hostname)) return fim(403, 'fonte fora da base de câmeras públicas');
  const ac = new AbortController(); req.on('close', () => ac.abort());
  let r;
  try { r = await fetch(alvo, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0 NOVA' }, redirect: 'follow' }); }
  catch (e) { return fim(502, 'a câmera não respondeu'); }
  try { if (!ok(new URL(r.url).hostname)) { ac.abort(); return fim(403, 'redirecionou para fora da base'); } } catch (_) {}
  const tipo = r.headers.get('content-type') || 'application/octet-stream';
  // lista HLS: endereços relativos viram absolutos (da câmera), senão o player os resolveria a partir do /olho/proxy
  if (/mpegurl/i.test(tipo) || /\.m3u8$/i.test(new URL(r.url).pathname)) {
    let txt = await r.text().catch(() => '');
    const abs = u => { try { return new URL(u, r.url).href; } catch (_) { return u; } };
    txt = txt.split(/\r?\n/).map(l => l.startsWith('#') ? l.replace(/URI="([^"]+)"/g, (_, u) => `URI="${abs(u)}"`) : (l.trim() ? abs(l.trim()) : l)).join('\n');
    res.writeHead(r.status, { 'Content-Type': tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.end(txt);
  }
  res.writeHead(r.status, { 'Content-Type': tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  if (!r.body) return res.end();
  try { const { Readable } = require('stream'); Readable.fromWeb(r.body).on('error', () => res.end()).pipe(res); } catch (_) { res.end(); }
}

module.exports = { TOOLS: { olho_base, cameras_buscar, camera_ver, transito_rodovias }, proxy,
  _t: { lerCci, htmlParaLinhas, chaves, dominio, setHtml: f => { buscarHtml = f; cache = null; }, limpar: () => { cache = null; }, base } };

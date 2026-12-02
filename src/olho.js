// NOVA — OLHO DE DEUS: câmeras PÚBLICAS de órgãos de trânsito no globo + situação das rodovias de SP.
// • Câmeras: base Live Environment Streams v4.0.0 (CC BY 4.0, William Ricchiuti), só transmissões que órgãos públicos
//   publicam (DOTs dos EUA, Noruega, Taiwan, Tailândia, Indonésia, Alemanha), com a licença revisada fonte por fonte.
//   Cada câmera guarda o crédito do órgão. Nada de câmera privada/sem senha, reconhecimento de rosto ou rastrear pessoas.
// • Trânsito: API oficial do CCM da ARTESP (governo de SP), com a chave pessoal e gratuita dele (no cofre): ocorrências
//   ativas com interdições e congestionamentos. As concessionárias da região não publicam câmeras ao vivo.
// • Repasse de vídeo (/olho/proxy): só para os servidores que estão na base (evita usar a NOVA como ponte para outros sites).
const fs = require('fs');
const path = require('path');

let BASE = null;
function base() {
  if (BASE) return BASE;
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'dados', 'olho-cameras.json'), 'utf8'));
  const hosts = new Set();
  for (const c of j.cams) { try { hosts.add(new URL(c[4]).hostname.toLowerCase()); } catch (_) {} }
  // domínios de hospedagem genérica (servem a qualquer cliente) só valem pelo endereço exato
  const GENERICOS = /^(streamlock\.net|wowza\.com|amazonaws\.com|cloudfront\.net|akamaized\.net|azureedge\.net|googleapis\.com)$/;
  BASE = { ...j, hosts, dominios: new Set([...hosts].map(dominio).filter(d => !GENERICOS.test(d))) };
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

/* ---------------- trânsito: API oficial do CCM da ARTESP ---------------- */
// O site público tem verificação anti-robô; o caminho para programas é a API (chave pessoal e gratuita, CC BY-NC 4.0,
// 12 consultas/hora). Uma consulta traz todas as ocorrências ATIVAS do estado (com interdições e congestionamentos) e fica
// guardada 5 min, então qualquer rodovia é respondida sem gastar outra consulta.
const API = 'https://ccm.artesp.sp.gov.br/rodovias/api/ocorrencias/';
const PORTAL = 'https://ccm.artesp.sp.gov.br/rodovias/trafego';
const CADASTRO = 'https://ccm.artesp.sp.gov.br/contas/cadastro-solicitacao/';
const DOCS = 'https://ccm.artesp.sp.gov.br/rodovias/api/docs/';
const FONTE = 'Fonte: ARTESP — Centro de Controle Multimodal (ccm.artesp.sp.gov.br), CC BY-NC 4.0';
let cache = null;            // { quando, ocorrencias }
const consultas = [];        // horários das consultas da última hora (limite 12/h; a NOVA usa no máximo 10)
let chaveArtesp = () => { try { return require('./cofre').chave('artesp'); } catch (_) { return ''; } };
let pedirApi = async (k, offset = 0) => {
  const u = `${API}?filtro_finalizada=1&include=interdicoes,congestionamentos&limit=100&offset=${offset}`;
  const r = await fetch(u, { signal: AbortSignal.timeout(20000), headers: { Authorization: 'Api-Key ' + k, Accept: 'application/json' } });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch (_) {}
  return { status: r.status, j, html: !j && /<html/i.test(txt), retry: r.headers.get('retry-after') };
};
const RODOVIAS = [
  [/castell?o|sp ?-?280\b/, 'sp-280', 'Castello Branco'], [/raposo|sp ?-?270\b/, 'sp-270', 'Raposo Tavares'], [/castelinho|jose ermirio|sp ?-?0?75\b/, 'sp-075', 'Castelinho (SP-075)'],
  [/bandeirantes|sp ?-?348\b/, 'sp-348', 'Bandeirantes'], [/anhanguera|sp ?-?330\b/, 'sp-330', 'Anhanguera'], [/imigrantes|sp ?-?160\b/, 'sp-160', 'Imigrantes'], [/anchieta|sp ?-?150\b/, 'sp-150', 'Anchieta'],
  [/rodoanel|sp ?-?021\b/, 'sp-021', 'Rodoanel'], [/ayrton senna|carvalho pinto|sp ?-?070\b/, 'sp-070', 'Ayrton Senna / Carvalho Pinto'], [/tamoios|sp ?-?099\b/, 'sp-099', 'Tamoios'],
  [/dom pedro|sp ?-?065\b/, 'sp-065', 'Dom Pedro I'], [/washington luis|sp ?-?310\b/, 'sp-310', 'Washington Luís'], [/regis|fernao dias|dutra/, '__federal', ''],
];
let PADRAO = ['sp-280', 'sp-270'];
function alvos(rodovia) {
  const n = N(rodovia).replace(/[-–]/g, ' ');
  if (!n) return PADRAO.map(sl => ({ slug: sl, nome: (RODOVIAS.find(r => r[1] === sl) || [])[2] || sl.toUpperCase() }));
  const r = RODOVIAS.filter(([re]) => re.test(n)).map(([, slug, nome]) => ({ slug, nome }));
  if (r.length) return r;
  const m = n.match(/\b(sp[ai]?) ?(\d{2,3})\b/);
  return m ? [{ slug: `${m[1]}-${m[2].padStart(3, '0')}`, nome: `${m[1].toUpperCase()}-${m[2].padStart(3, '0')}` }] : [{ slug: null, nome: rodovia }];
}
const cod = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^(sp[ai]?)0+/, '$1');
const km = v => v == null || v === '' ? '' : String(+(+v).toFixed(1)).replace('.', ',');
const naoSeAplica = v => !v || /n[aã]o se aplica/i.test(v);
function trechoKm(x) { const a = km(x.km_inicial ?? x.km_ini ?? x.km), b = km(x.km_final ?? x.km_fim); return a ? (b && b !== a ? `do km ${a} ao ${b}` : `no km ${a}`) : ''; }
function descrever(o) {
  const tipo = [o.classe, [o.subclasse_ac, o.subclasse_oc].find(v => !naoSeAplica(v))].filter(Boolean).join(' · ');
  const onde = [trechoKm(o), o.sentido ? 'sentido ' + String(o.sentido).toLowerCase() : '', (o.municipios || []).map(m => m.nome).join('/')].filter(Boolean).join(', ');
  const extras = [];
  for (const i of o.interdicoes || []) extras.push(['interdição', trechoKm(i), i.faixas || i.faixa || i.descricao || i.tipo || ''].filter(Boolean).join(' '));
  for (const c of o.congestionamentos || []) extras.push(['congestionamento', trechoKm(c), c.extensao ? `(${km(c.extensao)} km)` : '', c.sentido ? 'sentido ' + String(c.sentido).toLowerCase() : ''].filter(Boolean).join(' '));
  return { texto: `${tipo || 'ocorrência'} ${onde}`.trim() + (extras.length ? ' — ' + extras.join('; ') : ''), interdicao: !!(o.interdicoes || []).length, congestionamento: !!(o.congestionamentos || []).length };
}
async function lerApi(forcar) {
  if (!forcar && cache && Date.now() - cache.quando < 5 * 60000) return { aviso: null };
  const k = chaveArtesp();
  if (!k) return { sem_chave: true };
  while (consultas.length && Date.now() - consultas[0] > 3600e3) consultas.shift();
  if (consultas.length >= 10) { if (cache) return { aviso: 'usei o limite de consultas desta hora; mostrando a última leitura' }; throw new Error('Limite de consultas da ARTESP nesta hora. Tente daqui a pouco.'); }
  consultas.push(Date.now());
  let r;
  try { r = await pedirApi(k); } catch (e) { const m = e.name === 'TimeoutError' ? 'demorou demais' : 'sem conexão'; if (cache) return { aviso: `não consegui atualizar (${m}); mostrando a última leitura` }; throw new Error('Não consegui falar com a ARTESP (' + m + ').'); }
  const erro = {
    401: 'A ARTESP recusou a chave (inválida, expirada ou trocada). Gere outra em Minha conta, no portal do CCM, e cole na NOVA.',
    403: 'A ARTESP bloqueou: o IP deste PC não está liberado na chave, ou há termos novos para aceitar em Minha conta no portal do CCM.',
  }[r.status];
  if (erro) throw new Error(erro);
  if (r.status === 429) { if (cache) return { aviso: 'a ARTESP pediu para esperar (limite por hora); mostrando a última leitura' }; throw new Error('A ARTESP pediu para esperar (limite de consultas por hora).'); }
  if (r.status !== 200 || !r.j || !Array.isArray(r.j.results)) { const m = r.html ? 'a ARTESP respondeu com uma página em vez dos dados' : 'resposta inesperada (' + r.status + ')'; if (cache) return { aviso: m + '; mostrando a última leitura' }; throw new Error('Não consegui ler a ARTESP: ' + m + '.'); }
  let ocs = r.j.results;
  if (r.j.meta && r.j.meta.next_offset && consultas.length < 10) { consultas.push(Date.now()); try { const r2 = await pedirApi(k, r.j.meta.next_offset); if (r2.j && Array.isArray(r2.j.results)) ocs = ocs.concat(r2.j.results); } catch (_) {} }
  cache = { quando: Date.now(), ocorrencias: ocs };
  return { aviso: null };
}
async function transito_rodovias({ rodovia = '', forcar = false } = {}) {
  const as = alvos(rodovia);
  if (as.some(a => a.slug === '__federal')) return { federal: true, resposta: 'Essa é federal (concessão da ANTT); a ARTESP só cobre as estaduais. Veja no site da concessionária dela.', fonte: FONTE };
  const st = await lerApi(forcar);
  if (st.sem_chave) return { sem_chave: true, resposta: 'Para ver o trânsito eu preciso da chave gratuita da API da ARTESP. Abri as instruções no Olho de Deus.', como: ['Crie sua conta no portal do CCM da ARTESP', 'Em Minha conta > Minhas APIs, peça acesso a "Ocorrências Rodoviárias" (uso pessoal, não comercial)', 'Cole a chave (começa com cci_rodovias_ocorrencias_live_) no Olho de Deus'], cadastro: CADASTRO, docs: DOCS, portal: PORTAL, fonte: FONTE };
  const lido = new Date(cache.quando).toISOString();
  if (as.some(a => !a.slug)) return { rodovias: [], resposta: `Não reconheci a rodovia "${rodovia}". Diga o nome (Castello, Raposo, Bandeirantes…) ou o número (SP-280).`, fonte: FONTE, lido_em: lido };
  const rodovias = as.map(a => {
    const ocs = cache.ocorrencias.filter(o => o.rodovia && cod(o.rodovia.slug || o.rodovia.nome) === cod(a.slug)).map(o => ({ ...descrever(o), classe: o.classe, km_inicial: o.km_inicial, km_final: o.km_final, sentido: o.sentido, desde: o.dt_hr_oc || o.dt_hr_conhecimento, slug: o.slug }));
    return { ...a, ocorrencias: ocs };
  });
  const partes = rodovias.map(r => r.ocorrencias.length ? `${r.nome}: ${r.ocorrencias.map(o => o.texto).join('. ')}` : `${r.nome}: nenhuma ocorrência ativa`);
  return { resposta: partes.join('. ') + '.' + (st.aviso ? ` (${st.aviso})` : ''), rodovias, aviso: st.aviso || undefined, lido_em: lido, fonte: FONTE, portal: PORTAL,
    observacao: 'Ocorrências ativas informadas pelas concessionárias à ARTESP (acidentes, obras, interdições, congestionamentos).' };
}

/* ---------------- repasse do vídeo (quando a transmissão não libera o navegador direto) ---------------- */
async function proxy(req, res, url, token) {
  const fim = (c, m) => { if (!res.headersSent) res.writeHead(c, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(m || ''); };
  if (url.searchParams.get('t') !== token) return fim(403, 'sem autorização');
  let alvo; try { alvo = new URL(url.searchParams.get('u') || ''); } catch (_) { return fim(400, 'endereço inválido'); }
  const b = base();
  const extra = u => { try { return require('./olho-camadas').extraPermitida(u); } catch (_) { return false; } };
  const ok = (h, u) => b.hosts.has(h.toLowerCase()) || b.dominios.has(dominio(h)) || (u && extra(u));
  if (!/^https?:$/.test(alvo.protocol) || alvo.username || alvo.password || !ok(alvo.hostname, alvo)) return fim(403, 'fonte fora da base de câmeras públicas');
  const ac = new AbortController(); req.on('close', () => ac.abort());
  let r;
  try { r = await fetch(alvo, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0 NOVA' }, redirect: 'follow' }); }
  catch (e) { return fim(502, 'a câmera não respondeu'); }
  try { const fu = new URL(r.url); if (!ok(fu.hostname, fu)) { ac.abort(); return fim(403, 'redirecionou para fora da base'); } } catch (_) {}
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
  _t: { alvos, descrever, dominio, base, setApi: f => { pedirApi = f; }, setChave: f => { chaveArtesp = f; }, limpar: () => { cache = null; consultas.length = 0; } } };

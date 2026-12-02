// NOVA — OLHO DE DEUS: camadas do globo (tudo público e gratuito, lido do PC dele, com cache e respeitando os limites).
//  • Câmeras extras: Fintraffic/Digitraffic (Finlândia, CC BY 4.0), TfL JamCams (Londres, "Powered by TfL Open Data"),
//    Transport Department de Hong Kong (DATA.GOV.HK). Lista guardada 24 h.
//  • Aviões: OpenSky Network (anônimo: 400 créditos/dia; a consulta global custa 4). Uma consulta a cada 5 min no máximo,
//    só com o Olho aberto, e para antes de acabar a cota do dia.
//  • Satélites: CelesTrak (TLE), guardado 6 h. A posição é calculada na tela (satellite.js).
//  • Chuva: RainViewer (uso pessoal, crédito obrigatório) — último quadro do radar, 16 blocos do mundo, guardado 10 min.
//  • Terremotos: USGS (domínio público), M2.5+ do último dia, guardado 5 min.
//  • Focos de incêndio: INPE Programa Queimadas (dados abertos), arquivos de 10 min; guarda as últimas 24 h.
//  • Metrô/trens concedidos: API Trilhos da ARTESP (chave pessoal e gratuita no cofre, CC BY-NC 4.0, 12/h → 1 a cada 5 min).
const fs = require('fs');
const os = require('os');
const path = require('path');

let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let PASTA = null;
const pasta = () => PASTA ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'olho-cache');
const lerCache = n => { try { return JSON.parse(fs.readFileSync(path.join(pasta(), n), 'utf8')); } catch (_) { return null; } };
const gravarCache = (n, v) => { try { fs.mkdirSync(pasta(), { recursive: true }); fs.writeFileSync(path.join(pasta(), n), JSON.stringify(v)); } catch (_) {} };
const UA = { 'User-Agent': 'NOVA (assistente pessoal; uso pessoal)' };
let buscar = async (url, { tipo = 'json', headers = {}, timeout = 25000 } = {}) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { ...UA, ...headers } });
  const h = k => r.headers.get(k);
  if (tipo === 'bin') return { status: r.status, h, corpo: Buffer.from(await r.arrayBuffer()) };
  const txt = await r.text();
  if (tipo === 'txt') return { status: r.status, h, corpo: txt };
  let j = null; try { j = JSON.parse(txt); } catch (_) {}
  return { status: r.status, h, corpo: j, html: !j && /<html/i.test(txt) };
};
const motivo = e => e && e.name === 'TimeoutError' ? 'demorou demais' : 'sem conexão';
const mem = {};   // caches em memória: { chave: { quando, valor } }
const fresco = (k, ms) => mem[k] && Date.now() - mem[k].quando < ms ? mem[k].valor : null;
const guardar = (k, v) => { mem[k] = { quando: Date.now(), valor: v }; return v; };

/* ---------------- câmeras extras ---------------- */
const FONTES_EXTRA = [
  { credito: 'Fintraffic / Digitraffic (CC BY 4.0)', familia: 'digitraffic' },
  { credito: 'Powered by TfL Open Data (Transport for London)', familia: 'tfl_jamcams' },
  { credito: 'Transport Department, Hong Kong (DATA.GOV.HK)', familia: 'hk_td' },
];
function lerDigitraffic(j) {
  const out = [];
  for (const f of (j && j.features) || []) {
    const p = f.properties || {}, c = (f.geometry || {}).coordinates || [];
    if (!Number.isFinite(+c[0]) || !Number.isFinite(+c[1])) continue;
    const ps = (p.presets || []).filter(x => x.inCollection !== false);
    ps.forEach((x, k) => out.push([+(+c[0]).toFixed(5), +(+c[1]).toFixed(5), `Finland - ${String(p.name || p.id).replace(/_/g, ' ')}${ps.length > 1 ? ` (vista ${k + 1})` : ''}`, 'jpg', `https://weathercam.digitraffic.fi/${x.id}.jpg`, 0, 'FI', 1, 'road-weather']));
  }
  return out;
}
function lerTfl(j) {
  const out = [];
  for (const p of Array.isArray(j) ? j : []) {
    const props = {}; for (const a of p.additionalProperties || []) props[a.key] = a.value;
    if (props.available === 'false' || !Number.isFinite(+p.lat)) continue;
    const video = props.videoUrl, img = props.imageUrl;
    if (!video && !img) continue;
    out.push([+(+p.lon).toFixed(5), +(+p.lat).toFixed(5), `London - ${p.commonName}`, video ? 'mp4' : 'jpg', video || img, 1, 'GB', 1, 'traffic']);
  }
  return out;
}
function lerHk(xml) {
  const out = [], tag = (b, t) => ((b.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1] || '').trim();
  for (const b of String(xml || '').split('<image>').slice(1)) {
    const lat = +tag(b, 'latitude'), lon = +tag(b, 'longitude'), url = tag(b, 'url');
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !/^https:\/\//.test(url)) continue;
    out.push([lon, lat, `Hong Kong - ${tag(b, 'description').replace(/&amp;/g, '&')}`, 'jpg', url, 2, 'HK', 1, 'traffic']);
  }
  return out;
}
async function olho_cameras_extras({ forcar = false } = {}) {
  const c = lerCache('cameras-extras.json');
  if (!forcar && c && Date.now() - c.quando < 24 * 3600e3) return c.valor;
  const avisos = []; let cams = [];
  const tenta = async (nome, fn) => { try { cams = cams.concat(await fn()); } catch (e) { avisos.push(nome + ': ' + (e.message || motivo(e))); } };
  await tenta('Finlândia', async () => { const r = await buscar('https://tie.digitraffic.fi/api/weathercam/v1/stations', { headers: { 'Digitraffic-User': 'NOVA/assistente-pessoal' } }); if (r.status !== 200) throw new Error('respondeu ' + r.status); return lerDigitraffic(r.corpo); });
  await tenta('Londres', async () => { const r = await buscar('https://api.tfl.gov.uk/Place/Type/JamCam'); if (r.status !== 200) throw new Error('respondeu ' + r.status); return lerTfl(r.corpo); });
  await tenta('Hong Kong', async () => { const r = await buscar('https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml', { tipo: 'txt' }); if (r.status !== 200) throw new Error('respondeu ' + r.status); return lerHk(r.corpo); });
  const valor = { fontes: FONTES_EXTRA, cams, avisos, paises: { FI: 'Finlândia', GB: 'Reino Unido', HK: 'Hong Kong' } };
  if (cams.length) gravarCache('cameras-extras.json', { quando: Date.now(), valor });
  else if (c) return { ...c.valor, avisos };
  return valor;
}
// para o repasse de vídeo: endereços das câmeras extras que podem passar (só esses)
function extraPermitida(u) {
  return u.hostname === 'weathercam.digitraffic.fi' || u.hostname === 'tdcctv.data.one.gov.hk' || (u.hostname === 's3-eu-west-1.amazonaws.com' && u.pathname.startsWith('/jamcams.tfl.gov.uk/'));
}

/* ---------------- aviões (OpenSky) ---------------- */
const opensky = { dia: '', usadas: 0, restante: null };
async function olho_avioes() {
  const c = fresco('avioes', 5 * 60000); if (c) return c;
  const hoje = new Date().toISOString().slice(0, 10);
  if (opensky.dia !== hoje) { opensky.dia = hoje; opensky.usadas = 0; opensky.restante = null; }
  if (opensky.usadas >= 90 || (opensky.restante != null && opensky.restante < 8)) {
    if (mem.avioes) return { ...mem.avioes.valor, aviso: 'cota grátis do OpenSky de hoje quase no fim; mostrando a última leitura' };
    return { avioes: [], aviso: 'cota grátis do OpenSky de hoje acabou' };
  }
  opensky.usadas++;
  let r; try { r = await buscar('https://opensky-network.org/api/states/all', { timeout: 30000 }); } catch (e) { if (mem.avioes) return { ...mem.avioes.valor, aviso: 'OpenSky ' + motivo(e) }; throw new Error('O OpenSky não respondeu (' + motivo(e) + ').'); }
  const rest = +r.h('x-rate-limit-remaining'); if (Number.isFinite(rest)) opensky.restante = rest;
  if (r.status === 429) { opensky.restante = 0; if (mem.avioes) return { ...mem.avioes.valor, aviso: 'cota do OpenSky esgotada por hoje' }; throw new Error('A cota grátis do OpenSky de hoje acabou.'); }
  if (r.status !== 200 || !r.corpo) throw new Error('O OpenSky respondeu ' + r.status + '.');
  const avioes = [];
  for (const s of r.corpo.states || []) {
    // [icao24, callsign, país, t_pos, t_contato, lon, lat, alt_baro, no_chão, vel m/s, rumo, vel_vertical, …, alt_geo]
    if (s[5] == null || s[6] == null || s[8]) continue;
    avioes.push([s[0], String(s[1] || '').trim(), s[2], +(+s[5]).toFixed(3), +(+s[6]).toFixed(3), Math.round(s[13] ?? s[7] ?? 0), Math.round(s[9] || 0), Math.round(s[10] || 0), s[3] || r.corpo.time]);
  }
  return guardar('avioes', { t: r.corpo.time, avioes, campos: ['icao24', 'voo', 'pais', 'lon', 'lat', 'alt_m', 'vel_ms', 'rumo', 't_pos'], cota_restante: opensky.restante });
}

/* ---------------- satélites (CelesTrak) ---------------- */
const GRUPOS = { estacoes: 'stations', visiveis: 'visual', starlink: 'starlink', gps: 'gps-ops' };
function lerTle(txt) {
  const ls = String(txt || '').split(/\r?\n/).map(l => l.trimEnd()).filter(Boolean), out = [];
  for (let i = 0; i + 2 < ls.length + 1; i++) {
    if (ls[i + 1] && ls[i + 2] && ls[i + 1].startsWith('1 ') && ls[i + 2].startsWith('2 ')) { out.push([ls[i].trim(), ls[i + 1], ls[i + 2]]); i += 2; }
  }
  return out;
}
async function olho_satelites({ grupo = 'estacoes' } = {}) {
  const g = GRUPOS[grupo]; if (!g) throw new Error('Grupo de satélites desconhecido.');
  const nome = `tle-${grupo}.json`, c = lerCache(nome);
  if (c && Date.now() - c.quando < 6 * 3600e3) return c.valor;
  try {
    const r = await buscar(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${g}&FORMAT=tle`, { tipo: 'txt', timeout: 40000 });
    if (r.status !== 200) throw new Error('respondeu ' + r.status);
    const sats = lerTle(r.corpo); if (!sats.length) throw new Error('lista vazia');
    const valor = { grupo, sats }; gravarCache(nome, { quando: Date.now(), valor }); return valor;
  } catch (e) { if (c) return { ...c.valor, aviso: 'não atualizei (' + (e.message || motivo(e)) + ')' }; throw new Error('O CelesTrak não respondeu (' + (e.message || motivo(e)) + ').'); }
}

/* ---------------- chuva (RainViewer) ---------------- */
async function olho_chuva() {
  const c = fresco('chuva', 10 * 60000); if (c) return c;
  let idx; try { idx = await buscar('https://api.rainviewer.com/public/weather-maps.json'); } catch (e) { if (mem.chuva) return mem.chuva.valor; throw new Error('O RainViewer não respondeu (' + motivo(e) + ').'); }
  const passado = (((idx.corpo || {}).radar || {}).past || []);
  const ult = passado[passado.length - 1];
  if (!ult || !idx.corpo.host) throw new Error('O RainViewer não mandou o radar.');
  const z = 2, n = 1 << z, blocos = [];
  await Promise.all(Array.from({ length: n * n }, async (_, i) => {
    const x = i % n, y = Math.floor(i / n);
    try { const r = await buscar(`${idx.corpo.host}${ult.path}/256/${z}/${x}/${y}/2/1_1.png`, { tipo: 'bin', timeout: 20000 }); if (r.status === 200) blocos.push({ x, y, png: 'data:image/png;base64,' + r.corpo.toString('base64') }); } catch (_) {}
  }));
  if (!blocos.length) throw new Error('O RainViewer não mandou as imagens do radar.');
  return guardar('chuva', { z, quando: ult.time * 1000, blocos, credito: 'Weather data by RainViewer (rainviewer.com)' });
}

/* ---------------- terremotos (USGS) ---------------- */
async function olho_terremotos() {
  const c = fresco('sismos', 5 * 60000); if (c) return c;
  let r; try { r = await buscar('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson'); } catch (e) { if (mem.sismos) return mem.sismos.valor; throw new Error('O USGS não respondeu (' + motivo(e) + ').'); }
  if (r.status !== 200 || !r.corpo) throw new Error('O USGS respondeu ' + r.status + '.');
  const sismos = (r.corpo.features || []).map(f => ({ lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], prof_km: Math.round(f.geometry.coordinates[2] || 0), mag: f.properties.mag, lugar: f.properties.place, quando: f.properties.time, tsunami: !!f.properties.tsunami, link: f.properties.url }))
    .filter(s => Number.isFinite(s.lat) && Number.isFinite(s.mag)).sort((a, b) => b.mag - a.mag);
  return guardar('sismos', { sismos, credito: 'USGS Earthquake Hazards Program' });
}

/* ---------------- focos de incêndio (INPE) ---------------- */
const INPE = 'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/10min/';
function lerFocos(csv) {
  const out = [];
  for (const l of String(csv || '').split(/\r?\n/).slice(1)) {
    const [la, lo, sat, data] = l.split(',').map(x => (x || '').trim());
    if (!Number.isFinite(+la) || !Number.isFinite(+lo) || la === '' || lo === '') continue;
    out.push([+(+lo).toFixed(3), +(+la).toFixed(3), sat || '', data || '']);
  }
  return out;
}
async function olho_focos() {
  const c = fresco('focos', 10 * 60000); if (c) return c;
  const disco = lerCache('focos.json') || { arquivos: {}, quando: 0 };
  let lista; try { const r = await buscar(INPE, { tipo: 'txt' }); lista = [...new Set((r.corpo.match(/focos_10min_\d{8}_\d{4}\.csv/g) || []))].sort(); }
  catch (e) { if (Object.keys(disco.arquivos).length) return montarFocos(disco, 'não atualizei (' + motivo(e) + ')'); throw new Error('O INPE não respondeu (' + motivo(e) + ').'); }
  const limite = Date.now() - 24 * 3600e3;
  const quandoArq = n => { const m = n.match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : 0; };
  for (const k of Object.keys(disco.arquivos)) if (quandoArq(k) < limite) delete disco.arquivos[k];
  const faltam = lista.filter(n => quandoArq(n) >= limite && !disco.arquivos[n]).slice(-36);   // no máximo 36 por vez (6 h)
  for (const n of faltam) { try { const r = await buscar(INPE + n, { tipo: 'txt', timeout: 15000 }); if (r.status === 200) disco.arquivos[n] = lerFocos(r.corpo); } catch (_) {} }
  disco.quando = Date.now(); gravarCache('focos.json', disco);
  return guardar('focos', montarFocos(disco));
}
function montarFocos(disco, aviso) {
  const vistos = new Set(), focos = [];
  for (const arr of Object.values(disco.arquivos)) for (const f of arr) { const k = f[0].toFixed(2) + ',' + f[1].toFixed(2); if (vistos.has(k)) continue; vistos.add(k); focos.push(f); }
  const nomes = Object.keys(disco.arquivos).sort();
  return { focos, horas: nomes.length / 6, de: nomes[0] || null, ate: nomes[nomes.length - 1] || null, credito: 'INPE — Programa Queimadas (dados abertos)', aviso };
}

/* ---------------- metrô e trens concedidos (API Trilhos da ARTESP) ---------------- */
const TRILHOS = 'https://ccm.artesp.sp.gov.br/metroferroviario/api/status/';
const trilhosConsultas = [];
let chaveTrilhos = () => { try { return require('./cofre').chave('artesp_trilhos'); } catch (_) { return ''; } };
async function trilhos_status({ forcar = false } = {}) {
  const c = !forcar && fresco('trilhos', 5 * 60000); if (c) return c;
  const k = chaveTrilhos();
  if (!k) return { sem_chave: true, resposta: 'Para o metrô e os trens eu preciso da chave gratuita "API Trilhos" da ARTESP (mesmo cadastro do trânsito). Cole no Olho de Deus.' };
  while (trilhosConsultas.length && Date.now() - trilhosConsultas[0] > 3600e3) trilhosConsultas.shift();
  if (trilhosConsultas.length >= 10) { if (mem.trilhos) return { ...mem.trilhos.valor, aviso: 'limite de consultas desta hora; última leitura' }; throw new Error('Limite de consultas da ARTESP nesta hora.'); }
  trilhosConsultas.push(Date.now());
  let r; try { r = await buscar(TRILHOS, { headers: { Authorization: 'Api-Key ' + k, Accept: 'application/json' } }); } catch (e) { if (mem.trilhos) return { ...mem.trilhos.valor, aviso: 'não atualizei (' + motivo(e) + ')' }; throw new Error('A ARTESP não respondeu (' + motivo(e) + ').'); }
  if (r.status === 401) throw new Error('A ARTESP recusou a chave da API Trilhos. Gere outra em Minha conta, no portal do CCM.');
  if (r.status === 403) throw new Error('A ARTESP bloqueou: o IP deste PC não está liberado na chave da API Trilhos, ou há termos novos para aceitar.');
  if (r.status === 429) { if (mem.trilhos) return { ...mem.trilhos.valor, aviso: 'a ARTESP pediu para esperar; última leitura' }; throw new Error('A ARTESP pediu para esperar (limite por hora).'); }
  if (r.status !== 200 || !r.corpo || !Array.isArray(r.corpo.empresas)) throw new Error('Não consegui ler a API Trilhos (' + (r.html ? 'veio uma página em vez dos dados' : 'resposta ' + r.status) + ').');
  const linhas = [];
  for (const e of r.corpo.empresas) for (const l of e.linhas || []) {
    if (l.ativa === false) continue;
    const s = l.status || {};
    linhas.push({ linha: l.nome || ('Linha ' + l.codigo), codigo: l.codigo, empresa: e.nome, situacao: s.situacao || 'sem informação', descricao: s.descricao || '', classificacao: s.classificacao || '', normal: s.operacao_normal === true && /normal/i.test(s.situacao || ''), atualizado: s.atualizado_em || null });
  }
  const ruins = linhas.filter(l => !l.normal && l.classificacao !== 'ignorar');
  const resposta = !linhas.length ? 'A ARTESP não mandou nenhuma linha.' : ruins.length ? ruins.map(l => `${l.linha}: ${l.situacao}${l.descricao ? ' (' + l.descricao + ')' : ''}`).join('. ') + (linhas.length - ruins.length === 0 ? '.' : linhas.length - ruins.length === 1 ? '. A outra linha está normal.' : `. As outras ${linhas.length - ruins.length} linhas estão normais.`) : `Todas as ${linhas.length} linhas concedidas estão em operação normal.`;
  return guardar('trilhos', { linhas, resposta, fonte: 'Fonte: ARTESP — Centro de Controle Multimodal, CC BY-NC 4.0' });
}

module.exports = { TOOLS: { olho_cameras_extras, olho_avioes, olho_satelites, olho_chuva, olho_terremotos, olho_focos, trilhos_status }, extraPermitida,
  _t: { lerDigitraffic, lerTfl, lerHk, lerTle, lerFocos, setBuscar: f => { buscar = f; }, setPasta: p => { PASTA = p; }, limpar: () => { for (const k of Object.keys(mem)) delete mem[k]; opensky.dia = ''; trilhosConsultas.length = 0; }, setChaveTrilhos: f => { chaveTrilhos = f; }, opensky } };

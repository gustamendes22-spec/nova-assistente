// NOVA — mais funções do ROBÔ (funcionam com a NOVA completa fechada):
// • MODO FOCO (Pomodoro): 25 min de foco e 5 de pausa (ajustável), contagem no robô, som na troca e quanto você
//   focou no dia. Durante o foco, a NOVA não interrompe com avisos que podem esperar (sugestões, pausa, relatórios).
//   (Alarmes, lembretes e zona azul continuam tocando: esses não podem esperar.)
// • ÁREA DE TRANSFERÊNCIA INTELIGENTE: copiou um endereço → "abrir no Maps?"; um texto em inglês → "traduzir?";
//   um código de rastreio → "rastrear?". Só olha o padrão do texto, aqui no PC; nada é guardado nem enviado
//   para a IA, a não ser que você clique em Traduzir. (O histórico opcional de src/clipboard.js, desligado por padrão,
//   usa esta mesma leitura.)
// • PAUSA E POSTURA: depois de muito tempo seguido no PC (padrão 50 min), o robô sugere uma pausa.
//   Não aparece em tela cheia (filme, jogo, apresentação), no modo foco nem durante uma tarefa da NOVA.
const tools = require('./tools');
let electron = null; try { electron = require('electron'); if (!electron || !electron.app) electron = null; } catch (_) {}
const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const pad = n => String(n).padStart(2, '0');
const dia = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let hooks = { notify: null, isFullscreen: null, mudou: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }
const mudou = () => { try { hooks.mudou && hooks.mudou(); } catch (_) {} };
const travada = () => { try { return require('./security').isLocked(); } catch (_) { return false; } };
let evento = null;   // último acontecimento para o robô mostrar/apitar
function avisar(tipo, texto, notificar = true) { evento = { tipo, texto, t: Date.now() }; if (notificar) { try { hooks.notify && hooks.notify('NOVA', texto); } catch (_) {} } mudou(); }

/* ======================= MODO FOCO ======================= */
const F = () => { const c = cfg(); const f = (c.foco && typeof c.foco === 'object') ? c.foco : (c.foco = {}); if (!f.dias) f.dias = {}; return f; };
let foco = null, focoT = null;
const emFoco = () => !!(foco && foco.fase === 'foco');
function somarFoco(min) { const f = F(), d = dia(); f.dias[d] = Math.round(((f.dias[d] || 0) + min) * 10) / 10; const ks = Object.keys(f.dias).sort(); while (ks.length > 60) delete f.dias[ks.shift()]; save(); }
function tickFoco() {
  if (!foco) return;
  if (foco.pausado) return;
  if (Date.now() < foco.fim) return;
  if (foco.fase === 'foco') {
    somarFoco(foco.focoMin);
    if (foco.ciclo >= foco.ciclos) { const tot = foco.focoMin * foco.ciclos; pararFoco(); return avisar('foco_fim', `🍅 Pronto: ${foco_ciclosTxt(tot)} de foco. Bom trabalho!`); }
    foco.fase = 'pausa'; soltarFila(); foco.fim = Date.now() + (foco.ciclo % 4 === 0 ? foco.pausaLonga : foco.pausaMin) * 60000;
    avisar('foco_pausa', `☕ Pausa de ${Math.round((foco.fim - Date.now()) / 60000)} min. Levanta, alonga, bebe água.`);
  } else {
    foco.ciclo++; foco.fase = 'foco'; foco.fim = Date.now() + foco.focoMin * 60000;
    avisar('foco_volta', `🍅 Foco de novo (${foco.ciclo}/${foco.ciclos})${foco.tarefa ? ': ' + foco.tarefa : ''}.`);
  }
}
const foco_ciclosTxt = m => m >= 60 ? `${Math.floor(m / 60)}h${pad(m % 60)}` : `${m} min`;
function pararFoco() { foco = null; clearInterval(focoT); focoT = null; soltarFila(); mudou(); }
// avisos que podem esperar: durante o foco ficam guardados e saem quando o foco acaba (na pausa ou no fim)
const fila = [];
function adiavel(fn) { return (...a) => { if (emFoco()) { if (fila.length < 20) fila.push(() => fn(...a)); return; } return fn(...a); }; }
// silêncio pedido por uma regra ("quando eu abrir o Corel, silencia os avisos"): os avisos que podem esperar ficam guardados e saem quando acaba
let calado = false; const guardados = [];
function calar(on) { calado = !!on; if (!calado) for (const x of guardados.splice(0)) { try { x(); } catch (_) {} } return calado; }
function calavel(fn) { return (...a) => { if (calado) { if (guardados.length < 20) guardados.push(() => fn(...a)); return; } return fn(...a); }; }
function soltarFila() { const f = fila.splice(0); for (const x of f) { try { x(); } catch (_) {} } }
async function foco_iniciar({ minutos = 25, pausa = 5, ciclos = 4, tarefa = '' } = {}) {
  const m = Math.max(5, Math.min(120, Math.round(+minutos || 25))), p = Math.max(1, Math.min(30, Math.round(+pausa || 5)));
  foco = { fase: 'foco', ciclo: 1, ciclos: Math.max(1, Math.min(12, Math.round(+ciclos || 4))), focoMin: m, pausaMin: p, pausaLonga: Math.min(30, p * 3), tarefa: String(tarefa || '').slice(0, 80), fim: Date.now() + m * 60000, inicio: Date.now() };
  clearInterval(focoT); focoT = setInterval(tickFoco, 1000);
  avisar('foco_inicio', `🍅 Foco de ${m} min${foco.tarefa ? ': ' + foco.tarefa : ''}. Eu seguro os avisos que podem esperar.`, false);
  return foco_status();
}
async function foco_parar() {
  if (!foco) return { ok: false, erro: 'Não há foco rodando.' };
  if (foco.fase === 'foco') { const feitos = Math.floor((Date.now() - (foco.fim - foco.focoMin * 60000)) / 60000); if (feitos >= 1) somarFoco(feitos); }
  pararFoco(); return { parado: true, foco_hoje_min: F().dias[dia()] || 0 };
}
async function foco_pular() { if (!foco) return { ok: false }; foco.fim = Date.now() - 1; foco.pausado = false; tickFoco(); return foco_status(); }
async function foco_pausar() { if (!foco) return { ok: false }; if (foco.pausado) { foco.fim = Date.now() + foco.restante; foco.pausado = false; } else { foco.restante = foco.fim - Date.now(); foco.pausado = true; } mudou(); return foco_status(); }
async function foco_status() {
  const hoje = F().dias[dia()] || 0;
  if (!foco) return { ativo: false, foco_hoje_min: hoje };
  return { ativo: true, fase: foco.fase, pausado: !!foco.pausado, restante_s: Math.max(0, Math.round(((foco.pausado ? foco.restante : foco.fim - Date.now())) / 1000)), ciclo: foco.ciclo, ciclos: foco.ciclos, tarefa: foco.tarefa, foco_hoje_min: hoje };
}

/* ======================= ÁREA DE TRANSFERÊNCIA ======================= */
const EN = new Set('the and of to is in it you that for with this are be on was have not as at by but from or they we your can will an my all if about what so would there their which do more one when out up has how get our also just like them only into its than then these some could other'.split(' '));
const PT = new Set('de que o a e do da em um para com não uma os no se na por mais as dos como mas ao ele das à seu sua ou quando muito nos já eu também só pelo pela até isso ela entre depois sem mesmo aos seus quem nas me esse eles você essa num nem suas meu às minha numa pelos elas qual'.split(' '));
function detectar(t) {
  t = String(t || '').trim(); if (!t || t.length > 3000) return null;
  const um = t.replace(/\s+/g, ' ');
  const rast = um.match(/\b([A-Z]{2}\d{9}[A-Z]{2})\b/);
  if (rast && um.length < 200) return { tipo: 'rastreio', valor: rast[1], texto: `📦 Código de rastreio copiado (${rast[1]}) · rastrear?`, acoes: [{ id: 'rastrear', rotulo: 'Rastrear' }] };
  if (um.length < 220 && (/^\d{5}-?\d{3}$/.test(um) || (/\b(rua|r\.|avenida|av\.?|alameda|al\.|travessa|tv\.|rodovia|rod\.|estrada|pra[cç]a|p[cç]a\.?|largo)\s+\S+/i.test(um) && /\d/.test(um))))
    return { tipo: 'endereco', valor: um, texto: '📍 Endereço copiado · abrir no Maps?', acoes: [{ id: 'maps', rotulo: 'Abrir no Maps' }] };
  const palavras = um.toLowerCase().match(/[a-zà-ú']+/g) || [];
  if (um.length >= 25 && palavras.length >= 5 && !/[{};<>=]{2,}|function|const |=>|\bdef\b/.test(um)) {
    const ascii = um.replace(/[^\x00-\x7F]/g, '').length / um.length;
    const en = palavras.filter(w => EN.has(w)).length / palavras.length, pt = palavras.filter(w => PT.has(w)).length / palavras.length;
    if (ascii > .97 && en >= .15 && pt < .06) return { tipo: 'ingles', valor: t.slice(0, 2000), texto: '🌎 Texto em inglês copiado · traduzir?', acoes: [{ id: 'traduzir', rotulo: 'Traduzir' }] };
  }
  return null;
}
let ultimoClip = null, sugestao = null, ignorar = '', clipT = null;
// o histórico da área de transferência (src/clipboard.js, desligado por padrão) aproveita ESTA leitura: não existe um segundo relógio
function histOn() { try { return require('./clipboard').monitorando(); } catch (_) { return false; } }
function lerClip() {
  if (!electron || travada() || emFoco()) return;
  const hist = histOn(); if (cfg().prancheta === false && !hist) return;
  let t = ''; try { t = electron.clipboard.readText(); } catch (_) { return; }
  if (ultimoClip === null) { ultimoClip = t; return; }   // o que já estava copiado ao abrir não conta
  if (t === ultimoClip) return; ultimoClip = t;
  if (!t || t === ignorar) return;
  const u = tools.ultimaFerramenta; if (u && Date.now() - u.t < 5000 && /^(copiar|gerar_senha|tela_|tarefa_|prancheta_|clip_)/.test(u.name)) return;   // foi a NOVA que copiou
  if (hist) { try { let fm = []; try { fm = electron.clipboard.availableFormats(); } catch (_) {} require('./clipboard').observar(t, { formatos: fm }); } catch (_) {} }
  if (cfg().prancheta === false) return;
  const s = detectar(t); if (!s) return;
  sugestao = { ...s, t: Date.now() }; mudou();
}
// quando a NOVA coloca algo na área de transferência (ex.: clip_copiar), isso não é "copiado pelo usuário"
function marcarCopiaNova(t) { ignorar = String(t); ultimoClip = ignorar; }
async function traduzir(texto) {
  const k = (() => { try { return require('./cofre').chave('groq'); } catch (_) { return ''; } })();
  const g = (() => { try { return require('./cofre').chave('gemini'); } catch (_) { return ''; } })();
  const prompt = `Traduza para o português do Brasil, natural e fiel, sem comentários:\n\n${texto}`;
  if (k) for (const m of ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b']) {
    try { const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' }, body: JSON.stringify(require('./groq-modelos').ajustar({ model: m, temperature: .2, max_tokens: 2500, messages: [{ role: 'user', content: prompt }] }, 'low')), signal: AbortSignal.timeout(40000) });
      if (r.ok) { const t = require('./groq-modelos').limpar((await r.json()).choices[0].message.content); if (t) return t; } } catch (_) {}
  }
  if (g) { try { const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent', { method: 'POST', headers: { 'x-goog-api-key': g, 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }), signal: AbortSignal.timeout(40000) });
    if (r.ok) { const t = (await r.json()).candidates[0].content.parts.map(p => p.text || '').join('').trim(); if (t) return t; } } catch (_) {} }
  throw new Error('Não consegui traduzir agora (sem IA disponível).');
}
async function prancheta_acao({ acao } = {}) {
  const s = sugestao; if (acao === 'fechar') { sugestao = null; mudou(); return { ok: true }; }
  if (acao === 'copiar' && arguments[0].texto) { ignorar = String(arguments[0].texto); electron && electron.clipboard.writeText(ignorar); ultimoClip = ignorar; return { copiado: true }; }
  if (!s) return { ok: false, erro: 'A sugestão já sumiu.' };
  sugestao = null; mudou();
  if (acao === 'maps') return tools.runTool('abrir_site', { url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.valor) });
  if (acao === 'rastrear') return tools.runTool('abrir_site', { url: 'https://rastreamento.correios.com.br/app/index.php?objetos=' + encodeURIComponent(s.valor) });
  if (acao === 'traduzir') return { traducao: await traduzir(s.valor) };
  return { ok: false, erro: 'Ação desconhecida.' };
}
async function prancheta_config({ ligado } = {}) { cfg().prancheta = ligado !== false; save(); return { ligado: cfg().prancheta }; }

/* ======================= PAUSA E POSTURA ======================= */
const PC = () => { const c = cfg(); const p = (c.pausaCorpo && typeof c.pausaCorpo === 'object') ? c.pausaCorpo : (c.pausaCorpo = {}); if (p.ligado == null) p.ligado = true; if (!p.minutos) p.minutos = 50; return p; };
let ativoMin = 0, adiadoAte = 0, avisoPausa = null, pausaT = null;
function checarPausa(idleSeg) {
  const idle = idleSeg != null ? idleSeg : (electron && electron.powerMonitor ? electron.powerMonitor.getSystemIdleTime() : 999);
  if (idle >= 300) { ativoMin = 0; if (avisoPausa) { avisoPausa = null; mudou(); } return; }   // levantou: conta de novo
  if (idle < 120) ativoMin++;
  const p = PC();
  if (!p.ligado || avisoPausa || Date.now() < adiadoAte || foco || travada()) return;
  try { if (hooks.isFullscreen && hooks.isFullscreen()) return; } catch (_) {}
  try { const t = require('./autonomia').resumoTarefa(); if (t && /executando|planejando/.test(t.status)) return; } catch (_) {}
  if (ativoMin >= p.minutos) { avisoPausa = { texto: `🧘 ${ativoMin} min direto no PC: que tal 5 min de pausa? Levanta, alonga e bebe água.`, t: Date.now() }; avisar('pausa_corpo', avisoPausa.texto); }
}
async function pausa_ok() { ativoMin = 0; avisoPausa = null; mudou(); return { ok: true }; }
async function pausa_adiar({ minutos = 15 } = {}) { adiadoAte = Date.now() + Math.max(5, Math.min(120, +minutos || 15)) * 60000; avisoPausa = null; mudou(); return { ok: true, ate: new Date(adiadoAte).toTimeString().slice(0, 5) }; }
async function pausa_config({ ligado, minutos } = {}) { const p = PC(); if (ligado != null) p.ligado = !!ligado; if (minutos != null) p.minutos = Math.max(15, Math.min(180, Math.round(+minutos))); save(); return { ligado: p.ligado, minutos: p.minutos }; }

/* ======================= para o robô e para os outros avisos ======================= */
function estado() {
  const agora = Date.now();
  if (sugestao && agora - sugestao.t > 25000) sugestao = null;
  return { foco: foco ? { fase: foco.fase, pausado: !!foco.pausado, restante_s: Math.max(0, Math.round((foco.pausado ? foco.restante : foco.fim - agora) / 1000)), ciclo: foco.ciclo, ciclos: foco.ciclos, tarefa: foco.tarefa } : null,
    foco_hoje_min: F().dias[dia()] || 0, sugestao: sugestao ? { tipo: sugestao.tipo, texto: sugestao.texto, acoes: sugestao.acoes } : null,
    pausa: avisoPausa, evento: evento && agora - evento.t < 20000 ? evento : null, prancheta: cfg().prancheta !== false, historico_area: histOn() };
}
function start() { stop(); clipT = setInterval(lerClip, 1500); pausaT = setInterval(() => checarPausa(), 60000); }
function stop() { clearInterval(clipT); clearInterval(pausaT); clearInterval(focoT); clipT = pausaT = null; }

/* ======================= clima pela NOVA ======================= */
// O open-meteo às vezes fica sobrecarregado (HTTP 503 "The service is overloaded"). Aqui o programa da NOVA busca o clima:
// 1º o open-meteo; se falhar, o MET Norway (serviço meteorológico público da Noruega, grátis e sem chave), convertido
// para o mesmo formato do open-meteo; se os dois falharem, a última resposta boa (até 6 h).
// Só endereços do open-meteo entram aqui; nada é pago.
const climaCache = new Map();
const UA = 'NOVA-assistente (github.com/gustamendes22-spec/nova-assistente)';
const WMO_MET = s => { s = String(s || '').replace(/_(day|night|polartwilight)$/, '');
  if (/thunder/.test(s)) return 95; if (s === 'clearsky') return 0; if (s === 'fair') return 1; if (s === 'partlycloudy') return 2; if (s === 'cloudy') return 3; if (s === 'fog') return 45;
  if (s === 'lightrainshowers') return 80; if (s === 'rainshowers') return 81; if (s === 'heavyrainshowers') return 82; if (s === 'lightrain') return 61; if (s === 'rain') return 63; if (s === 'heavyrain') return 65;
  if (/sleet/.test(s)) return 67; if (s === 'lightsnow') return 71; if (s === 'snow') return 73; if (s === 'heavysnow') return 75; if (/snowshowers/.test(s)) return 85; return 3; };
const chuvoso = c => c >= 51 && c !== 71 && c !== 73 && c !== 75 && c !== 85;
const localISO = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`; };
async function metNo(u) {
  const q = new URL(u).searchParams, lat = (+q.get('latitude')).toFixed(3), lon = (+q.get('longitude')).toFixed(3);
  const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('MET Norway respondeu ' + r.status);
  const ts = (await r.json()).properties.timeseries;
  const pede = k => (q.get(k) || '').split(',').filter(Boolean);
  const h = ts.map(t => { const d = t.data, i = d.instant.details, s = (d.next_1_hours || d.next_6_hours || d.next_12_hours || {}).summary;
    return { t: new Date(t.time), temp: i.air_temperature, sens: i.apparent_air_temperature ?? i.air_temperature, umid: i.relative_humidity, vento: i.wind_speed * 3.6, cod: WMO_MET(s && s.symbol_code), chuva: (d.next_1_hours || {}).details ? d.next_1_hours.details.precipitation_amount : null }; });
  const agora = h[0], out = { latitude: +lat, longitude: +lon, fonte: 'MET Norway' };
  const MAPA_C = { temperature_2m: x => x.temp, apparent_temperature: x => x.sens, weather_code: x => x.cod, relative_humidity_2m: x => Math.round(x.umid), wind_speed_10m: x => Math.round(x.vento * 10) / 10, is_day: x => +(x.t.getHours() >= 6 && x.t.getHours() < 18), precipitation: x => x.chuva || 0 };
  if (pede('current').length) { out.current = { time: localISO(agora.t) }; for (const k of pede('current')) if (MAPA_C[k]) out.current[k] = MAPA_C[k](agora); }
  const dias = Math.max(1, Math.min(9, +q.get('forecast_days') || 7));
  const hoje0 = new Date(); hoje0.setHours(0, 0, 0, 0);
  const porHora = h.filter(x => x.t >= hoje0 && x.t < new Date(hoje0.getTime() + dias * 864e5));
  if (pede('hourly').length) {
    out.hourly = { time: porHora.map(x => localISO(x.t)) };
    for (const k of pede('hourly')) out.hourly[k] = porHora.map(x => k === 'temperature_2m' ? x.temp : k === 'weather_code' ? x.cod : k === 'precipitation_probability' ? (chuvoso(x.cod) ? 60 : 0) : k === 'relative_humidity_2m' ? Math.round(x.umid) : null);
  }
  if (pede('daily').length) {
    out.daily = { time: [] }; for (const k of pede('daily')) out.daily[k] = [];
    for (let d = 0; d < dias; d++) {
      const ini = new Date(hoje0.getTime() + d * 864e5), fim = new Date(ini.getTime() + 864e5);
      let doDia = h.filter(x => x.t >= ini && x.t < fim); if (!doDia.length) break;
      if (d === 0) { const antes = h.filter(x => x.t < fim); if (antes.length) doDia = antes; }
      out.daily.time.push(localISO(ini).slice(0, 10));
      const temps = doDia.map(x => x.temp), cods = doDia.map(x => x.cod);
      const pior = cods.reduce((a, c) => (chuvoso(c) && !chuvoso(a)) || (c > a && chuvoso(c) === chuvoso(a)) ? c : a, cods[0]);
      for (const k of pede('daily')) out.daily[k].push(k === 'temperature_2m_max' ? Math.max(...temps) : k === 'temperature_2m_min' ? Math.min(...temps) : k === 'weather_code' ? pior
        // o MET Norway não dá a probabilidade de chuva: aqui vai a fração das horas do dia com chuva prevista
        : k === 'precipitation_probability_max' ? Math.round(100 * cods.filter(chuvoso).length / cods.length) : k === 'precipitation_sum' ? Math.round(doDia.reduce((s, x) => s + (x.chuva || 0), 0) * 10) / 10 : null);
    }
  }
  return JSON.stringify(out);
}
async function clima_http({ url } = {}) {
  const u = String(url || '');
  if (!/^https:\/\/(api|geocoding-api)\.open-meteo\.com\/v1\/(forecast|search)\?/.test(u)) throw new Error('Endereço não permitido.');
  const c = climaCache.get(u); if (c && Date.now() - c.t < 10 * 60000) return { corpo: c.corpo, fonte: c.fonte };
  const guarda = (corpo, fonte) => { climaCache.set(u, { corpo, fonte, t: Date.now() }); if (climaCache.size > 60) climaCache.delete(climaCache.keys().next().value); return { corpo, fonte }; };
  let erro = '';
  try { const r = await fetch(u, { signal: AbortSignal.timeout(12000) }); if (r.ok) return guarda(await r.text(), 'open-meteo'); erro = 'open-meteo respondeu ' + r.status; }
  catch (e) { erro = 'open-meteo: ' + e.message; }
  if (/\/v1\/forecast\?/.test(u)) { try { return guarda(await metNo(u), 'MET Norway'); } catch (e) { erro += '; ' + e.message; } }
  if (c && Date.now() - c.t < 6 * 3600e3) return { corpo: c.corpo, fonte: c.fonte, antigo: true };
  throw new Error(erro);
}

const TOOLS = { clima_http, modo_foco: a => foco_iniciar({ ciclos: 1, ...a }), parar_foco: () => foco_parar(), foco_iniciar, foco_parar, foco_pular, foco_pausar, foco_status, prancheta_acao, prancheta_config, pausa_ok, pausa_adiar, pausa_config };
module.exports = { TOOLS, start, stop, setHooks, estado, emFoco, adiavel, calar, calavel, marcarCopiaNova, _t: { detectar, checarPausa, tickFoco, get foco() { return foco; }, set ativoMin(v) { ativoMin = v; }, lerClip, setSugestao: s => { sugestao = s && { ...s, t: Date.now() }; } } };

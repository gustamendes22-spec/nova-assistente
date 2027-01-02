// v1.7 — Diário de atividade (só programa + título da janela, local), rotinas automáticas e sugestões.
// Nada sai do computador. Arquivos em userData/atividade/AAAA-MM-DD.jsonl (guardados por 30 dias).
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const tools = require('./tools');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const IS_WIN = process.platform === 'win32';
const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let DIR = null;
function dir() {
  if (DIR) return DIR;
  DIR = path.join(electron && electron.app ? electron.app.getPath('userData') : os.tmpdir(), 'atividade');
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (_) {}
  return DIR;
}
function setDir(d) { DIR = d; try { fs.mkdirSync(DIR, { recursive: true }); } catch (_) {} }

const DEFAULT_EXCL = ['keepass', '1password', 'bitwarden', 'lastpass', 'senha', 'password', 'inprivate', 'anonima', 'anônima', 'incognito', 'banco', 'itau', 'bradesco', 'nubank', 'santander', 'caixa', 'banco do brasil', 'inter', 'c6 bank', 'picpay', 'mercado pago', 'gov.br'];
function A() { const c = cfg(); c.atividade ||= { ligado: true, excluir: [], pausado_ate: 0 }; return c.atividade; }
const SAFE = new Set(['abrir_programa', 'abrir_site', 'abrir', 'spotify_tocar', 'spotify_abrir', 'controlar_midia', 'spotify_controle', 'noticias', 'listar_tarefas', 'cotacao', 'falar', 'criar_timer', 'modo_foco', 'despertar', 'mostrar_no_explorador', 'status_pc', 'obter_clima']);

/* ---------------- coleta ---------------- */
let current = null, lastWrite = 0, firstOfDay = {}, foraDaNova = null;
function isExcluded(p, w) { const t = norm(p + ' ' + w); return DEFAULT_EXCL.concat(A().excluir || []).some(x => x && t.includes(norm(x))); }
// título da janela do Spotify visto pelo PowerShell que já fica aberto (null = Spotify fechado); serve à consulta leve de música
let musica = null;
const musicaRecente = () => musica;
function record(sample) {
  if (sample && 'sp' in sample) musica = { titulo: sample.sp == null ? null : String(sample.sp), t: Date.now() };
  const a = A();
  if (a.ligado === false || Date.now() < (a.pausado_ate || 0)) { current = null; return; }
  let { p, w, idle } = sample;
  if (!p) return;
  p = String(p).replace(/\.exe$/i, '');
  const priv = isExcluded(p, w);
  current = { p, w: priv ? '(privado)' : String(w || '').slice(0, 140), idle: idle | 0, t: Date.now() };
  // o que ele estava usando antes de falar com a NOVA (para o "contexto vivo": a janela da NOVA em si não conta)
  if (!/nova/i.test(p) && !/^nova\b|nova — assistente/i.test(String(w || ''))) foraDaNova = { ...current };
  if (current.idle > 300) return; // ausente: não conta
  const k = dayKey();
  if (!firstOfDay[k] && new Date().getHours() >= 5) { firstOfDay[k] = true; onFirstActivity(); }
  if (Date.now() - lastWrite < 55000) return;
  lastWrite = Date.now();
  try { fs.appendFileSync(path.join(dir(), k + '.jsonl'), JSON.stringify({ t: Date.now(), p: current.p, w: current.w }) + '\n'); } catch (_) {}
}
function noteTool(name, args) {
  if (/^(tecnico_|placa_|navegador_ao_vivo|mensagens_|comunicacoes_(pendentes_ia|listar|ver|acoes)|oficina_|estudo_(?:inicio|ver|prova_ver)$|vitrine_site_|pedido_estado|pedido_falando|pesquisa_lista_status|ui_|entalhe_|eventos|habilidades_listar|vigias_listar|atividade_buscar|seg_|musica_atual|atividade_agora|buscar_na_web|saude|listar_|ver_tela|memoria_|claude_status|spotify_tocando|spotify_status|pesquisas_status|diario_|clip_)/.test(name)) return;
  const a = A(); if (a.ligado === false || Date.now() < (a.pausado_ate || 0)) return;
  const x = args || {};
  const arg = x.nome || x.url || x.caminho || x.o_que && (x.o_que + (x.busca ? ':' + x.busca : '')) || x.acao || '';
  try { fs.appendFileSync(path.join(dir(), dayKey() + '.jsonl'), JSON.stringify({ t: Date.now(), tool: name, a: String(arg).slice(0, 120), args: SAFE.has(name) ? x : undefined }) + '\n'); } catch (_) {}
}
function readDay(k) {
  try { return fs.readFileSync(path.join(dir(), k + '.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean); } catch (_) { return []; }
}
function cleanup() {
  try { const lim = Date.now() - 30 * 864e5; for (const f of fs.readdirSync(dir())) { const d = Date.parse(f.slice(0, 10)); if (d && d < lim) fs.unlinkSync(path.join(dir(), f)); } } catch (_) {}
}

const PS = `Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class NovaAct { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
 [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cbSize; public uint dwTime; }
 [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LII p);
 public static uint Idle(){ var l=new LII(); l.cbSize=(uint)Marshal.SizeOf(l); GetLastInputInfo(ref l); return ((uint)Environment.TickCount - l.dwTime)/1000; } }
'@
[Console]::OutputEncoding=[Text.Encoding]::UTF8
while($true){ try{ $h=[NovaAct]::GetForegroundWindow(); $s=New-Object Text.StringBuilder 512; [void][NovaAct]::GetWindowText($h,$s,512); $pid2=0; [void][NovaAct]::GetWindowThreadProcessId($h,[ref]$pid2)
 $p=''; try{ $p=(Get-Process -Id $pid2 -ErrorAction Stop).ProcessName }catch{}
 $sp=$null; try{ $g=@(Get-Process -Name Spotify -ErrorAction Stop); $sp=[string](($g | Where-Object { $_.MainWindowTitle } | Select-Object -First 1).MainWindowTitle) }catch{}
 @{p=$p; w=$s.ToString(); idle=[NovaAct]::Idle(); sp=$sp} | ConvertTo-Json -Compress }catch{}; Start-Sleep -Seconds 20 }`;
let child = null;
function start() {
  cleanup();
  if (!IS_WIN || child) return;
  child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true });
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', d => { buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop(); for (const l of ls) { try { record(JSON.parse(l)); } catch (_) {} } });
  child.on('exit', () => { child = null; setTimeout(start, 30000); });
  child.on('error', () => {});
  setInterval(checkRoutines, 30000);
}
function stop() { try { child && child.kill(); } catch (_) {} child = null; }

/* ---------------- resumo ---------------- */
function resolveDay(dia) {
  if (!dia || dia === 'hoje') return dayKey();
  if (dia === 'ontem') return dayKey(new Date(Date.now() - 864e5));
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : dayKey();
}
const PRETTY = { msedge: 'Edge', chrome: 'Chrome', firefox: 'Firefox', code: 'VS Code', explorer: 'Explorador de Arquivos', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', spotify: 'Spotify', whatsapp: 'WhatsApp', discord: 'Discord', teams: 'Teams', 'ms-teams': 'Teams', devenv: 'Visual Studio', windowsterminal: 'Terminal', powershell: 'PowerShell', notepad: 'Bloco de Notas' };
const pretty = p => PRETTY[norm(p)] || p;
function summarize(rows) {
  const apps = {}, titles = {}, toolsUsed = {};
  let first = null, last = null;
  for (const r of rows) {
    if (r.tool) { const k = r.tool + (r.a ? ' ' + r.a : ''); toolsUsed[k] = (toolsUsed[k] || 0) + 1; continue; }
    if (!r.p || /^(lockapp|searchhost|shellexperiencehost|startmenuexperiencehost)$/i.test(r.p)) continue;
    first ??= r.t; last = r.t;
    const app = pretty(r.p); apps[app] = (apps[app] || 0) + 1;
    if (r.w && r.w !== '(privado)') { const k = app + ' — ' + r.w.replace(/\s+[-–—|]\s+(Microsoft Edge|Google Chrome|Visual Studio Code|Mozilla Firefox)$/i, '').slice(0, 90); titles[k] = (titles[k] || 0) + 1; }
  }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
  const hm = t => t ? new Date(t).toTimeString().slice(0, 5) : null;
  return {
    inicio: hm(first), fim: hm(last), minutos_ativos: Object.values(apps).reduce((a, b) => a + b, 0),
    programas: top(apps).slice(0, 10).map(([k, v]) => ({ programa: k, minutos: v })),
    principais_janelas: top(titles).slice(0, 12).map(([k, v]) => ({ janela: k, minutos: v })),
    pedidos_a_nova: top(toolsUsed).slice(0, 10).map(([k, v]) => ({ acao: k, vezes: v })),
  };
}
async function atividade_resumo({ dia } = {}) {
  const k = resolveDay(dia);
  const a = A();
  return { dia: k, ligado: a.ligado !== false, pausado: Date.now() < (a.pausado_ate || 0), ...summarize(readDay(k)) };
}
/* ---------------- linha do tempo: "o que eu estava fazendo ontem às 15h?", "qual site sobre X eu abri?" ---------------- */
const DIAS_SEM = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
function resolveDia2(dia) {
  const n = norm(dia || '');
  if (!n || n === 'hoje') return dayKey();
  if (n === 'ontem') return dayKey(new Date(Date.now() - 864e5));
  if (n === 'anteontem') return dayKey(new Date(Date.now() - 2 * 864e5));
  if (/^\d{4}-\d{2}-\d{2}$/.test(n)) return n;
  let m = n.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (m) { const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : new Date().getFullYear(); return `${y}-${pad(+m[2])}-${pad(+m[1])}`; }
  const i = DIAS_SEM.findIndex(d => n.startsWith(d));   // "segunda" = a última segunda-feira (hoje não conta)
  if (i >= 0) { const d = new Date(); do d.setDate(d.getDate() - 1); while (d.getDay() !== i); return dayKey(d); }
  return dayKey();
}
const hhmm = t => new Date(t).toTimeString().slice(0, 5);
const minutosDe = h => { const m = String(h || '').match(/^(\d{1,2})(?::|h)?(\d{2})?$/); return m ? Math.min(1439, +m[1] * 60 + (+m[2] || 0)) : null; };
const limpaTitulo = w => String(w || '').replace(/\s+[-–—|]\s+(Microsoft Edge|Google Chrome|Visual Studio Code|Mozilla Firefox|Pessoal - Microsoft.*)$/i, '');
// junta amostras seguidas da mesma janela num trecho (início–fim)
function trechos(rows) {
  const out = [];
  for (const r of rows) {
    if (!r.p || /^(lockapp|searchhost|shellexperiencehost|startmenuexperiencehost)$/i.test(r.p)) continue;
    const app = pretty(String(r.p).replace(/\.exe$/i, '')), w = r.w === '(privado)' ? '(privado)' : limpaTitulo(r.w).slice(0, 110);
    const u = out[out.length - 1];
    if (u && u.programa === app && u.janela === w && r.t - u._fim < 3 * 60000) { u._fim = r.t; continue; }
    out.push({ programa: app, janela: w, _ini: r.t, _fim: r.t });
  }
  return out.map(x => ({ inicio: hhmm(x._ini), fim: hhmm(x._fim + 60000), minutos: Math.max(1, Math.round((x._fim - x._ini) / 60000) + 1), programa: x.programa, janela: x.janela }));
}
async function atividade_buscar({ texto, dia, de, ate, dias = 7, quantidade = 15 } = {}) {
  const lim = Math.max(1, Math.min(40, +quantidade || 15));
  const termos = norm(texto || '').split(/\s+/).filter(w => w.length > 1);
  // com texto e sem dia: procura nos últimos N dias (até 30, o tempo que o diário guarda)
  const chaves = dia || !termos.length ? [resolveDia2(dia)] : Array.from({ length: Math.max(1, Math.min(30, +dias || 7)) }, (_, i) => dayKey(new Date(Date.now() - i * 864e5)));
  let m0 = minutosDe(de), m1 = minutosDe(ate);
  if (m0 != null && m1 == null) { m1 = Math.min(1439, m0 + 59); }      // "às 15h" = das 15:00 às 15:59
  const res = [];
  for (const k of chaves) {
    let rows = readDay(k).filter(r => !r.tool);
    if (m0 != null) rows = rows.filter(r => { const d = new Date(r.t), mm = d.getHours() * 60 + d.getMinutes(); return mm >= m0 && mm <= m1; });
    let tr = trechos(rows);
    if (termos.length) tr = tr.filter(t => { const h = norm(t.programa + ' ' + t.janela); return termos.every(w => h.includes(w)); });
    tr.forEach(t => res.push({ dia: k, ...t }));
  }
  // mais recentes primeiro quando é busca por texto; em ordem do dia quando é por horário
  if (termos.length) res.sort((a, b) => (b.dia + b.inicio).localeCompare(a.dia + a.inicio));
  const a = A();
  return {
    dias_pesquisados: chaves.length === 1 ? chaves[0] : `${chaves[chaves.length - 1]} a ${chaves[0]}`,
    periodo: m0 != null ? `${pad(Math.floor(m0 / 60))}:${pad(m0 % 60)}–${pad(Math.floor(m1 / 60))}:${pad(m1 % 60)}` : undefined,
    encontrados: res.length, trechos: res.slice(0, lim),
    aviso: a.ligado === false ? 'O diário de atividade está desligado.' : (!res.length ? 'Nada registrado nesse período/busca (o diário guarda só programa e título da janela, por 30 dias).' : undefined),
  };
}
function ultimaForaDaNova() { return foraDaNova && Date.now() - foraDaNova.t < 30 * 60000 ? { programa: pretty(foraDaNova.p), janela: foraDaNova.w, ha_min: Math.round((Date.now() - foraDaNova.t) / 60000) } : null; }
async function atividade_agora() {
  if (!current || Date.now() - current.t > 90000) return { programa: null };
  return { programa: pretty(current.p), janela: current.w, ausente_ha_s: current.idle };
}
async function atividade_pausar({ minutos = 60 } = {}) { A().pausado_ate = Date.now() + Math.max(1, Math.min(24 * 60, +minutos || 60)) * 60000; save(); return { pausado_ate: new Date(A().pausado_ate).toLocaleTimeString('pt-BR').slice(0, 5) }; }
async function atividade_retomar() { A().pausado_ate = 0; A().ligado = true; save(); return { retomado: true }; }
async function atividade_config({ ligado, excluir_adicionar, excluir_remover } = {}) {
  const a = A();
  if (typeof ligado === 'boolean') a.ligado = ligado;
  if (excluir_adicionar) a.excluir = [...new Set([...(a.excluir || []), String(excluir_adicionar).trim()])];
  if (excluir_remover) a.excluir = (a.excluir || []).filter(x => norm(x) !== norm(excluir_remover));
  save(); return { ligado: a.ligado !== false, excluir: a.excluir, sempre_excluidos: DEFAULT_EXCL };
}
async function atividade_apagar() { let n = 0; try { for (const f of fs.readdirSync(dir())) { fs.unlinkSync(path.join(dir(), f)); n++; } } catch (_) {} current = null; return { arquivos_apagados: n }; }

/* ---------------- detector de rotinas ---------------- */
function lastDays(n) { const out = []; for (let i = 1; i <= n; i++) { const k = dayKey(new Date(Date.now() - i * 864e5)); const rows = readDay(k); if (rows.length) out.push({ k, rows, wd: new Date(k + 'T12:00').getDay() }); } return out; }
function analyze(days) {
  const sug = [];
  if (days.length < 3) return { dias_analisados: days.length, sugestoes: [], aviso: 'Ainda estou aprendendo: preciso de pelo menos 3 dias de uso.' };
  // 1) programas abertos logo no começo do dia
  const morning = {};
  for (const d of days) {
    const acts = d.rows.filter(r => r.p && !r.tool);
    if (!acts.length) continue;
    const t0 = acts[0].t, seen = new Set();
    for (const r of acts) { if (r.t - t0 > 40 * 60000) break; const k = norm(r.p); if (/^(explorer|lockapp|searchhost|nova|electron|shellexperiencehost|applicationframehost|startmenuexperiencehost)$/.test(k) || seen.has(k)) continue; seen.add(k); (morning[k] ||= { p: r.p, n: 0 }).n++; }
  }
  const mApps = Object.values(morning).filter(x => x.n >= Math.max(3, Math.ceil(days.length * 0.6))).sort((a, b) => b.n - a.n).slice(0, 4);
  if (mApps.length >= 2) sug.push({ id: 'manha:' + mApps.map(x => norm(x.p)).sort().join('+'), tipo: 'inicio_do_dia', descricao: `Todo dia, logo que você começa, abre ${mApps.map(x => pretty(x.p)).join(', ')}.`, quando: { tipo: 'inicio_do_dia' }, acoes: mApps.map(x => ({ tool: 'abrir_programa', args: { nome: pretty(x.p) } })), confianca: Math.round(100 * Math.min(...mApps.map(x => x.n)) / days.length) });
  // 2) pedidos repetidos à NOVA perto do mesmo horário
  const rep = {};
  for (const d of days) {
    const seen = new Set();
    for (const r of d.rows) {
      if (!r.tool || !SAFE.has(r.tool) || !r.args) continue;
      const k = r.tool + '|' + JSON.stringify(r.args); if (seen.has(k)) continue; seen.add(k);
      (rep[k] ||= { tool: r.tool, args: r.args, a: r.a, horas: [], dias: [] });
      const dt = new Date(r.t); rep[k].horas.push(dt.getHours() * 60 + dt.getMinutes()); rep[k].dias.push(d.wd);
    }
  }
  for (const [k, v] of Object.entries(rep)) {
    if (v.horas.length < 3) continue;
    const s = v.horas.slice().sort((a, b) => a - b), med = s[Math.floor(s.length / 2)];
    const near = v.horas.filter(h => Math.abs(h - med) <= 45).length;
    if (near < 3 || near / days.length < 0.4) continue;
    const hh = `${pad(Math.floor(med / 60))}:${pad(Math.round(med % 60 / 5) * 5 % 60)}`;
    const uteis = v.dias.every(w => w >= 1 && w <= 5);
    sug.push({ id: 'hora:' + k + '@' + hh.slice(0, 2), tipo: 'horario', descricao: `Por volta das ${hh}${uteis ? ' em dias úteis' : ''} você costuma me pedir: ${v.tool.replace(/_/g, ' ')} ${v.a || ''}.`.trim(), quando: { tipo: 'horario', hora: hh, dias: uteis ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6] }, acoes: [{ tool: v.tool, args: v.args }], confianca: Math.round(100 * near / days.length) });
  }
  return { dias_analisados: days.length, sugestoes: sug };
}
async function rotinas_analisar({ incluir_ja_mostradas = false } = {}) {
  const r = analyze(lastDays(14));
  const c = cfg(); const shown = new Set(c.sugestoesVistas || []); const have = new Set((c.rotinas || []).map(x => x.origem).filter(Boolean));
  r.sugestoes = r.sugestoes.filter(s => !have.has(s.id) && (incluir_ja_mostradas || !shown.has(s.id)));
  return r;
}
async function sugestao_vista({ id }) { const c = cfg(); c.sugestoesVistas = [...new Set([...(c.sugestoesVistas || []), String(id)])].slice(-200); save(); return { ok: true }; }

/* ---------------- rotinas salvas ---------------- */
const R = () => (cfg().rotinas ||= []);
async function rotina_criar({ nome, quando, acoes, origem, semSubstituir }) {
  nome = String(nome || '').trim().slice(0, 80) || 'Rotina';
  if (!quando || !['horario', 'inicio_do_dia', 'comando'].includes(quando.tipo)) throw new Error('Diga quando: horario (com hora HH:MM), inicio_do_dia ou comando (com a frase).');
  if (quando.tipo === 'horario' && !/^\d{1,2}:\d{2}$/.test(quando.hora || '')) throw new Error('Hora inválida (use HH:MM).');
  if (quando.tipo === 'comando' && !String(quando.frase || '').trim()) throw new Error('Diga a frase que dispara a rotina.');
  acoes = (Array.isArray(acoes) ? acoes : []).slice(0, 10).map(a => ({ tool: String(a.tool || a.ferramenta || ''), args: a.args || a.argumentos || {} }));
  if (!acoes.length) throw new Error('A rotina precisa de pelo menos uma ação.');
  const bad = acoes.filter(a => !SAFE.has(a.tool));
  if (bad.length) throw new Error(`Por segurança, rotinas automáticas só podem: ${[...SAFE].join(', ')}. Não permitido: ${bad.map(b => b.tool).join(', ')}.`);
  const r = { id: crypto.randomBytes(3).toString('hex'), nome, quando: { tipo: quando.tipo, hora: quando.hora ? quando.hora.padStart(5, '0') : undefined, dias: Array.isArray(quando.dias) && quando.dias.length ? quando.dias.map(Number) : undefined, frase: quando.frase || undefined }, acoes, ativa: true, origem: origem || undefined, criada: new Date().toISOString() };
  const old = R().find(x => norm(x.nome) === norm(nome));
  if (semSubstituir && (old || (quando.tipo === 'comando' && R().some(x => norm(x.quando?.frase) === norm(quando.frase)))))
    throw new Error('Este nome ou frase já está em uso. Escolha outro.');
  if (old) { r.id = old.id; cfg().rotinas = R().map(x => x === old ? r : x); } else R().push(r);
  save();
  return { criada: r, substituiu: !!old };
}
async function rotinas_listar() { return { rotinas: R() }; }
function findR(a) { return R().find(r => r.id === a.id) || R().find(r => norm(r.nome) === norm(a.nome)) || R().find(r => a.nome && norm(r.nome).includes(norm(a.nome))); }
async function rotina_apagar(a) { const r = findR(a); if (!r) throw new Error('Rotina não encontrada.'); cfg().rotinas = R().filter(x => x !== r); save(); return { apagada: r.nome }; }
async function rotina_ativar(a) { const r = findR(a); if (!r) throw new Error('Rotina não encontrada.'); r.ativa = a.ativa !== false; save(); return { nome: r.nome, ativa: r.ativa }; }
let fire = () => {};
function setFire(f) { fire = f; }
async function rotina_executar(a) { const r = findR(a); if (!r) throw new Error('Rotina não encontrada.'); fire(r, 'manual'); return { executando: r.nome, acoes: r.acoes.length }; }
const firedKey = {};
function checkRoutines() {
  const d = new Date(), hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`, k = dayKey(d);
  for (const r of R()) {
    if (!r.ativa || r.quando.tipo !== 'horario' || r.quando.hora !== hm) continue;
    if (r.quando.dias && !r.quando.dias.includes(d.getDay())) continue;
    const fk = r.id + k + hm; if (firedKey[fk]) continue; firedKey[fk] = 1;
    fire(r, 'horario');
  }
}
function onFirstActivity() { for (const r of R()) if (r.ativa && r.quando.tipo === 'inicio_do_dia' && (!r.quando.dias || r.quando.dias.includes(new Date().getDay()))) fire(r, 'inicio_do_dia'); }
function routineForPhrase(text) { const n = norm(text).replace(/[?.!,]/g, ''); return R().find(r => r.ativa && r.quando.tipo === 'comando' && n === norm(r.quando.frase).replace(/[?.!,]/g, '')); }
async function rotina_por_frase({ texto }) { const r = routineForPhrase(texto); return r ? { rotina: r } : { rotina: null }; }

const TOOLS = { atividade_resumo, atividade_buscar, atividade_agora, atividade_pausar, atividade_retomar, atividade_config, atividade_apagar, rotinas_analisar, sugestao_vista, rotina_criar, rotinas_listar, rotina_apagar, rotina_ativar, rotina_executar, rotina_por_frase };
module.exports = { privada: isExcluded, musicaRecente, ultimaForaDaNova, TOOLS, start, stop, noteTool, record, setFire, setDir, analyze, summarize, SAFE, _t: { checkRoutines, onFirstActivity, dayKey, trechos, resolveDia2 } };

// NOVA — CONTADOR DE USO DA IA.
// Observa (sem mudar nada) as respostas do Groq e do Gemini que passam pelo programa e anota, por dia e por modelo:
// pedidos, tokens de entrada/saída, segundos de áudio transcritos, quantas vezes bateu no limite (HTTP 429) e erros.
// Serve para decidir com dados se um dia vale pagar: mostra quanto custaria o mesmo uso em cada opção paga.
// Nada é enviado para fora; fica em userData/ia-uso.json (90 dias). O modo Live (voz direto do Google) não passa por aqui.
const fs = require('fs');
const path = require('path');
const os = require('os');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
let ARQ = null;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'ia-uso.json');
function setArquivo(f) { ARQ = f; dados = null; }

let dados = null, salvarT = null;
function ler() {
  if (dados) return dados;
  try { dados = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); } catch (_) { dados = {}; }
  if (!dados.dias || typeof dados.dias !== 'object') dados.dias = {};
  return dados;
}
function salvar() {
  clearTimeout(salvarT);
  salvarT = setTimeout(() => {
    try {
      const d = ler(), lim = diaDe(new Date(Date.now() - 90 * 864e5));
      for (const k of Object.keys(d.dias)) if (k < lim) delete d.dias[k];
      fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); fs.writeFileSync(arquivo(), JSON.stringify(d));
    } catch (_) {}
  }, 1500);
  if (salvarT.unref) salvarT.unref();
}
const pad = n => String(n).padStart(2, '0');
const diaDe = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// anota um uso (exportado para os testes e para quem quiser registrar à mão)
function anotar({ provedor, modelo = '?', entrada = 0, saida = 0, audio_seg = 0, status = 200, quando = new Date() }) {
  const d = ler(), dia = (d.dias[diaDe(quando)] ||= {});
  const k = `${provedor}|${String(modelo).replace(/^models\//, '').slice(0, 60)}`;
  const m = (dia[k] ||= { pedidos: 0, entrada: 0, saida: 0, audio_seg: 0, limite: 0, erros: 0 });
  m.pedidos++;
  m.entrada += Math.max(0, +entrada || 0); m.saida += Math.max(0, +saida || 0); m.audio_seg += Math.max(0, +audio_seg || 0);
  if (status === 429) m.limite++; else if (status >= 400) m.erros++;
  salvar();
}

/* ---------- observar o fetch do processo principal ---------- */
function modeloGemini(u) { const m = String(u).match(/models\/([^:/?]+)/); return m ? m[1] : '?'; }
// Central de Controle: começo e fim de cada chamada real (só observa; erro aqui nunca atrapalha a chamada)
const atv = () => { try { return require('./ai-activity'); } catch (_) { return null; } };
function inicioAtividade(url, corpo) {
  try {
    const u = new URL(url), a = atv(); if (!a) return null;
    let modelo = null; try { modelo = typeof corpo === 'string' ? JSON.parse(corpo).model : (corpo && typeof corpo.get === 'function' ? corpo.get('model') : null); } catch (_) {}
    if (u.hostname === 'api.groq.com') { if (/\/models$/.test(u.pathname)) return null; return a.provedorInicio({ provedor: 'groq', modelo: modelo || (/\/audio\//.test(url) ? 'whisper' : null) }); }
    if (u.hostname === 'openrouter.ai') { if (!/\/chat\/completions$/.test(u.pathname)) return null; return a.provedorInicio({ provedor: 'openrouter', modelo }); }
    if (u.hostname === 'generativelanguage.googleapis.com') { if (!/:(generateContent|streamGenerateContent|embedContent|batchEmbedContents)/.test(url)) return null; return a.provedorInicio({ provedor: 'gemini', modelo: modeloGemini(url), leve: /embed/i.test(url) }); }
  } catch (_) {}
  return null;
}
function fimAtividade(tk, x) { if (!tk) return; try { atv().provedorFim(tk, x); } catch (_) {} }
const msgErro = j => { try { const e = j && (j.error || (Array.isArray(j) && j[0] && j[0].error)); return e ? String(e.message || e).slice(0, 160) : undefined; } catch (_) { return undefined; } };
async function lerResposta(url, corpoPedido, r, tk) {
  try {
    const host = new URL(url).hostname;
    if (host === 'api.groq.com') {
      if (/\/models$/.test(new URL(url).pathname)) return;
      let pedido = {}; try { pedido = typeof corpoPedido === 'string' ? JSON.parse(corpoPedido) : {}; } catch (_) {}
      const audio = /\/audio\//.test(url);
      let j = {}; try { j = await r.clone().json(); } catch (_) {}
      const u = j.usage || (j.x_groq && j.x_groq.usage) || {};
      let modelo = j.model || pedido.model;
      if (!modelo && corpoPedido && typeof corpoPedido.get === 'function') { try { modelo = corpoPedido.get('model'); } catch (_) {} }
      anotar({ provedor: 'groq', modelo: modelo || (audio ? 'whisper' : '?'), entrada: u.prompt_tokens, saida: u.completion_tokens, audio_seg: audio ? (+j.duration || 0) : 0, status: r.status });
      fimAtividade(tk, { status: r.status, entrada: u.prompt_tokens, saida: u.completion_tokens, modelo, erro: r.ok ? undefined : msgErro(j) });
    } else if (host === 'openrouter.ai') {
      if (!/\/chat\/completions$/.test(new URL(url).pathname)) return;
      let pedido = {}; try { pedido = typeof corpoPedido === 'string' ? JSON.parse(corpoPedido) : {}; } catch (_) {}
      let j = {}; try { j = await r.clone().json(); } catch (_) {}
      const u = j.usage || {};
      anotar({ provedor: 'openrouter', modelo: j.model || pedido.model || '?', entrada: u.prompt_tokens, saida: u.completion_tokens, status: r.status });
      fimAtividade(tk, { status: r.status, entrada: u.prompt_tokens, saida: u.completion_tokens, modelo: j.model || pedido.model, erro: r.ok ? undefined : msgErro(j) });
    } else if (host === 'generativelanguage.googleapis.com') {
      if (!/:(generateContent|streamGenerateContent|embedContent|batchEmbedContents)/.test(url)) return;
      let j = {}; try { j = await r.clone().json(); } catch (_) {}
      const u = j.usageMetadata || {};
      anotar({ provedor: 'gemini', modelo: modeloGemini(url), entrada: u.promptTokenCount, saida: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), status: r.status });
      fimAtividade(tk, { status: r.status, entrada: u.promptTokenCount, saida: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), erro: r.ok ? undefined : msgErro(j) });
    }
  } catch (_) {}
  fimAtividade(tk, { status: r && r.status || 0 });   // se algo acima falhou: fecha a chamada mesmo assim (no-op se já fechou)
}
let instalado = false;
function instalar() {
  if (instalado || typeof globalThis.fetch !== 'function') return;
  instalado = true;
  const orig = globalThis.fetch;
  globalThis.fetch = async function (input, init = {}) {
    const url = typeof input === 'string' ? input : (input && (input.href || input.url)) || '';
    const ia = /^https:\/\/(api\.groq\.com|generativelanguage\.googleapis\.com|openrouter\.ai)\//.test(url);
    const tk = ia ? inicioAtividade(url, init && init.body) : null;
    let r;
    try { r = await orig.call(this, input, init); }
    catch (e) { fimAtividade(tk, { status: 0, erro: e && e.message }); throw e; }
    if (ia) lerResposta(url, init && init.body, r, tk);
    return r;
  };
}

/* ---------- quanto custaria (preços por 1 milhão de tokens, em US$; conferidos em 01/12/2026) ---------- */
const PRECOS = {
  conferido: '01/12/2026',
  opcoes: [
    { nome: 'Groq pago (Developer) — gpt-oss-120b', entrada: 0.15, saida: 0.60, audio_hora: 0.04 },
    { nome: 'Gemini Flash pago (preço a partir de jan/2027)', entrada: 0.75, saida: 3.75, audio_hora: 0 },
    { nome: 'Claude Haiku 5.5', entrada: 0.10, saida: 0.50, audio_hora: 0 },
  ],
};
const DOLAR = 5.4;   // só para dar uma ideia em reais
function somar(dias) {
  const t = { pedidos: 0, entrada: 0, saida: 0, audio_seg: 0, limite: 0, erros: 0 }, por = {};
  for (const dia of dias) for (const [k, m] of Object.entries(dia || {})) {
    const p = (por[k] ||= { pedidos: 0, entrada: 0, saida: 0, audio_seg: 0, limite: 0, erros: 0 });
    for (const c of Object.keys(t)) { t[c] += m[c] || 0; p[c] += m[c] || 0; }
  }
  return { t, por };
}
function custo(t) {
  return PRECOS.opcoes.map(o => {
    const usd = t.entrada / 1e6 * o.entrada + t.saida / 1e6 * o.saida + t.audio_seg / 3600 * (o.audio_hora || 0);
    return { opcao: o.nome, dolares: +usd.toFixed(4), reais_aprox: +(usd * DOLAR).toFixed(2) };
  });
}
async function ia_uso({ dias = 30 } = {}) {
  const d = ler(), hoje = diaDe(), mes = hoje.slice(0, 7);
  const lista = Object.keys(d.dias).sort();
  const nHoje = somar([d.dias[hoje]]), nMes = somar(lista.filter(k => k.startsWith(mes)).map(k => d.dias[k]));
  const n = Math.max(1, Math.min(90, +dias || 30)), desde = diaDe(new Date(Date.now() - (n - 1) * 864e5));
  const ultimos = lista.filter(k => k >= desde);
  // todos os dias do período, inclusive os sem uso (o gráfico mostra a linha do tempo inteira)
  const porDia = [];
  for (let i = n - 1; i >= 0; i--) { const k = diaDe(new Date(Date.now() - i * 864e5)); const s = somar([d.dias[k]]).t; porDia.push({ dia: k, pedidos: s.pedidos, tokens: s.entrada + s.saida, limite: s.limite }); }
  const diasComUso = porDia.filter(x => x.pedidos).length || 1;
  const nPer = somar(ultimos.map(k => d.dias[k]));
  const mediaMes = { entrada: nPer.t.entrada / diasComUso * 30, saida: nPer.t.saida / diasComUso * 30, audio_seg: nPer.t.audio_seg / diasComUso * 30 };
  const fmt = s => ({ pedidos: s.t.pedidos, tokens_entrada: s.t.entrada, tokens_saida: s.t.saida, audio_min: +(s.t.audio_seg / 60).toFixed(1), vezes_no_limite: s.t.limite, erros: s.t.erros,
    por_modelo: Object.entries(s.por).sort((a, b) => (b[1].entrada + b[1].saida) - (a[1].entrada + a[1].saida)).slice(0, 8).map(([k, v]) => ({ modelo: k.replace('|', ' · '), pedidos: v.pedidos, tokens: v.entrada + v.saida, limite: v.limite })) });
  return {
    hoje: fmt(nHoje), mes: fmt(nMes), por_dia: porDia,
    custo_hoje_se_fosse_pago: custo(nHoje.t), custo_do_mes_se_fosse_pago: custo(nMes.t),
    estimativa_mes_cheio: custo(mediaMes), precos_conferidos_em: PRECOS.conferido,
    observacao: 'Você usa as cotas grátis: hoje o custo real é R$ 0. Os valores são quanto o mesmo uso custaria num plano pago (estimativa; o modo Live de voz não entra na conta).',
  };
}

module.exports = { instalar, anotar, setArquivo, TOOLS: { ia_uso }, _t: { lerResposta, custo, PRECOS, inicioAtividade } };

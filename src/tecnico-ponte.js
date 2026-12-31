/* NOVA — PONTE DO TÉCNICO: atender um computador fora da rede. A ponte é um programinha Node na hospedagem do Gustavo (repositório à parte, privado).
   A NOVA abre UMA conexão para fora (WebSocket) e recebe por ela os pedidos que o programinha do cliente faz na ponte; quem responde é o mesmo `receber` da rede local.
   O que passa por lá é o pacote já cifrado com o código da tela do cliente. A ponte não guarda nada, e sem link aberto a NOVA nem se conecta. */
'use strict';
const crypto = require('crypto'), { EventEmitter } = require('events'), tools = require('./tools');
const ALF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', VALE = 30 * 60e3, ERROS = 5, PEDACO = 600000, cofre = () => require('./cofre')._t, txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const dep = { programa: null, pacote: null, WS: null, oi: 30e3, espera: [1, 2, 4, 8, 15, 30], loja: () => { try { return require('./montador').dados().config.loja; } catch (_) { return ''; } } };
const cfg = () => { const c = tools.getConfig(); c.tecnico ||= {}; return c.tecnico.ponte ||= {}; }, chave = () => cofre().decifra(cfg().chave), links = new Map(), vivos = new Map();   // link → { ate, cliente, erros, abriu, chamou, preso }
const st = { ws: null, on: false, indo: null, tenta: 0, erro: '', conta: null, teto: false, t: null, oiT: null, visto: 0, partes: new Map(), seq: 0 };
const dormeAte = ms => new Promise(r => { const t = setTimeout(r, ms); t.unref?.(); });
function endereco(u) { let x; try { x = new URL(/^\w+:\/\//.test(u) ? u : 'https://' + u); } catch (_) { x = null; } if (!x || x.username || !(x.protocol === 'https:' || x.protocol === 'http:' && x.hostname === '127.0.0.1')) throw new Error('Esse endereço não serve. Ele começa com https e aparece na página da ponte, na sua hospedagem.'); return x.origin; }
const pronta = () => !!(cfg().url && chave()), assina = k => { const h = Date.now(), s = crypto.randomBytes(16).toString('hex'); return `v1.${h}.${s}.${crypto.createHmac('sha256', k).update(`nova-ponte|${h}|${s}`).digest('hex')}`; };
function manda(o) { const w = st.ws; if (!w || w.readyState !== 1) return false; const s = JSON.stringify(o); if (s.length <= PEDACO) { w.send(s); return true; } const id = 'n' + ++st.seq, n = Math.ceil(s.length / PEDACO); for (let i = 0; i < n; i++) w.send(`P${id}|${i}|${n}|${s.slice(i * PEDACO, (i + 1) * PEDACO)}`); return true; }
const contaLinks = () => manda({ t: 'links', l: [...links].filter(([, l]) => l.ate > Date.now()).map(([k, l]) => [k, l.ate]) });
async function porque() {                                             // a conexão foi recusada: o endereço responde? a chave confere?
  let r; try { r = await fetch(cfg().url + '/nova', { signal: AbortSignal.timeout(10000) }); } catch (_) { return 'Não achei a ponte nesse endereço. Confira o endereço e a internet deste computador.'; }
  const j = await r.json().catch(() => ({})); if (r.status === 429 || r.status >= 500) return 'A ponte está fora do ar agora. Veja na sua hospedagem se ela está ligada.'; if (j.erro === 'sem_chave') return 'A ponte está no ar, mas falta a chave nela. Na sua hospedagem, crie a variável CHAVE, cole a chave que eu gerei e publique de novo.';
  return j.erro ? 'A ponte está no ar, mas a chave não confere. Copie a chave daqui de novo, cole na variável CHAVE e veja se a hora deste computador está certa.' : 'Esse endereço responde, mas não é a ponte da NOVA.';
}
function ligar() {
  if (st.on) return Promise.resolve(); if (st.indo) return st.indo; if (!pronta()) return Promise.reject(new Error('Falta configurar a ponte.')); clearTimeout(st.t); st.t = null;
  st.indo = new Promise((ok, nao) => {
    let abriu = false, w; const W = dep.WS || globalThis.WebSocket; try { w = new W(cfg().url.replace(/^http/, 'ws') + '/nova', ['nova-ponte', assina(chave())]); } catch (e) { st.indo = null; return nao(e); } st.ws = w; const lim = setTimeout(() => { try { w.close(); } catch (_) {} caiu(); }, 15000);
    const caiu = async e => {
      if (w.__fim) return; w.__fim = true; clearTimeout(lim); const meu = st.ws === w; if (meu) { st.on = false; st.ws = null; clearInterval(st.oiT); st.partes.clear(); for (const r of vivos.values()) r.emit('close'); vivos.clear(); }
      if (!abriu) { st.indo = null; st.erro = await porque(); nao(new Error(st.erro)); } else if (e && e.code === 4000) { st.erro = 'Outra NOVA se conectou à ponte com a mesma chave.'; return; }
      if (meu && links.size && !st.t) { st.t = setTimeout(() => { st.t = null; if (links.size) ligar().catch(() => {}); }, dep.espera[Math.min(st.tenta++, dep.espera.length - 1)] * 1000); st.t.unref?.(); }
    };
    w.addEventListener('open', () => { abriu = true; clearTimeout(lim); Object.assign(st, { on: true, indo: null, tenta: 0, erro: '', visto: Date.now() }); contaLinks(); clearInterval(st.oiT); st.oiT = setInterval(() => { if (Date.now() - st.visto > dep.oi * 2.5) { try { w.close(); } catch (_) {} return caiu(); } try { w.send('oi'); } catch (_) {} }, dep.oi); st.oiT.unref?.(); ok(); });
    w.addEventListener('message', m => { if (st.ws === w) { st.visto = Date.now(); chegou(String(m.data)); } }); w.addEventListener('close', caiu); w.addEventListener('error', () => caiu());
  }); st.indo.catch(() => {}); return st.indo;
}
function desligar() { clearTimeout(st.t); clearInterval(st.oiT); st.t = null; const w = st.ws; if (w) { w.__fim = true; try { w.close(); } catch (_) {} } for (const r of vivos.values()) r.emit('close'); vivos.clear(); Object.assign(st, { ws: null, on: false, indo: null, tenta: 0 }); }
function chegou(s) {
  if (s === 'oi') return; if (s[0] === 'P') { const m = s.match(/^P(\w{1,20})\|(\d{1,3})\|(\d{1,3})\|/); if (!m || +m[3] > 40 || +m[2] >= +m[3]) return; if (st.partes.size > 20) st.partes.clear(); const x = st.partes.get(m[1]) || []; x[+m[2]] = s.slice(m[0].length); st.partes.set(m[1], x); if (x.filter(y => y != null).length < +m[3]) return; st.partes.delete(m[1]); s = x.join(''); }
  let o; try { o = JSON.parse(s); } catch (_) { return; } const l = o.link && links.get(o.link);
  if (o.t === 'conta') { st.conta = { n: +o.n || 0, teto: +o.teto || 0, t: Date.now() }; st.teto = false; } if (o.t === 'teto') st.teto = true; if (o.t === 'abriu' && l) l.abriu ||= Date.now();
  if (o.t === 'foi') { const r = vivos.get(o.id); if (r) { vivos.delete(o.id); r.emit('close'); } } if (o.t === 'req') atender(o, l).catch(() => {});
}
async function atender(o, l) {
  const res = new EventEmitter(); res.writableEnded = false; vivos.set(o.id, res); let r;
  try { if (!l || l.ate < Date.now()) r = { st: 410 }; else if (o.q === 'programa') { l.baixou = Date.now(); r = { st: 200, corpo: dep.programa(cfg().url + '/' + o.link, nomeLoja()) }; } else r = { st: 200, corpo: JSON.stringify(await dep.pacote(JSON.parse(o.corpo), o.link, res)) }; } catch (_) { r = { st: 400 }; }
  res.writableEnded = true; if (vivos.delete(o.id)) manda({ t: 'resp', id: o.id, ...r });
}
const nomeLoja = () => txt(dep.loja() || 'GSM Assistência Técnica', 50), letras = n => [...crypto.randomBytes(n)].map(x => ALF[x & 31]).join('');
function limpar() { for (const [k, l] of links) if (l.ate < Date.now() && !l.preso) links.delete(k); if (!links.size && (st.ws || st.t)) desligar(); }
const T0 = setInterval(limpar, 20e3); T0.unref?.();
/* para o tecnico.js: um link vale para um computador só, e dura enquanto a conexão dele durar */
const link = k => { const l = links.get(k); return l && !l.velho && l.ate > Date.now() ? l : null; };
function prender(k, sid) { const l = links.get(k); if (l) { l.preso = sid; l.ate = Date.now() + 24 * 3600e3; contaLinks(); } }
function soltar(k, ms = 0) { const l = links.get(k); if (!l) return; l.preso = ''; l.velho = true; l.ate = Date.now() + ms; if (!ms) links.delete(k); contaLinks(); const t = setTimeout(limpar, ms + 500); t.unref?.(); }
function errou(k) { const l = links.get(k); if (!l) return 0; if (++l.erros >= ERROS) { soltar(k); return 0; } return ERROS - l.erros; }
const mostra = (k, l) => ({ link: k, url: cfg().url + '/' + k, cliente: l.cliente, ate: l.ate, abriu: !!l.abriu, baixou: !!l.baixou, chamou: !!(l.chamou && Date.now() - l.chamou < 60e3), mensagem: `Oi! Para eu ajudar no seu computador, abra este link nele e clique em Baixar o programa:\n${cfg().url}/${k}\nQuando aparecer um código na tela, me ligue ou mande por aqui. O link vale por 30 minutos.` });
const estado = () => { limpar(); return { url: cfg().url || '', chave: !!chave(), pronta: pronta() && !!cfg().ok, ligada: st.on, erro: st.erro, teto: st.teto, conta: st.conta, links: [...links].filter(([, l]) => !l.preso && !l.velho && l.ate > Date.now()).map(([k, l]) => mostra(k, l)) }; };

/* ferramentas da tela */
async function tecnico_ponte_chave({ nova } = {}) { const c = cfg(); if (nova || !chave()) { c.chave = cofre().cifra(crypto.randomBytes(32).toString('hex')); c.ok = false; tools.saveConfig(); if (st.ws) desligar(); } return { chave: chave() }; }
async function tecnico_ponte_testar({ url } = {}) {
  const c = cfg(); if (url != null) { const u = endereco(txt(url, 200)); if (u !== c.url) { if ([...links.values()].some(l => l.preso)) throw new Error('Há um atendimento à distância aberto. Termine ele antes de trocar o endereço.'); links.clear(); desligar(); c.url = u; c.ok = false; tools.saveConfig(); } } if (!c.url) throw new Error('Escreva o endereço da ponte.'); if (!chave()) throw new Error('Gere a chave primeiro.');
  if (!links.size) desligar(); await ligar(); for (let i = 0; i < 40 && !st.conta; i++) await dormeAte(100); c.ok = true; tools.saveConfig(); const n = st.conta; if (!links.size) desligar(); return { ok: true, conta: n };
}
async function tecnico_ponte_link({ cliente } = {}) {
  if (!pronta()) throw new Error('Falta configurar a ponte.'); limpar(); if (links.size >= 8) throw new Error('Já há 8 links abertos. Cancele um.'); await ligar(); let k; do { k = letras(4) + '-' + letras(4); } while (links.has(k)); links.set(k, { ate: Date.now() + VALE, cliente: txt(cliente, 60), erros: 0 }); contaLinks(); manda({ t: 'conta' }); return mostra(k, links.get(k));
}
async function tecnico_ponte_cancelar({ link: k } = {}) { const l = links.get(k); if (l && l.preso) throw new Error('Esse link está em uso. Desconecte o computador.'); soltar(k); limpar(); return { ok: true }; }
const TOOLS = { tecnico_ponte_chave, tecnico_ponte_testar, tecnico_ponte_link, tecnico_ponte_cancelar };
module.exports = { TOOLS, dep, estado, link, links, prender, soltar, errou, nomeLoja, stop() { links.clear(); desligar(); }, _t: { st, ligar, desligar, endereco, contaLinks, atender, cfg } };

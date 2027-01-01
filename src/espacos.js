// NOVA — ESPAÇOS DE TRABALHO: guarda quais janelas ficam abertas e onde, e monta tudo de novo ("espaço anúncio").
// Abre o que falta, põe cada janela no lugar e minimiza o resto. Nunca fecha nada. "Voltar como estava" desfaz. Dados em pessoal/espacos.json; sem IA.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const tools = require('./tools'), B = require('./pessoal-base');
let hooks = { openUI: null }; const setHooks = h => { hooks = { ...hooks, ...h }; };
const dep = { jan: require('./janelas'), espera: ms => new Promise(r => setTimeout(r, ms)), lancar, recado: o => require('./aviso-robo').mostrar(o), prazo: 45000, passo: 700 };
const N = B.norm, ler = () => { const d = B.ler('espacos', { lista: [] }); d.lista ||= []; return d; }, gravar = d => B.gravar('espacos', d);
let atual = null, antes = null, vez = 0;   // atual: id do espaço aberto; antes: como a tela estava
const travada = () => { try { return require('./security').isLocked(); } catch (_) { return false; } };
const ehNova = j => /Assistente de voz/.test(j.titulo) && /^(msedge|chrome)$/i.test(j.programa);

/* ---------- ler a tela e comparar ---------- */
const nomeJan = j => ehNova(j) || j.nova ? 'NOVA' : j.pasta ? 'Pasta ' + (path.win32.basename(j.pasta) || j.pasta) : N(j.programa) === 'applicationframehost' ? j.titulo : (j.desc || j.programa || j.titulo).replace(/\.exe$/i, '');
const noMon = (j, mons) => mons.find(m => m.dev === j.mon) || mons.find(m => m.prim) || mons[0];
function retrato(j, mons) {
  const m = noMon(j, mons), f = v => Math.round(v * 1e4) / 1e4;
  return { nome: B.txt(nomeJan(j), 60), programa: j.programa, exe: j.exe || '', titulo: B.txt(j.titulo, 200), ...(j.pasta ? { pasta: j.pasta } : {}), ...(ehNova(j) ? { nova: true } : {}), mon: m.dev, prim: !!m.prim, x: f((j.x - m.x) / m.w), y: f((j.y - m.y) / m.h), w: f(j.w / m.w), h: f(j.h / m.h), estado: j.estado === 'max' ? 'max' : 'normal' };
}
// serve para este lugar? 3 = a mesma (pasta ou título), 2 = mesmo programa, 0 = não
function serve(g, j) {
  if (g.nova || ehNova(j)) return g.nova && ehNova(j) ? 3 : 0;
  if (g.pasta || j.pasta) return g.pasta && j.pasta && N(g.pasta) === N(j.pasta) ? 3 : 0;
  if (N(j.programa) !== N(g.programa)) return 0; if (N(j.programa) === 'applicationframehost') return N(j.titulo) === N(g.titulo) ? 3 : 0;
  return N(j.titulo) === N(g.titulo) ? 3 : 2;
}
// cada lugar guardado com a sua janela: primeiro as iguais, depois as do mesmo programa (a que está mais na frente)
function casar(guardadas, janelas, ja = []) { const r = guardadas.map((_, i) => ja[i] && janelas.find(j => j.hwnd === ja[i]) ? ja[i] : null), usadas = new Set(r.filter(Boolean)); for (const n of [3, 2]) guardadas.forEach((g, i) => { if (r[i]) return; const j = janelas.find(x => !usadas.has(x.hwnd) && serve(g, x) >= n); if (j) { r[i] = j.hwnd; usadas.add(j.hwnd); } }); return r; }
// onde cada janela vai agora. Monitor que sumiu: junta tudo no principal, a maior à esquerda e as outras empilhadas à direita
function lugares(e, mons) {
  const prim = mons.find(m => m.prim) || mons[0], usados = [...new Set(e.janelas.map(j => j.mon))], mapa = {};
  for (const d of usados) { const g = e.janelas.find(j => j.mon === d); mapa[d] = mons.find(m => m.dev === d && !!m.prim === g.prim) || (g.prim ? prim : mons.find(m => !m.prim && !Object.values(mapa).includes(m))) || null; }
  if (usados.every(d => mapa[d]) && new Set(Object.values(mapa)).size === usados.length) return { adaptou: false, l: e.janelas.map(j => { const m = mapa[j.mon]; return { x: Math.round(m.x + j.x * m.w), y: Math.round(m.y + j.y * m.h), w: Math.max(160, Math.round(j.w * m.w)), h: Math.max(120, Math.round(j.h * m.h)), estado: j.estado }; }) };
  const ord = e.janelas.map((j, i) => [i, j.estado === 'max' ? 9 : j.w * j.h]).sort((a, b) => b[1] - a[1]).map(x => x[0]), l = [], n = Math.min(ord.length, 4), a = Math.round(prim.w * .6);
  ord.forEach((i, k) => { l[i] = n === 1 ? { x: prim.x, y: prim.y, w: prim.w, h: prim.h, estado: 'max' } : k === 0 ? { x: prim.x, y: prim.y, w: a, h: prim.h, estado: 'normal' } : k < n ? { x: prim.x + a, y: prim.y + Math.round(prim.h / (n - 1) * (k - 1)), w: prim.w - a, h: Math.round(prim.h / (n - 1)), estado: 'normal' } : { x: prim.x, y: prim.y, w: a, h: prim.h, estado: 'min' }; });
  return { adaptou: true, l };
}
async function lancar(g) {
  if (g.nova) { if (!hooks.openUI) throw new Error('sem janela'); return hooks.openUI(); }
  if (g.pasta) return tools.TOOLS.abrir({ caminho: g.pasta });
  if (g.exe && !/\\WindowsApps\\|ApplicationFrameHost/i.test(g.exe) && fs.existsSync(g.exe)) return new Promise((ok, no) => { const c = spawn(g.exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(g.exe) }); c.on('error', no); c.on('spawn', () => { c.unref(); ok(); }); });
  return tools.TOOLS.abrir_programa({ nome: N(g.programa) === 'applicationframehost' ? g.titulo : g.nome });
}

/* ---------- abrir, guardar, voltar ---------- */
const acha = (d, a) => d.lista.find(e => e.id === a.id) || d.lista.find(e => N(e.nome) === N(a.nome));
async function espaco_abrir(a = {}) {
  if (travada()) throw new Error('A NOVA está bloqueada.'); const e = acha(ler(), a); if (!e) throw new Error(`Não tenho um espaço chamado "${a.nome || ''}".`);
  const eu = ++vez, t0 = Date.now(), saiu = () => eu !== vez; let { janelas, monitores } = await dep.jan.lista(); const L = lugares(e, monitores);
  const foto = janelas.map(j => ({ hwnd: j.hwnd, x: j.x, y: j.y, w: j.w, h: j.h, estado: j.estado })), jaAberto = atual === e.id && antes; if (!jaAberto) antes = { janelas: foto, novas: [] };
  let quem = casar(e.janelas, janelas); const nao = new Set(), falhou = new Map(), por = async is => { const r = is.filter(i => quem[i]).map(i => ({ hwnd: quem[i], ...L.l[i] })); if (r.length) for (const h of await dep.jan.por(r)) nao.add(h); };
  await dep.jan.minimizar(janelas.filter(j => j.estado !== 'min' && !quem.includes(j.hwnd)).map(j => j.hwnd)); await por(e.janelas.map((_, i) => i)); atual = e.id;
  const faltam = e.janelas.map((_, i) => i).filter(i => !quem[i]), tinha = new Set(janelas.map(j => j.hwnd));
  if (faltam.length) {
    dep.recado({ texto: `Montando ${e.nome}: abrindo ${faltam.map(i => e.janelas[i].nome).join(', ')}`, segundos: dep.prazo / 1000, chave: 'espaco' });
    for (const i of faltam) { if (saiu()) return { trocou: true }; try { await dep.lancar(e.janelas[i]); } catch (x) { falhou.set(i, x.message); } }
    // espera as que abrem devagar; a janelinha de carregamento some e a de verdade toma o lugar
    let quieto = 0; while (Date.now() - t0 < dep.prazo && quieto < 3) {
      await dep.espera(dep.passo); if (saiu()) return { trocou: true }; janelas = (await dep.jan.lista()).janelas; const q = casar(e.janelas, janelas, quem), mudou = q.map((h, i) => h && h !== quem[i] ? i : -1).filter(i => i >= 0); quem = q;
      if (mudou.length) { await por(mudou); quieto = 0; } else if (quem.every((h, i) => h || falhou.has(i))) quieto++;
    }
    await por(e.janelas.map((_, i) => i)); if (!saiu()) antes.novas = [...new Set([...antes.novas, ...quem.filter(h => h && !tinha.has(h))])];   // o programa às vezes volta sozinho para o lugar antigo
  }
  if (saiu()) return { trocou: true };
  const fora = e.janelas.filter((_, i) => !quem[i]).map(j => j.nome), presas = e.janelas.filter((_, i) => nao.has(quem[i])).map(j => j.nome);
  const texto = `Pronto: ${e.nome}.` + (fora.length ? ` Não abriu: ${fora.join(', ')}.` : '') + (presas.length ? ` O Windows não me deixa mover: ${presas.join(', ')}.` : '') + (L.adaptou ? ' Falta um monitor, então ajustei as janelas nesta tela.' : !fora.length && !presas.length ? ' Minimizei o resto.' : '');
  const d = ler(), x = acha(d, { id: e.id }); if (x) { x.usado = Date.now(); gravar(d); } dep.recado({ texto, chave: 'espaco', botoes: [{ r: 'Voltar como estava', f: async () => (await espaco_voltar()).resposta }] });
  return { ok: true, resposta: texto, nao_abriu: fora };
}
async function espaco_voltar() {
  if (!antes) return { ok: false, resposta: 'Não há nada para voltar.' }; vez++; const a = antes; antes = null; atual = null; const vivas = new Set((await dep.jan.lista(false)).janelas.map(j => j.hwnd));
  await dep.jan.minimizar(a.novas.filter(h => vivas.has(h))); await dep.jan.por(a.janelas.filter(j => vivas.has(j.hwnd))); return { ok: true, resposta: 'Voltei a tela como estava.' + (a.novas.length ? ' O que eu abri ficou minimizado.' : '') };
}
const naTela = ja => ja.filter(j => j.estado !== 'min');
async function espacos_agora() { const { janelas, monitores } = await dep.jan.lista(); return { monitores: monitores.length, janelas: naTela(janelas).map(j => ({ hwnd: j.hwnd, nome: nomeJan(j), titulo: j.titulo, nova: ehNova(j) })) }; }
const RESERVADO = /^(trabalho|estudo|pesquisa|foco|robo|live|ao vivo|continuo|operador|rapido|jarvis|escuro|claro|autopilot)$/;
async function espaco_guardar({ nome, id, so } = {}) {
  const d = ler(), velho = id && acha(d, { id }); nome = velho ? velho.nome : B.txt(nome, 30).replace(/^(?:modo|espa[çc]o)\s+(?=\S)/i, '').replace(/^\p{Ll}/u, c => c.toUpperCase()); if (!nome) throw new Error('Dê um nome para o espaço.');
  const { janelas, monitores } = await dep.jan.lista(), q = naTela(janelas).filter(j => Array.isArray(so) ? so.includes(j.hwnd) : !ehNova(j) || (velho && velho.janelas.some(x => x.nova))); if (!q.length) throw new Error('Não há nenhuma janela aberta para guardar.'); if (q.length > 12) throw new Error('São janelas demais. Minimize as que não fazem parte e guarde de novo.');
  const mesmo = velho || d.lista.find(e => N(e.nome) === N(nome)), e = mesmo || { id: B.novoId(), nome, criado: Date.now() }; e.janelas = q.map(j => retrato(j, monitores)); if (!mesmo) d.lista.push(e); if (d.lista.length > 30) throw new Error('Já são 30 espaços. Apague algum antes.'); gravar(d); atual = e.id;
  return { id: e.id, nome: e.nome, trocou: !!mesmo, janelas: e.janelas.map(j => j.nome), fala: RESERVADO.test(N(nome)) ? `espaço ${nome.toLowerCase()}` : `modo ${nome.toLowerCase()}` };
}
// mudou de lugar desde que abriu? só conta diferença que dá para ver
async function mudou() { const e = atual && acha(ler(), { id: atual }); if (!e) return false; try { const { janelas, monitores } = await dep.jan.lista(), L = lugares(e, monitores); if (L.adaptou) return false; const v = naTela(janelas).filter(j => !ehNova(j) || e.janelas.some(x => x.nova)), q = casar(e.janelas, v); if (q.some(h => !h) || v.length !== q.length) return true; return q.some((h, i) => { const j = v.find(x => x.hwnd === h), l = L.l[i]; return j.estado !== l.estado || (l.estado !== 'max' && ['x', 'y', 'w', 'h'].some(k => Math.abs(j[k] - l[k]) > 24)); }); } catch (_) { return false; } }
// desenho pequeno: o monitor principal primeiro
const mapa = e => { const m = [...new Set(e.janelas.map(j => j.mon))].sort((a, b) => e.janelas.find(j => j.mon === b).prim - e.janelas.find(j => j.mon === a).prim); return m.map(d => e.janelas.filter(j => j.mon === d).map(j => j.estado === 'max' ? [0, 0, 1, 1] : [j.x, j.y, j.w, j.h].map(v => Math.max(0, Math.min(1, v))))); };
async function espacos_ver() { return { lista: ler().lista.map(e => ({ id: e.id, nome: e.nome, janelas: e.janelas.map(j => j.nome), mapa: mapa(e), fala: RESERVADO.test(N(e.nome)) ? `espaço ${e.nome.toLowerCase()}` : `modo ${e.nome.toLowerCase()}` })), atual, mudou: await mudou(), volta: !!antes }; }
async function espaco_renomear({ id, nome } = {}) { const d = ler(), e = acha(d, { id }); nome = B.txt(nome, 30); if (!e || !nome) throw new Error('Não achei esse espaço.'); if (d.lista.some(x => x !== e && N(x.nome) === N(nome))) throw new Error('Já existe um espaço com esse nome.'); e.nome = nome; gravar(d); return { ok: true }; }
let apagado = null;
async function espaco_apagar({ id } = {}) { const d = ler(), i = d.lista.findIndex(e => e.id === id); if (i < 0) return { ok: true }; apagado = { i, e: d.lista[i] }; d.lista.splice(i, 1); gravar(d); if (atual === id) atual = null; return { ok: true }; }
async function espaco_apagar_volta() { if (!apagado) return { ok: false }; const d = ler(); d.lista.splice(apagado.i, 0, apagado.e); gravar(d); apagado = null; return { ok: true }; }
const nomes = () => travada() ? [] : ler().lista.map(e => e.nome);
module.exports = { setHooks, nomes, RESERVADO, TOOLS: { espaco_abrir, espaco_voltar, espacos_agora, espaco_guardar, espacos_ver, espaco_renomear, espaco_apagar, espaco_apagar_volta }, _t: { dep, casar, lugares, zerar: () => { atual = antes = null; } } };

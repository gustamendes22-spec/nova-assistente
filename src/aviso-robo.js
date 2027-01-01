// NOVA — recado do robô com botões ("Abri a pasta Artes" · Desfazer · Ver a regra). Usado pela barra rápida, pelas regras, pelos espaços e pelos comandos.
// Aparece na barra de avisos do robô (robo-painel.js). Um por vez: pergunta que espera resposta não é tirada por um recado simples; fica na fila.
let atual = null, fila = [], seq = 0, hooks = { mudou: null };
const setHooks = h => { hooks = { ...hooks, ...h }; };
const mudou = () => { try { hooks.mudou && hooks.mudou(); } catch (_) {} };
function limpar() {
  const agora = Date.now();
  if (atual && atual.ate && agora > atual.ate) { const a = atual; atual = null; if (a.venceu) try { a.venceu(); } catch (_) {} }
  while (!atual && fila.length) { const p = fila.shift(); if (!p.ate || agora < p.ate) { atual = p; if (p.segundos) p.ate = agora + p.segundos * 1000; } }
}
// botoes: [{ r: 'Desfazer', pri, f: async () => 'texto que o robô responde' }]; pergunta: fica até ele responder (ou `segundos`)
function mostrar({ texto, botoes = [], segundos, pergunta = false, chave = '', venceu } = {}) {
  limpar(); segundos = segundos || (pergunta ? 0 : botoes.length ? 25 : 7);
  const a = { id: ++seq, texto: String(texto || '').slice(0, 260), botoes: botoes.slice(0, 3), pergunta, chave, venceu, segundos, ate: segundos ? Date.now() + segundos * 1000 : 0 };
  if (chave) { if (atual && atual.chave === chave) atual = null; fila = fila.filter(x => x.chave !== chave); }
  if (atual && atual.pergunta) { fila.push(a); if (fila.length > 6) fila.splice(fila.findIndex(x => !x.pergunta) < 0 ? 0 : fila.findIndex(x => !x.pergunta), 1); } else atual = a;
  mudou(); return a.id;
}
function tirar(id) { fila = fila.filter(x => x.id !== id && x.chave !== id); if (atual && (atual.id === id || (id && atual.chave === id))) atual = null; limpar(); mudou(); }
function estado() { limpar(); return atual ? { id: atual.id, texto: atual.texto, pergunta: atual.pergunta, botoes: atual.botoes.map((b, k) => ({ k, r: b.r, pri: !!b.pri })) } : null; }
async function robo_recado_botao({ id, k } = {}) {
  limpar(); if (!atual || atual.id !== +id) return { ok: false, resposta: 'Esse aviso já passou.' };
  const a = atual; atual = null; limpar(); mudou();
  if (k === 'x' || !a.botoes[+k]) { if (a.pergunta && a.venceu) a.venceu(); return { ok: true, resposta: '' }; }
  const r = await a.botoes[+k].f(); mudou(); return { ok: true, resposta: typeof r === 'string' ? r : '' };
}
module.exports = { mostrar, tirar, estado, setHooks, TOOLS: { robo_recado_botao }, _t: { zerar: () => { atual = null; fila = []; } } };

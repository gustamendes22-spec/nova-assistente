// Confirmações que NÃO passam pela IA: quem responde é você, clicando Sim/Não no robô.
// (A IA nunca consegue "se autoconfirmar": as ferramentas não aceitam um parâmetro de confirmado.)
let atual = null, seq = 0;
const ouvintes = new Set();
// apagar, pagar, publicar e senha não valem por voz: o microfone pode entender errado (ou ouvir outra pessoa)
const SO_CLIQUE = /apag|exclu|delet|\bdel\b|lixeira|remov|format|desinstal|\bpag(?:ar|amento|ue)|compr(?:a|e)|transfer|\bpix\b|public|senha/i;
function pedir(texto, { segundos = 90 } = {}) {
  if (atual) atual.resolver(false);   // só uma pergunta por vez; a anterior vira "não"
  return new Promise(res => {
    const id = ++seq;
    const t = setTimeout(() => { if (atual && atual.id === id) { atual = null; res(false); avisar(); } }, segundos * 1000);
    atual = { id, texto: String(texto).slice(0, 300), ate: Date.now() + segundos * 1000, resolver: v => { clearTimeout(t); if (atual && atual.id === id) atual = null; res(!!v); avisar() } };
    avisar();
  });
}
function avisar() { for (const f of ouvintes) { try { f(estado()); } catch (_) {} } }
function estado() { return atual ? { id: atual.id, texto: atual.texto, segundos: Math.max(0, Math.round((atual.ate - Date.now()) / 1000)), ...(SO_CLIQUE.test(atual.texto) ? { clique: true } : {}) } : null; }
async function robo_confirmar({ id, sim, voz } = {}) {
  if (!atual || (id && +id !== atual.id)) return { ok: false, erro: 'Não há pergunta esperando.' };
  if (voz && !(+id === atual.id && typeof sim === 'boolean')) return { ok: false, erro: 'A pergunta mudou. Responda de novo.' };
  if (voz && sim && SO_CLIQUE.test(atual.texto)) return { ok: false, erro: 'Essa eu só faço com o seu clique em Sim.' };
  atual.resolver(!!sim); return { ok: true };
}
module.exports = { pedir, estado, ouvir: f => ouvintes.add(f), TOOLS: { robo_confirmar } };

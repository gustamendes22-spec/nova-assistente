// NOVA — AUTOMAÇÃO falada com o robô: "modo anúncio", "guarda essa tela como anúncio", "quando eu abrir o Corel, abre a pasta Artes". Sem IA aqui; a tela confere a regra antes de ligar.
const frase = require('../public/automacao-frase'), travada = () => { try { return require('./security').isLocked(); } catch (_) { return false; } };
const nomes = () => travada() ? {} : { espacos: require('./espacos').nomes(), comandos: require('./comandos').nomes() };
const T = (n, a) => require('./tools').runTool(n, a);
async function falar(texto) {   // devolve { resposta } ou null (não é com ela)
  const p = frase(texto, nomes()); if (!p) return null; const tela = async (d, r) => { await T('automacao_abrir', d); return { resposta: r }; };
  try { switch (p.tipo) {
    case 'espaco': return { resposta: (await T('espaco_abrir', { nome: p.nome })).resposta || 'Montando outro espaço.' }; case 'voltar': return { resposta: (await T('espaco_voltar', {})).resposta }; case 'pausar': return { resposta: (await T('regras_pausar', { tudo: p.tudo })).resposta };
    case 'guardar': { if (!p.nome) return tela({ aba: 'espacos' }, 'Abri os Espaços. Clique em Guardar a tela de agora e dê o nome.'); const e = await T('espaco_guardar', { nome: p.nome }); return { resposta: `Guardei ${e.nome}: ${e.janelas.join(', ')}. Para abrir, diga “${e.fala}”.` }; }
    case 'regra': return tela({ aba: 'regras', texto: p.texto }, p.texto ? 'Montei a regra na tela da NOVA. Confira e clique em Ligar.' : 'Abri as regras. Fale ou escreva a sua.'); case 'comando': return tela({ aba: 'comandos', comando: p.nome }, 'Abri o comando. Escolha a pasta.'); default: return tela({ aba: p.aba }, 'Abri a Automação.');
  } } catch (e) { return { resposta: 'Não consegui: ' + e.message }; }
}
async function automacao_nomes() { return nomes(); }
async function automacao_abrir({ aba, item, comando, texto } = {}) { return T('ui_comando', { cmd: 'automacao', dados: { aba, item, comando, texto } }); }
module.exports = { falar, TOOLS: { automacao_nomes, automacao_abrir } };

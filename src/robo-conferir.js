// NOVA — O ROBÔ CONFERE O QUE FEZ. Antes, "mandei abrir" virava "Feito" mesmo quando nada aparecia na tela.
//   • site: alguma janela de navegador tem de mostrar a página (pelo título); se só apareceu "Nova guia", ou nada, tenta mais uma vez e avisa;
//   • programa: a janela dele tem de aparecer; • Spotify: tem de estar TOCANDO, e o que toca tem de lembrar o que ele pediu;
//   • "não era isso", "abriu errado", "não tocou": conta como erro e refaz de outro jeito (robo-tarefas); pedir a mesma coisa 3 vezes também.
// Na dúvida não acusa: sem Windows, com janela protegida (banco) ou título que não diz nada, fica "não deu para conferir", nunca "falhou".
// Os erros ficam só neste PC (pessoal/robo-erros.json). O texto de mensagens de WhatsApp nunca é guardado.
const B = require('./pessoal-base');
const dep = { janelas: () => require('./visao').janelas(), protegida: j => require('./visao').proibida(j), tocando: () => require('./spotify').TOOLS.spotify_tocando(), espera: ms => new Promise(r => setTimeout(r, ms)), agora: () => Date.now() };
const nrm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const NAV = /^(?:chrome|msedge|firefox|opera|brave|vivaldi|arc)$/i, VAZIA = /^(?:nova guia|nova aba|new tab|sem titulo|untitled|pagina inicial|google chrome|microsoft edge)\b/;
const pagina = j => nrm(j.titulo).replace(/ (?:google chrome|microsoft edge|mozilla firefox|perfil \d+|pessoal|personal|trabalho|work)(?= |$)/g, '').replace(/ e mais \d+ paginas?.*$/, '').trim();
const NOMES = { gmail: /gmail|caixa de entrada|inbox/, twitter: /\bx\b|twitter/, 'google maps': /maps/, maps: /maps/, 'google drive': /drive/, drive: /drive/, chatgpt: /chat ?gpt|openai/, claude: /claude/, whatsapp: /whatsapp/ };
const comTempo = (p, ms) => Promise.race([Promise.resolve().then(p), new Promise((_, n) => setTimeout(() => n(new Error('tempo')), ms))]);
// como estava antes de agir; null = não dá para ver
async function antes() { try { return await comTempo(dep.janelas, 2500); } catch (_) { return null; } }
async function ate(f, seg) { const t = dep.agora(); for (;;) { const r = await f(); if (r || dep.agora() - t > seg * 1000) return r; await dep.espera(500); } }

// 'sim' | 'nada' (nenhuma página apareceu: vale tentar de novo) | '' (não deu para conferir)
async function site({ url, nome }, A) {
  let h = ''; try { h = new URL(url).hostname.replace(/^www\./, ''); } catch (_) {} try { if (!A || dep.protegida({ titulo: h, programa: '' })) return ''; } catch (_) { return ''; }
  const marca = h.split('.').filter(x => !/^(?:com|br|org|net|gov|app|web|pt|lista|open|www)$/.test(x))[0] || h, re = NOMES[nome] || new RegExp([nome, marca].filter(x => x && x.length > 2).map(x => nrm(x).replace(/ /g, ' ?')).join('|') || '^$'), era = new Map(A.map(j => [j.hwnd, pagina(j)]));
  let L = null; const ok = await ate(async () => { try { L = await dep.janelas(); } catch (_) { return 'x'; } return L.some(j => NAV.test(j.programa) && pagina(j) && !VAZIA.test(pagina(j)) && (re.test(pagina(j)) || era.get(j.hwnd) !== pagina(j))) ? 'sim' : ''; }, 7);
  if (ok === 'x') return ''; if (ok) return 'sim'; const nav = (L || []).filter(j => NAV.test(j.programa)); return !nav.length || nav.every(j => !pagina(j) || VAZIA.test(pagina(j))) ? 'nada' : '';
}
async function programa(nome, A) {
  if (!A) return ''; const n = nrm(nome), eram = new Set(A.map(j => j.hwnd)), p = n.split(' ').filter(x => x.length > 2 && !/^(?:microsoft|google|app)$/.test(x));
  const r = await ate(async () => { let L; try { L = await dep.janelas(); } catch (_) { return 'x'; } return L.some(j => !eram.has(j.hwnd) || p.some(x => nrm(j.titulo + ' ' + j.programa).includes(x))) ? 'sim' : ''; }, 9); return r === 'x' ? '' : r || 'nada';
}
const FRACAS = /^(?:playlist|musicas?|minha|meu|uma?|das?|dos?|com|para|pra|the|and|banda|cantora?|melhores|tocar|umas|som|album)$/;
// o que ele pediu aparece no que está tocando? só acusa quando NENHUMA palavra bate (nem pelo som)
function combina(pedido, tem) { const { som } = require('./playlist-entender')._t, a = nrm(pedido).split(' ').filter(x => x.length > 2 && !FRACAS.test(x)), t = nrm(tem).split(' '), j = som(tem); return !a.length || a.some(x => t.some(y => y === x || (x.length > 4 && (y.startsWith(x.slice(0, 5)) || som(y) === som(x)))) || (x.length > 4 && j.includes(som(x)))); }
async function spotify(pedido, r) {
  let e = null; const ok = await ate(async () => { try { e = await dep.tocando(); } catch (_) { return 'x'; } return e.conectado === false ? 'x' : e.tocando && !e.pausado ? 'sim' : ''; }, 8);
  if (ok === 'x') return { ok: '' }; if (!ok) return { ok: 'nada' }; const faixa = [e.tocando, e.artistas].filter(Boolean).join(', '), dele = /\bminhas?\b/i.test(pedido);
  return { ok: 'sim', faixa, estranho: !dele && !combina(pedido, [r && r.tocando, faixa, e.album].filter(Boolean).join(' ')) };
}

/* ---------- a lista dos erros ---------- */
const ler = () => { const l = B.ler('robo-erros', []); return Array.isArray(l) ? l : []; };
function anotar({ pedido, tipo, detalhe = '', fez = '' }) { try { const l = ler(); l.unshift({ t: new Date(dep.agora()).toISOString(), pedido: String(pedido || '').slice(0, 200), tipo, detalhe: String(detalhe).slice(0, 200), fez: String(fez).slice(0, 200) }); B.gravar('robo-erros', l.slice(0, 200)); } catch (_) {} }
const DISSE = { falhou: 'não consegui', disse: 'você disse que ficou errado', repetiu: 'você teve de repetir' };
function resposta(n) {   // "o que você errou hoje?"
  if (!/^(?:quais (?:foram )?(?:os )?(?:seus|teus) erros|o ?que (?:e que )?(?:voce )?(?:errou|deu errado)|(?:me )?mostra (?:os )?(?:seus )?erros|quantas vezes (?:voce )?errou)(?: (?:hoje|ontem|essa semana|esta semana))?$/.test(n)) return '';
  const sem = /semana/.test(n), ont = /ontem/.test(n), d = new Date(dep.agora()); if (ont) d.setDate(d.getDate() - 1); const dia = d.toDateString(), l = ler().filter(x => sem ? dep.agora() - Date.parse(x.t) < 7 * 864e5 : new Date(x.t).toDateString() === dia), q = sem ? 'nesta semana' : ont ? 'ontem' : 'hoje';
  if (!l.length) return `Não anotei nenhum erro ${q}.`; return `Anotei ${l.length} ${l.length === 1 ? 'erro' : 'erros'} ${q}. ${l.slice(0, 4).map(x => `“${x.pedido.slice(0, 70)}”: ${DISSE[x.tipo] || x.tipo}`).join('. ')}.`;
}
module.exports = { antes, site, programa, spotify, anotar, resposta, ler, TOOLS: { robo_erros: async ({ limite = 50 } = {}) => ({ erros: ler().slice(0, Math.min(200, +limite || 50)) }) }, _t: { dep, combina, pagina } };

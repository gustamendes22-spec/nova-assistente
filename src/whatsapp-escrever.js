// NOVA — ESCREVER NO WHATSAPP (sem enviar). "abre o WhatsApp e escreve para a Vó que já estou indo":
// abre o WhatsApp do PC, procura a pessoa, entra na conversa, CONFERE que é a conversa certa e deixa o texto na caixa.
// O Enter é sempre dele: aqui nada aperta Enter nem clica em enviar, e um rascunho que já estava na caixa não é tocado.
// Quem entende a frase é o código (pedido()); quem mexe na tela é o src/visao.js, com o mouse, à vista.
const limpo = t => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const espera = ms => new Promise(r => setTimeout(r, ms));
const dep = { ui: () => require('./visao').whatsUI, tools: () => require('./tools'), espera };
const cfg = () => dep.tools().getConfig() || {};

/* ---------- 1. entender a frase ---------- */
const ZAP = /(?<!\p{L})(?:whats ?app|whats|wats ?app|uats ?app|zap ?zap|zap|wpp)(?!\p{L})/iu;
const SEM_ZAP = /[, ]*(?:(?:l[áa] )?(?:no|pelo|do|em|via) )?(?:meu )?(?<!\p{L})(?:whats ?app|whats|wats ?app|uats ?app|zap ?zap|zap|wpp)(?!\p{L})/giu;
const OUTRO = /\b(?:e ?mail|gmail|telegram|sms|instagram|direct|messenger|discord|teams|slack)\b/;
const PARA = '(?:para|pra|pro|p|ao|à)\\s+(?:(?:o|a|os|as)\\s+)?', VERBO = '(?:escrev(?:e|a|er)|mand(?:a|e|ar)|envi(?:a|e|ar)|digit(?:a|e|ar)|prepar(?:a|e|ar)|fa(?:z|ça|zer)|cri(?:a|e|ar)|deix(?:a|e|ar)|respond(?:e|a|er))';
const LIGA = '(?:\\s*[:,]\\s*(?:(?:dizendo|falando|avisando)(?: que)?\\s+|que\\s+)?|\\s+(?:dizendo|falando|avisando|contando|escrevendo|escrito|informando)(?:\\s+(?:para|pra) (?:ela|ele|eles))?(?:\\s*:\\s*|\\s+(?:assim|que|o seguinte)\\s*:?\\s*|\\s+)|\\s+com (?:o texto|a mensagem|a frase)\\s*:?\\s*|\\s+que\\s+|\\s+(?:e )?(?:escreve|escreva|fala|fale|diz|diga|digita|digite|coloca|coloque|manda)(?:\\s+(?:para|pra) (?:ela|ele))?\\s*(?:assim|que)?\\s*:?\\s*)';
const re = s => new RegExp(s, 'iu');
const COISA = '(?:(?:uma?|a|o|essa|esta)\\s+)?(?:nova\\s+)?(?:mensagem|mensagen|msg|recado|texto|zap)';
const R_COMPLETA = re(`^${VERBO}\\s+${COISA}\\s+${PARA}(.+?)(?:${LIGA}(.+))?$`);
const R_PERGUNTA = re(`^${VERBO}\\s+${COISA}\\s+${PARA}(.+?)\\s+(perguntando|pedindo)\\s+(.+)$`);
const R_AVISA = re('^(?:avis(?:a|e|ar)|respond(?:e|a|er))\\s+(?:(?:para|pra|pro|ao|à)\\s+)?(?:(?:o|a|os|as)\\s+)?(.+?)\\s+que\\s+(.+)$');
const R_DIZ = re(`^(?:fal(?:a|e|ar)|di(?:z|ga|zer)|escrev(?:e|a|er)|mand(?:a|e|ar)|digit(?:a|e|ar))\\s+${PARA}(.+?)(?:${LIGA})(.+)$`);
const R_CURTA = re(`^(?:mand(?:a|e|ar)|envi(?:a|e|ar)|escrev(?:e|a|er)|digit(?:a|e|ar)|diz|diga|fala|fale)\\s+(?:um |uma )?(.+?)\\s+${PARA}(.+)$`);
const R_ACHA = re('^(?:procur(?:a|e|ar)|pesquis(?:a|e|ar)|bus(?:ca|que|car)|ach(?:a|e|ar))\\s+(?:(?:por|pelo|pela|a|o)\\s+)?(?:(?:conversa|contato|chat)\\s+(?:(?:com|de|da|do)\\s+)?(?:(?:o|a)\\s+)?)?((?:(?!\\s(?:no|na|em)\\s).)+)$');
const R_ABRE = re('^(?:abr(?:e|a|ir)|entr(?:a|e|ar)|va|vai|v[áa])\\s+(?:(?:na|no|a|o)\\s+)?(?:conversa|contato|chat)\\s+(?:(?:com|de|da|do)\\s+)?(?:(?:o|a)\\s+)?(.+)$');
const R_SO_TEXTO = re(`^(?:${VERBO}|fala|fale|diz|diga)\\s+(?:${COISA}\\s*)?(?:(?:para|pra) (?:ela|ele|eles|elas)\\s*)?(?:(?:dizendo|falando|avisando)(?: que)?\\s+|que\\s+|:\\s*)?(.*)$`);
const nomeBom = n => { const t = String(n || '').trim().replace(/[.,;!?]+$/, '').replace(/^(?:(?:minha|meu|nossa|nosso)|grupo(?: (?:da|do|de|dos|das))?)\s+/i, ''); return t && t.length <= 45 && t.split(/\s+/).length <= 4 && !/^(?:mim|ela|ele|eles|elas|voc[êe]|alguém|alguem)$/i.test(t) ? t : ''; };
const frase = t => { t = String(t || '').trim().replace(/^["“']+|["”']+$/g, '').trim(); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
/* { contato, texto } ou null. ctx.zap = ele já disse WhatsApp antes; ctx.contato = a conversa que ele acabou de citar */
function pedido(s, ctx = {}) {
  s = String(s || '').trim(); const n = limpo(s), cita = ZAP.test(s); if (!n || (OUTRO.test(n) && !cita)) return null;
  if (!cita && !ctx.zap && !/\b(?:mensagem|msg|recado)\b/.test(n) || !cita && !ctx.zap && (/^(?:cria|crie|criar|faz|faca|fazer|prepar)/.test(n) || /\b(?:mensagem|msg|recado) (?:para|pra) (?:os|as)\b/.test(n))) return null;   // "cria um texto para o anúncio" não é WhatsApp
  if (/\b(?:mensagem|msg|recado) (?:de|sobre|bonit|curt|legal|carinhos)/.test(n) || /\b(?:avisando|falando|contando) (?:do|da|dos|das|sobre)\b/.test(n)) return null;   // tem de ser inventada: quem escreve é a IA
  const aqui = cita || ctx.zap, t = s.replace(SEM_ZAP, '').replace(/^(?:e|a[íi]|depois)\s+/i, '').replace(/\s+/g, ' ').trim(); let m;
  if (/(?:^|\s)(?:para|pra) mim(?:\s|$)|\b(?:lembrete|nota|email)\b/i.test(t) && !cita) return null;
  if ((m = t.match(R_PERGUNTA)) && nomeBom(m[1])) return { contato: nomeBom(m[1]), texto: frase(/^perg/i.test(m[2]) ? m[3].replace(/^se\s+/i, '').replace(/[?.]*$/, '?') : 'Pode ' + m[3].replace(/^(?:para|pra)\s+(?:(?:ela|ele|que)\s+)?/i, '').replace(/[?.]*$/, '?')) };
  if ((m = t.match(R_COMPLETA)) && nomeBom(m[1])) return { contato: nomeBom(m[1]), texto: frase(m[2]) };
  if (!aqui) return null;
  if (cita && (m = t.match(/^respond(?:e|a|er)\s+(?:(?:para|pra|pro|ao|à|a|o)\s+)(?:(?:a|o)\s+)?([^,:]+)$/iu)) && !/\sque\s/i.test(m[1]) && nomeBom(m[1])) return { contato: nomeBom(m[1]), texto: '' };
  if ((m = t.match(R_AVISA)) && nomeBom(m[1])) return { contato: nomeBom(m[1]), texto: frase(m[2]) };
  if ((m = t.match(R_DIZ)) && nomeBom(m[1])) return { contato: nomeBom(m[1]), texto: frase(m[2]) };
  if ((m = t.match(R_CURTA)) && nomeBom(m[2]) && !/^(?:(?:a|o|as|os|essa?|este|meu|minha) )?(?:mensagem|msg|recado|texto|algo|alguma coisa|[áa]udio|fotos?|v[íi]deos?|imagem|imagens|arquivos?|documentos?|print|pdf|localiza[çc][ãa]o|figurinha|link|contato|or[çc]amento)\b/i.test(m[1])) return { contato: nomeBom(m[2]), texto: frase(m[1]) };
  if (ctx.contato && (m = t.match(R_SO_TEXTO))) return { contato: ctx.contato, texto: frase(m[1]) };
  if ((m = t.match(R_ABRE) || t.match(R_ACHA)) && nomeBom(m[1]) && !/^(?:o|a)$/i.test(m[1])) return { contato: nomeBom(m[1]), texto: '', soAbrir: true };
  return null;
}

/* ---------- 2. ler a tela do WhatsApp ---------- */
const cx = e => e.ret.x + e.ret.w / 2, cy = e => e.ret.y + e.ret.h / 2, campo = e => /^(?:Edit|ComboBox|Document)$/.test(e.tipo);
function partes(l) {
  const J = l.janela.ret || { x: 0, y: 0, w: 1e4, h: 1e4 }, campos = l.itens.filter(e => campo(e) && !e.senha && e.ret.h < J.h * .5);
  const ehBusca = e => /pesquis|procur|busc|search/.test(limpo(e.nome)) && !/mensagem|message/.test(limpo(e.nome)), esq = campos.filter(e => cx(e) < J.x + J.w * .6 && cy(e) < J.y + J.h * .45).sort((a, b) => cy(a) - cy(b));
  const busca = esq.find(ehBusca) || esq[0] || null;   // sem nome conhecido: o campo mais alto da esquerda
  const caixa = campos.filter(e => e !== busca && cy(e) > J.y + J.h * .55 && !ehBusca(e) && (!busca || cx(e) > cx(busca))).sort((a, b) => cy(b) - cy(a))[0] || null;
  return { J, busca, caixa };
}
// 3 = é esse nome; 2 = começa com ele ("Marina" → "Marina Silva"); 1 = tem ele no meio; 0 = não é
// "avó" e "vó", "mãe" e "mamãe": ele fala de um jeito e salva de outro
const IGUAIS = [['avó', 'vó', 'vovó'], ['avô', 'vô', 'vovô'], ['mãe', 'mamãe'], ['pai', 'papai']];
const jeitos = c => [c, ...(IGUAIS.find(g => g.includes(String(c).normalize('NFC').toLowerCase().trim())) || IGUAIS.find(g => g.some(x => limpo(x) === limpo(c))) || []).filter(x => x !== String(c).normalize('NFC').toLowerCase().trim())];
function nota(nome, contato) { const a = limpo(nome), b = limpo(contato); return !a || !b ? 0 : a === b ? 3 : a.startsWith(b + ' ') ? 2 : (' ' + a + ' ').includes(' ' + b + ' ') ? 1 : 0; }
// o nome na conversa aberta: na caixa ("Digite uma mensagem para Vó") ou no alto, do lado direito
function aberta(l, contato) {
  const { J, busca, caixa } = partes(l); if (!caixa) return false; const c = limpo(contato), x0 = busca ? busca.ret.x + busca.ret.w : caixa.ret.x - 90;
  if ((' ' + limpo(caixa.nome) + ' ').includes(' ' + c + ' ')) return true;
  return [...l.rotulos, ...l.itens.filter(e => /^(?:Button|ListItem|DataItem|Hyperlink)$/.test(e.tipo))].some(e => e.ret.y < J.y + Math.max(130, J.h * .2) && cx(e) > x0 && (limpo(e.nome) === c || limpo(e.nome).startsWith(c + ' ')));
}
function achados(l, contato) {
  const { J, busca } = partes(l); if (!busca) return []; const lim = busca.ret.x + busca.ret.w - 10, C = [];
  // cada linha da lista vem como texto, como célula ("Vó") ou inteira ("Vó 12:07 Que bom"), conforme a versão do WhatsApp
  const nomeDe = t => String(t).split(/\s(?:\d{1,2}:\d{2}|ontem\b|hoje\b|\d{1,2}\/\d{1,2})/i)[0].trim(), T = [...l.rotulos.map(e => ({ ...e, tipo: 'Text' })), ...l.itens.filter(e => /^(?:ListItem|DataItem|Button|TreeItem|Hyperlink)$/.test(e.tipo))];
  for (const e of T) { if (cy(e) <= cy(busca) + 12 || e.ret.x >= lim || cx(e) >= J.x + J.w * .62 || e.ret.h < 10 || e.ret.h > 140) continue; const nome = nomeDe(e.nome), n = nome.length <= 60 ? nota(nome, contato) : 0; if (n) C.push({ e, nome, n }); }
  // a linha inteira e a célula do nome são a mesma pessoa: fica a de nome mais curto
  const cabe = (g, p) => p.ret.x >= g.ret.x - 2 && p.ret.y >= g.ret.y - 2 && p.ret.x + p.ret.w <= g.ret.x + g.ret.w + 2 && p.ret.y + p.ret.h <= g.ret.y + g.ret.h + 2;
  for (const g of [...C]) if (C.some(p => p !== g && p.nome.length < g.nome.length && limpo(g.nome).startsWith(limpo(p.nome)) && cabe(g.e, p.e))) C.splice(C.indexOf(g), 1);
  const top = Math.max(0, ...C.map(x => x.n)), vistos = new Map();
  for (const x of C.filter(x => x.n === top).sort((a, b) => cy(a.e) - cy(b.e))) { const k = String(x.nome).normalize('NFC').toLowerCase().trim(); if (!vistos.has(k)) vistos.set(k, x); }
  const L = [...vistos.values()], acento = L.filter(x => String(x.nome).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim() === String(contato).normalize('NFC').toLowerCase().trim()); return acento.length === 1 ? acento : L;   // "Vó" e "Vô"
}

const copiar = t => dep.tools().runTool('copiar_para_area_de_transferencia', { texto: t }).catch(() => {});
// quando não dá certo, guarda COMO a tela se apresenta (tipos, lugares e nomes de campos e botões), sem nenhuma mensagem nem nome de contato
async function diagnostico(l, motivo) {
  try {
    const r = e => [e.ret.x, e.ret.y, e.ret.w, e.ret.h], d = { t: new Date().toISOString(), motivo, programa: l.janela.programa, janela: l.janela.ret, paginas: l.paginas, campos: l.itens.filter(campo).map(e => [e.tipo, e.nome.slice(0, 70), ...r(e)]).slice(0, 12), tipos: l.itens.reduce((o, e) => (o[e.tipo] = (o[e.tipo] || 0) + 1, o), {}), itens: l.itens.slice(0, 60).map(e => [e.tipo, e.nome.length, ...r(e)]), textos: l.rotulos.slice(0, 60).map(e => [e.nome.length, ...r(e)]) };
    if (dep.gravar) return dep.gravar(d); const p = require('path'), f = require('fs'), dir = require('./audit').dir(); f.mkdirSync(dir, { recursive: true }); f.writeFileSync(p.join(dir, 'whatsapp-tela.json'), JSON.stringify(d));
  } catch (_) {}
}

/* ---------- 3. escrever ---------- */
const parou = (motivo, x = {}) => Object.assign(new Error(motivo), x);
async function escrever({ contato, texto = '' }, { signal, aoMudar = () => {} } = {}) {
  const ui = dep.ui(), pare = () => { if (signal && signal.aborted) throw parou('Cancelado.'); };
  const apelido = limpo(contato), nomes = cfg().whatsNomes || {}, alvo = nomes[apelido] || contato; texto = String(texto || '').trim().slice(0, 3000);
  const ehWhats = ui.ehWhats, achar = async () => { const L = (await ui.janelas().catch(() => [])).filter(ehWhats); return L.find(x => /whats/i.test(x.programa)) || L[0]; };
  let j = await achar();
  if (!j) {
    aoMudar('Abrindo o WhatsApp'); const r = await dep.tools().runTool('abrir_programa', { nome: 'whatsapp' });
    if (r && r.ambiguo) throw parou('Qual deles? ' + r.opcoes.join(' ou '));
    for (let i = 0; i < 30 && !j; i++) { await dep.espera(600); pare(); j = await achar(); }
    if (!j) throw parou('O WhatsApp não abriu.');
  }
  pare(); try { await ui.focar(j); } catch (_) { await dep.espera(500); j = await achar(); if (!j) throw parou('O WhatsApp fechou.'); await ui.focar(j); }   // o título muda quando chega mensagem
  const ler = async () => { pare(); const l = await ui.ler(); if (!ehWhats(l.janela)) throw parou('O WhatsApp saiu da frente. Parei sem escrever.'); return l; };
  let l; for (let i = 0; i < 12; i++) { l = await ler(); if (partes(l).busca || aberta(l, alvo)) break; if (i === 11) { await diagnostico(l, 'sem busca'); if (texto) await copiar(texto); throw parou(l.rotulos.some(e => /qr|celular|conectar|vincular|entrar/.test(limpo(e.nome))) ? 'O WhatsApp está pedindo para conectar o celular. Conecte e peça de novo.' : texto ? 'Não consegui ler a tela do WhatsApp. Deixei o texto copiado: abra a conversa e cole com Ctrl+V.' : 'Não consegui ler a tela do WhatsApp.'); } await dep.espera(700); }
  let nome = alvo;
  if (!aberta(l, alvo)) {
    aoMudar('Procurando ' + alvo); let L = [];
    for (const jeito of jeitos(alvo)) { L = []; await ui.escrever(l, partes(l).busca, jeito, { limpar: true });
    for (let i = 0; i < 8; i++) { await dep.espera(i ? 500 : 900); l = await ler(); const novo = achados(l, jeito); if (novo.length && novo.length === L.length) { L = novo; break; } L = novo; }   // duas leituras iguais: a lista parou de mudar
    if (L.length) break; }
    if (!L.length) await diagnostico(l, 'sem resultado');
    if (!L.length) throw parou(`Não achei “${alvo}” no WhatsApp. Como essa pessoa está salva?`, { pergunta: 'nome' });
    if (L.length > 1) throw parou(`Achei mais de uma pessoa: ${L.slice(0, 5).map(x => x.nome).join(', ')}. Qual delas?`, { pergunta: 'nome' });
    nome = L[0].nome; await ui.clicar(l, L[0].e);
    for (let i = 0; i < 8; i++) { await dep.espera(500); l = await ler(); if (aberta(l, nome)) break; if (i === 7) await diagnostico(l, 'conversa não confirmada'); if (i === 7) throw parou(`Cliquei em ${nome}, mas não tive certeza de que a conversa abriu. Não escrevi nada.`); }
  }
  if (limpo(nome) !== apelido) { cfg().whatsNomes = Object.fromEntries([...Object.entries(nomes).filter(([k]) => k !== apelido), [apelido, nome]].slice(-60)); try { dep.tools().saveConfig(); } catch (_) {} }
  if (!texto) return { nome, falta: true };
  const cxa = partes(l).caixa, ja = limpo(cxa.valor); if (ja && ja !== limpo(cxa.nome) && !/^(?:digit|escrev|type a|mensagem$|message$)/.test(ja)) throw parou(`Já tem um rascunho na conversa com ${nome}. Não mexi nele.`);
  aoMudar('Escrevendo'); await ui.escrever(l, cxa, texto, {});
  // confere na tela que o texto entrou
  const ini = limpo(texto).slice(0, 30); for (let i = 0; i < 4; i++) { await dep.espera(350); l = await ler(); const c2 = partes(l).caixa; if (c2 && limpo(c2.valor).includes(ini) || l.rotulos.some(e => cy(e) > cy(cxa) - 90 && limpo(e.nome).includes(ini))) return { nome, escrito: true, conferido: true }; }
  await diagnostico(l, 'texto não conferido'); return { nome, escrito: true, conferido: false };
}
module.exports = { pedido, escrever, ZAP, _t: { dep, partes, achados, aberta, nota, nomeBom, limpo } };

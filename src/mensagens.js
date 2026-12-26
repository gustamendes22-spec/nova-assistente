/* NOVA — MENSAGENS: a fila de quem espera a sua resposta (tela em public/nova-mensagens.js).
   Quem lê e filtra continua sendo o comunicacoes.js; aqui o código junta as mensagens por conversa, decide quem ESPERA
   resposta e guarda o que você decidiu (copiou a resposta, lembrar depois, não precisa, lugar errado). Sem IA e sem rede.
   Nada é enviado, apagado nem marcado como lido no Gmail ou no WhatsApp. Toda decisão pode ser desfeita. */
const crypto = require('crypto');
const tools = require('./tools');
const com = require('./comunicacoes');
const { ler, gravar, registrar, N } = com.base;
let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}

const DIA = 864e5, LIMITE = { whatsapp: 3, email: 7 };        // dias na fila: do WhatsApp a NOVA não vê a sua resposta, então a mensagem velha sai sozinha
const VISTA = { promocoes: 'promocoes', automaticos: 'automaticas', suspeito: 'suspeitas' };
const DE_VISTA = { espera: 'pessoas', pessoas: 'pessoas', promocoes: 'promocoes', automaticas: 'automaticos', suspeitas: 'suspeito' };
const curto = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const nome = de => curto(String(de || '').replace(/<[^>]*>/g, '').replace(/["]/g, '').trim() || String(de || '').replace(/[<>]/g, ''), 60) || 'Sem nome';
const quando = i => Date.parse(i.data) || Date.parse(i.recebido) || 0;

/* ---------- quem espera ---------- */
// no grupo o Windows mostra "Fulano: texto"; "Dúvida: ..." é só um jeito de escrever
const ROTULO = /^(duvidas?|obs|observacao|endereco|pergunta|nome|cpf|cnpj|chave|pix|urgente|assunto|modelo|defeito|valor|total|dados|telefone|contato|email|e-mail|link|site|horario|data|local|aparelho|problema|pedido|orcamento|aviso|atencao|importante|resumo|ps|oi|ola|bom dia|boa tarde|boa noite)$/;
function grupo(i) { const m = i.canal === 'whatsapp' && /^([~+]?\s?[\p{L}\d][\p{L}\p{M}\d .'’-]{1,34}):\s/u.exec(i.texto || ''); return !!(m && /^[~+\p{Lu}\d]/u.test(m[1]) && !ROTULO.test(N(m[1]).trim())); }
const VOZ = /\b(mensagem de voz|audio \(\d|(chamada|ligacao)( de (voz|video))? perdida)\b/;
const SOCIAL = /^(oi+|ola|opa|e ai|bom dia|boa tarde|boa noite|fala|feliz natal|feliz ano novo)?[\s,!.]*[\p{L}\s,!.]{0,24}(tudo (bem|bom|certo|joia)|como vai|beleza|como (voce|vc) esta|blz|td bem)[\s?!.]*$/u;
function pede(i) {
  const a = i.analise, t = N(i.texto);
  if (grupo(i)) return /\bgustavo\b/.test(t);
  if (i.prioridade === 'urgente') return true;
  if (a && typeof a.pede_resposta === 'boolean') return a.pede_resposta;
  if (a && /^(informativo|spam)$/.test(a.categoria)) return false;
  if (i.canal === 'whatsapp' && VOZ.test(t)) return true;
  return i.prioridade !== 'normal' || (/\?/.test(i.texto) && !SOCIAL.test(t.trim()));
}
const velha = (i, agora) => agora - quando(i) > LIMITE[i.canal] * DIA;
function espera(i, agora = Date.now()) {
  if (i.caixa !== 'pessoas') return false; const f = i.fila;
  if (f) return f.como === 'fixada' || (f.como === 'lembrar' && agora >= Date.parse(f.ate));
  return !velha(i, agora) && pede(i);
}
const vista = (i, agora) => (i.fila && i.fila.como === 'descartada' ? null : espera(i, agora) ? 'espera' : VISTA[i.caixa] || 'pessoas');

/* ---------- conversas ---------- */
const semRe = s => N(s).replace(/^((re|res|enc|fw|fwd)\s*:\s*)+/, '').trim();
// a pessoa no WhatsApp é uma conversa só; no e-mail, o mesmo assunto; lista e aviso automático juntam por remetente
const chave = i => crypto.createHash('sha1').update([i.caixa, i.canal, N(i.de_email || i.de), i.canal === 'email' && /^(pessoas|suspeito)$/.test(i.caixa) ? semRe(i.assunto) : ''].join('|')).digest('hex').slice(0, 14);
function juntar(d, agora = Date.now()) {
  const m = new Map();
  for (const i of d.itens) { const v = vista(i, agora); if (!v) continue; const k = chave(i); if (!m.has(k)) m.set(k, []); m.get(k).push({ i, v }); }
  return [...m].map(([k, l]) => {
    l.sort((a, b) => quando(a.i) - quando(b.i)); const na = l.filter(x => x.v === 'espera'), ult = l[l.length - 1].i, base = na.length ? na : [l[l.length - 1]];
    const com = [...base].reverse().find(x => x.i.analise && x.i.analise.resumo), it = (com || base[base.length - 1]).i;
    return { k, cx: na.length ? 'espera' : ult.caixa === 'pessoas' ? 'pessoas' : VISTA[ult.caixa], canal: ult.canal, de: nome(ult.de), email: ult.de_email || '', t: na.length ? quando(na[0].i) : quando(ult), urgente: na.some(x => x.i.prioridade === 'urgente'),
      novas: l.filter(x => x.i.situacao === 'nova').length, total: l.length, assunto: ult.assunto || '', resumo: curto((com && it.analise.resumo) || (it.canal === 'email' ? it.assunto : '') || it.texto, 170), itens: l.map(x => x.i), na: na.map(x => x.i) };
  });
}
const publica = ({ itens, na, ...c }) => c;
const ORDEM = (a, b) => (a.cx === 'espera' && b.cx === 'espera' ? a.t - b.t : b.t - a.t);   // na fila, quem espera há mais tempo vem primeiro

async function mensagens_ver({ busca } = {}) {
  const d = ler(), todas = juntar(d), q = N(busca).split(/\s+/).filter(Boolean), n = cx => todas.filter(c => c.cx === cx), novas = cx => n(cx).reduce((s, c) => s + c.novas, 0);
  const acha = c => { const t = N([c.de, c.email, c.canal === 'email' ? 'e-mail email' : 'whatsapp', ...c.itens.map(i => `${i.assunto || ''} ${i.texto} ${i.analise ? i.analise.resumo : ''}`)].join(' ')); return q.every(w => t.includes(w)); };
  const por = {}; const l = (q.length ? todas.filter(acha).sort((a, b) => b.t - a.t).slice(0, 120) : todas.sort(ORDEM).filter(c => (por[c.cx] = (por[c.cx] || 0) + 1) <= 120));
  const st = await require('./email').TOOLS.email_status().catch(() => ({})), cfg = com.base.cfg();
  return { conta: { espera: n('espera').length, pessoas: novas('pessoas'), promocoes: novas('promocoes'), automaticas: novas('automaticas'), suspeitas: n('suspeitas').length }, conversas: l.map(publica), alguma: d.itens.length > 0,
    email_ligado: !!st.conectado, lido: d.email.ultima || null, erro: d.email.erro || '', config: { minutos: cfg.minutos, dias: cfg.retencao_dias, silencio: cfg.silencio, avisar: cfg.avisar, na_fila: LIMITE } };
}

/* ---------- a mensagem aberta ---------- */
// acha o trecho no texto original mesmo escrito sem acento; devolve como está no texto
function noTexto(texto, trecho) {
  const a = String(texto || '').normalize('NFC'), n = N(a), t = N(trecho).trim(); if (t.length < 3 || n.length !== a.length) return '';
  let k = n.indexOf(t); while (k > 0 && /[\p{L}\d]/u.test(a[k - 1])) k = n.indexOf(t, k + 1); if (k < 0) return '';
  let f = k + t.length; while (f < a.length && /[\p{L}\d]/u.test(a[f])) f++; return a.slice(k, f);
}
// o que a NOVA risca: o pedido (trecho conferido no texto) e o prazo
function trechos(i) {
  const a = i.analise || {}, r = (a.trechos || []).map(x => noTexto(i.texto, x)).filter(x => x && x.length <= 140);
  if (!r.length) { const p = (String(i.texto || '').match(/[^.!?\n]{4,120}\?/) || [''])[0].trim(); if (p && !SOCIAL.test(N(p))) r.push(p); }
  const pz = i.prazo && noTexto(i.texto, i.prazo.trecho); if (pz && !r.some(x => x.includes(pz))) r.push(pz);
  return [...new Set(r)].slice(0, 3);
}
const PEDE = { orcamento: 'pede orçamento', pedido: 'fala de um pedido', reuniao: 'quer marcar um horário', suporte: 'fala de um defeito', cobranca: 'é uma cobrança', documento: 'traz um documento', interesse: 'quer conhecer o sistema' };
const dataHora = t => { const d = new Date(t), dias = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DIA), h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); return (dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : dias === -1 ? 'amanhã' : 'em ' + d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })) + ' às ' + h; };
function porque(c) {
  const i = c.na[0] || c.itens[c.itens.length - 1], f = i.fila, a = i.analise || {}, minha = /^você classificou/.test((i.motivos || [])[0] || '');
  if (c.cx === 'espera') {
    if (f && f.como === 'fixada') return 'você pôs na fila'; if (f && f.como === 'lembrar') return 'você pediu para eu lembrar agora';
    const p = (i.intencoes || []).map(x => PEDE[x]).find(Boolean) || PEDE[a.categoria];
    return 'foi escrita por uma pessoa e ' + (p || (i.prazo ? 'tem prazo' : i.prioridade === 'urgente' ? 'fala em urgência' : VOZ.test(N(i.texto)) ? 'é um áudio ou uma ligação perdida' : /\?/.test(i.texto) ? 'faz uma pergunta' : (i.anexos || []).length ? 'tem anexo' : 'pede resposta'));
  }
  if (c.cx === 'pessoas') {
    if (f) return { respondida: 'você copiou a resposta ' + dataHora(f.em), email: 'você já respondeu por e-mail ' + dataHora(f.em), dispensada: 'você disse que não precisa responder', guardada: 'você escolheu esta caixa', lembrar: 'você pediu para eu lembrar ' + dataHora(f.ate) }[f.como] || 'você escolheu esta caixa';
    if (minha) return 'você escolheu esta caixa para este remetente'; if (grupo(i)) return 'é de um grupo e não fala o seu nome';
    return pede(i) && velha(i, Date.now()) ? `ficou ${LIMITE[i.canal]} dias na fila e saiu sozinha` : 'foi escrita por uma pessoa e não pede nada';
  }
  if (minha) return 'você escolheu esta caixa para este remetente';
  const m = N((i.motivos || []).join(' ')); return c.cx === 'promocoes' ? (/lista/.test(m) ? 'é e-mail de lista' + (/promoc/.test(m) ? ', com texto de promoção' : '') : 'é texto de promoção') : 'é uma mensagem automática';
}
const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const local = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
// "Hoje às 17h", "Amanhã às 9h", "Segunda às 9h" e o dia do prazo que está na mensagem
function lembrar(prazo, agora = Date.now()) {
  const dia = (n, h) => { const d = new Date(agora); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d; }, hoje = new Date(agora).getDay(), l = [];
  if (hoje !== 0 && dia(0, 17) - agora > 36e5) l.push(dia(0, 17));
  if (hoje !== 6) l.push(dia(1, 9)); if (hoje >= 5 || hoje === 0) l.push(dia((8 - hoje) % 7 || 7, 9));
  if (prazo) { const p = new Date(prazo); p.setHours(9, 0, 0, 0); if (p - agora > 36e5) l.push(p); }
  const vistos = new Set(), r = l.sort((a, b) => a - b).filter(d => !vistos.has(+d) && vistos.add(+d));
  return r.slice(0, 4).map(d => { const n = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(agora).setHours(0, 0, 0, 0)) / DIA), s = SEM[d.getDay()];
    return { rotulo: (n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : n < 7 ? s[0].toUpperCase() + s.slice(1) : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })) + ' às ' + d.getHours() + 'h', quando: local(d) }; });
}
// "vocês montam PC? até uns 5 mil" → abre o Montar PC já com o teto e o nome
function querPC(texto, de) {
  const t = N(texto); if (!/\b(pc|computador|pczinho|setup)\b/.test(t) || !/\b(mont(a|am|ar|agem|em|o)|gamer|(quero|preciso de|comprar) um (pc|computador)|pc novo|computador novo)\b/.test(t)) return null;
  if (/\b(conserto|consert\w+|arrum\w+|format\w+|nao liga|travando|defeito|quebrad\w+)\b/.test(t)) return null;
  const m = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?)\s*(mil|k)?\b/g; let teto = 0, x; while ((x = m.exec(t))) { let v = +x[1].replace(/\.(?=\d{3})/g, '').replace(',', '.'); if (x[2]) v *= 1000; if (v >= 800 && v <= 60000) { teto = Math.round(v); break; } }
  return { teto, uso: /\b(edic\w+|3d|render\w*|premiere|blender)\b/.test(t) ? 'edicao' : /\b(jog\w+|game\w*|gamer|fps)\b/.test(t) ? 'jogos' : 'trabalho', cliente: de };
}
const acoesDe = (d, ids) => d.acoes.filter(a => ids.has(a.origem) && a.estado === 'aguardando_aprovacao');
async function mensagens_abrir({ k } = {}) {
  const d = ler(), c = juntar(d).find(x => x.k === k); if (!c) throw new Error('Essa mensagem não está mais aqui.');
  if (c.novas) { for (const i of c.itens) if (i.situacao === 'nova') i.situacao = 'vista'; gravar(d); }
  const na = c.na, ids = new Set(na.map(i => i.id)), an = [...na].reverse().find(i => i.analise), a = an ? an.analise : null, resp = acoesDe(d, ids).filter(x => x.tipo === 'resposta').pop(), ult = c.itens[c.itens.length - 1];
  const pz = na.map(i => i.prazo).filter(p => p && p.quando && Date.parse(p.quando) > Date.now()).pop(), sus = c.cx === 'suspeitas';
  const lf = a ? a.faltando || [] : [], junta = lf.length > 1 ? lf.slice(0, -1).join(', ') + ' e ' + lf[lf.length - 1] : lf[0] || '', falta = junta && junta[0].toUpperCase() + junta.slice(1);
  return { ...publica(c), novas: 0, porque: porque(c), cuidado: !sus && (ult.suspeitas || [])[0] || '', motivos: sus ? [...new Set(c.itens.flatMap(i => i.suspeitas || []))].slice(0, 6) : [], minha: sus && !(ult.suspeitas || []).length,
    mensagens: c.itens.slice(-12).map(i => ({ id: i.id, t: quando(i), texto: sus ? String(i.texto || '').replace(/https?:\/\/\S+/g, '[link desligado]') : String(i.texto || ''), trechos: ids.has(i.id) ? trechos(i) : [], anexos: (i.anexos || []).map(x => ({ nome: x.nome || x.tipo || 'arquivo', perigo: com.base.EXEC.test(x.nome || '') })), espera: ids.has(i.id) })), antes: Math.max(0, c.itens.length - 12),
    ids: c.itens.map(i => i.id), quer: a ? a.intencao || '' : '', falta, resposta: resp ? resp.dados.texto : '', lendo: !!na.length && !resp && na.some(i => i.precisa_ia && !i.analise && (i.tentativas_ia || 0) < 3),
    lembrar: na.length ? lembrar(pz && pz.quando) : [], pc: na.length ? querPC(na.map(i => i.texto).join(' '), c.canal === 'whatsapp' ? c.de : '') : null,
    abrir: c.canal === 'email' ? 'https://mail.google.com/mail/u/0/#search/' + encodeURIComponent(ult.msgid ? 'rfc822msgid:' + ult.msgid : `from:${ult.de_email || ''} ${curto(ult.assunto, 100)}`.trim()) : '' };
}

/* ---------- o que você decide ---------- */
const COMO = ['respondida', 'dispensada', 'lembrar', 'mover', 'golpe', 'confio', 'voltar'];
async function mensagens_decidir({ ids, como, texto, quando: q, caixa } = {}) {
  if (!COMO.includes(como)) throw new Error('Não entendi o que fazer com a mensagem.');
  const d = ler(), set = new Set(Array.isArray(ids) ? ids : []), todos = d.itens.filter(i => set.has(i.id)); if (!todos.length) throw new Error('Essa mensagem não está mais aqui.');
  const em = new Date().toISOString(), r = { ok: true }, regras = d.regras.remetentes, agora = Date.now();
  if (como === 'voltar') {
    const lem = new Set();
    for (const i of todos) { const a = i.antes; if (!a) continue; if (i.fila && i.fila.lembrete) lem.add(i.fila.lembrete);
      i.caixa = a.caixa; i.prioridade = a.prioridade; i.precisa_ia = a.precisa_ia; i.motivos = a.motivos; if (a.fila) i.fila = a.fila; else delete i.fila; if (i.de_email && a.regra !== undefined) { if (a.regra) regras[i.de_email] = a.regra; else delete regras[i.de_email]; }
      for (const x of d.acoes) if ((a.acoes || []).includes(x.id)) { x.estado = 'aguardando_aprovacao'; delete x.decidida; } delete i.antes; }
    gravar(d); for (const id of lem) await tools.TOOLS.cancelar_lembrete({ id }).catch(() => {}); return r;
  }
  // "lembrar", "copiei" e "não precisa" valem só para o que está na fila; mudar de caixa vale para a conversa toda
  const alvo = /^(respondida|dispensada|lembrar)$/.test(como) ? todos.filter(i => espera(i, agora)) : todos; if (!alvo.length) throw new Error('Essa mensagem já saiu da fila.');
  if (como === 'mover' && !DE_VISTA[caixa]) throw new Error('Essa caixa não existe.');
  if (como === 'lembrar') { const t = Date.parse(q); if (!(t > agora)) throw new Error('Esse horário já passou.'); const i = alvo[alvo.length - 1]; r.lembrete = (await tools.TOOLS.criar_lembrete({ texto: curto(`Responder ${nome(i.de)}: ${(i.analise && i.analise.resumo) || i.assunto || i.texto}`, 200), data_hora: q })).id; }
  const ab = acoesDe(d, new Set(alvo.map(i => i.id)));
  for (const i of alvo) {
    i.antes = { caixa: i.caixa, prioridade: i.prioridade, precisa_ia: i.precisa_ia, motivos: i.motivos, fila: i.fila || null, acoes: ab.filter(a => a.origem === i.id).map(a => a.id), regra: i.de_email ? regras[i.de_email] || null : undefined };
    const nova = como === 'golpe' ? 'suspeito' : como === 'confio' ? 'pessoas' : como === 'mover' ? DE_VISTA[caixa] : i.caixa, mudou = nova !== i.caixa;
    if (como === 'mover') { if (caixa === 'espera') i.fila = { como: 'fixada', em }; else if (caixa === 'pessoas') i.fila = { como: 'guardada', em }; else delete i.fila; }
    else if (como === 'golpe') i.fila = { como: 'descartada', em }; else if (como === 'confio') { delete i.fila; if (!i.analise) i.precisa_ia = true; }
    else i.fila = como === 'lembrar' ? { como, em, ate: new Date(q).toISOString(), lembrete: r.lembrete } : { como, em };
    i.caixa = nova; if (nova === 'pessoas' && mudou && !i.analise) i.precisa_ia = true;
    // mudou de caixa: o remetente fica guardado para as próximas (só e-mail tem endereço)
    if ((mudou || como === 'golpe') && i.de_email) { regras[i.de_email] = { caixa: nova, quando: em }; r.remetente = true; i.motivos = [`você classificou este remetente como "${nova}"`]; }
  }
  // o que estava preparado para essas mensagens (resposta, lembrete, pendência) se resolve junto; quem continua na fila mantém a resposta pronta
  if (como !== 'confio' && caixa !== 'espera') for (const a of ab) if (como !== 'lembrar' || a.tipo === 'lembrete') { a.estado = (como === 'respondida' && a.tipo === 'resposta') || como === 'lembrar' ? 'executada' : 'recusada'; a.decidida = em; }
  if (como === 'respondida' && texto) { try { if (electron && electron.clipboard) { electron.clipboard.writeText(String(texto).slice(0, 5000)); r.copiado = true; } } catch (_) {} }
  registrar(d, { tipo: 'fila', como, itens: alvo.length }); gravar(d); r.cx = vista(alvo[alvo.length - 1], Date.now()); return r;
}

/* ---------- para o resto da NOVA ---------- */
const naFila = (d = ler()) => juntar(d).filter(c => c.cx === 'espera').sort(ORDEM);
// ele respondeu pelo Gmail (celular ou PC): sai da fila sozinha
function baixarRespondidas(d, enviados) {
  let n = 0; for (const i of d.itens) if (i.canal === 'email' && espera(i)) { const e = (enviados || []).find(x => Date.parse(x.data) > quando(i) && (x.para || []).includes(i.de_email)); if (e) { i.fila = { como: 'email', em: e.data }; n++; } } return n;
}
module.exports = { TOOLS: { mensagens_ver, mensagens_abrir, mensagens_decidir }, naFila: () => naFila().map(publica), emailNaFila: d => d.itens.some(i => i.canal === 'email' && espera(i)), baixarRespondidas, _t: { espera, pede, grupo, juntar, trechos, noTexto, lembrar, querPC, porque, nome, LIMITE } };

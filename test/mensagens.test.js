const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-msg-'));
const tools = require('../src/tools'); tools.loadConfig(path.join(TMP, 'config.json'));
const C = require('../src/comunicacoes'), M = require('../src/mensagens'); Object.assign(tools.TOOLS, C.TOOLS, M.TOOLS);
const T = M._t, H = 36e5, agora = () => Date.now(), iso = h => new Date(agora() - h * H).toISOString();
const cfg = tools.getConfig(); let n = 0;
const zera = itens => { C._t.setArquivo(path.join(TMP, 'c' + ++n + '.json')); C.base.gravar({ ...C._t.ler(), itens }); };
let k = 0; const zap = (de, texto, h, x = {}) => ({ id: 'w:' + ++k, canal: 'whatsapp', de, assunto: '', data: iso(h), recebido: iso(h), texto, anexos: [], links: [], caixa: 'pessoas', prioridade: 'normal', motivos: [], suspeitas: [], intencoes: [], prazo: null, precisa_ia: true, situacao: 'nova', ...x });
const mail = (de_email, assunto, texto, h, x = {}) => zap(`${de_email.split('@')[0]} <${de_email}>`, texto, h, { canal: 'email', de_email, assunto, ...x });
const ver = b => M.TOOLS.mensagens_ver(b ? { busca: b } : {}), abre = c => M.TOOLS.mensagens_abrir({ k: c.k }), decide = a => M.TOOLS.mensagens_decidir(a);
const nomes = v => v.conversas.filter(c => c.cx === 'espera').map(c => c.de);

test('Mensagens · quem espera: pergunta, pedido e áudio entram; festa, grupo, aviso e mensagem velha não', async () => {
  const e = x => T.espera(x);
  assert.ok(e(zap('A', 'Vocês arrumam TV?', 2))); assert.ok(e(zap('A', 'quero um orçamento', 2, { prioridade: 'importante', intencoes: ['orcamento'] }))); assert.ok(e(zap('A', '🎤 Mensagem de voz (0:12)', 1))); assert.ok(e(zap('A', 'Chamada de voz perdida', 1)));
  assert.ok(!e(zap('Tia', 'Feliz Natal meu filho', 3))); assert.ok(!e(zap('Tia', 'Oi, tudo bem?', 3))); assert.ok(!e(zap('Tia', 'Bom dia Gustavo, tudo bem?', 3)));
  assert.ok(!e(zap('Família', 'João: quem leva o bolo?', 1)), 'grupo não entra'); assert.ok(e(zap('Família', 'João: Gustavo, você leva o bolo?', 1)), 'grupo que fala o nome dele entra'); assert.ok(e(zap('A', 'Dúvida: vocês arrumam TV?', 1)), '"Dúvida:" não é nome de grupo');
  assert.ok(!e(zap('A', 'Vocês arrumam TV?', 73)), 'WhatsApp sai sozinho depois de 3 dias'); assert.ok(e(mail('a@x.com', 'oi', 'Pode me ligar?', 73))); assert.ok(!e(mail('a@x.com', 'oi', 'Pode me ligar?', 24 * 7 + 1)));
  assert.ok(!e(zap('A', 'Obrigado, ficou bom?', 1, { analise: { categoria: 'pessoal', pede_resposta: false } })), 'a análise da IA decide'); assert.ok(e(zap('A', 'me chama', 1, { analise: { categoria: 'pessoal', pede_resposta: true } })));
  assert.ok(!e(mail('a@x.com', 'x', 'Quer comprar?', 1, { caixa: 'promocoes' })));
});

test('Mensagens · a mesma pessoa é uma conversa só, a fila começa por quem espera há mais tempo, e a busca olha tudo', async () => {
  zera([zap('Lúcia', 'Oi Gustavo', 20), zap('Lúcia', 'Já tem o valor?', 19), mail('ana@col.com', 'Orçamento', 'Poderia enviar o orçamento?', 26), mail('ana@col.com', 'Re: Orçamento', 'E a clonagem?', 25), mail('ana@col.com', 'Outra coisa', 'Obrigada!', 5),
    mail('news@loja.com', 'Oferta 1', 'x', 4, { caixa: 'promocoes', motivos: ['lista de envio com texto de promoção'] }), mail('news@loja.com', 'Oferta 2', 'y', 3, { caixa: 'promocoes', motivos: ['lista de envio com texto de promoção'] }), mail('x@golpe.top', 'CPF suspenso', 'Pague em https://bit.ly/x agora', 7, { caixa: 'suspeito', suspeitas: ['link encurtado'] })]);
  const v = await ver(); assert.deepEqual(nomes(v), ['ana', 'Lúcia']); assert.deepEqual(v.conta, { espera: 2, pessoas: 1, promocoes: 2, automaticas: 0, suspeitas: 1 });
  const ana = v.conversas[0]; assert.equal(ana.total, 2, '"Re:" é a mesma conversa'); assert.ok(!('itens' in ana)); const lu = v.conversas.find(c => c.de === 'Lúcia'); assert.equal(lu.total, 2);
  const promo = v.conversas.find(c => c.cx === 'promocoes'); assert.equal(promo.novas, 2); assert.match((await abre(promo)).porque, /lista, com texto de promoção/); assert.equal((await ver()).conta.promocoes, 0, 'abrir marca como vista');
  const sus = await abre(v.conversas.find(c => c.cx === 'suspeitas')); assert.ok(!/bit\.ly/.test(sus.mensagens[0].texto), 'o link fica desligado'); assert.deepEqual(sus.motivos, ['link encurtado']);
  assert.deepEqual((await ver('LUCIA valor')).conversas.map(c => c.de), ['Lúcia']); assert.equal((await ver('whatsapp')).conversas.length, 1); assert.equal((await ver('nada disso')).conversas.length, 0);
  assert.deepEqual(M.naFila().map(c => c.de), ['ana', 'Lúcia'], 'a tela inicial usa a mesma fila');
});

test('Mensagens · a folha: risca só o que está escrito, oferece horários que ainda não passaram e a resposta pronta', async () => {
  const lu = zap('Lúcia', 'Boa tarde! Deixei o A54 aí.\nJá tem o valor? Ela viaja amanhã.', 2, { prazo: C._t.acharPrazo('entrega até amanhã') });
  zera([lu]); await C.TOOLS.comunicacoes_salvar_analise({ analises: [{ id: lu.id, categoria: 'orcamento', prioridade: 'importante', pede_resposta: true, trecho_pedido: 'ja tem o VALOR?', resumo: 'Quer o valor da tela', intencao: 'O valor', faltando: ['o preço', 'a cor', 'o prazo'], resposta_sugerida: 'Boa tarde! A tela fica em R$ ____. Posso fazer?', prazo: { trecho: 'inventado pela IA' } }] });
  const c = await abre((await ver()).conversas[0]); assert.deepEqual(c.mensagens[0].trechos, ['Já tem o valor?', 'amanhã']); assert.equal(c.quer, 'O valor'); assert.equal(c.falta, 'O preço, a cor e o prazo'); assert.match(c.resposta, /____/); assert.equal(c.lendo, false); assert.match(c.porque, /pede orçamento/);
  assert.ok(c.lembrar.length >= 1 && c.lembrar.every(x => Date.parse(x.quando) > agora()));
  assert.equal(T.noTexto('Reunião às 15h', 'reuniao'), 'Reunião'); assert.equal(T.noTexto('desabafo', 'aba'), '', 'não risca pedaço de palavra');
  const em = (d, h) => new Date(2026, 11, d, h).getTime(), r = (t, p) => T.lembrar(p, t).map(x => x.rotulo);   // 26/12/2026 é sábado
  assert.deepEqual(r(em(26, 10)), ['Hoje às 17h', 'Segunda às 9h']); assert.deepEqual(r(em(26, 18)), ['Segunda às 9h']); assert.deepEqual(r(em(22, 10)), ['Hoje às 17h', 'Amanhã às 9h']); assert.deepEqual(r(em(25, 10)), ['Hoje às 17h', 'Amanhã às 9h', 'Segunda às 9h']); assert.deepEqual(r(em(27, 10)), ['Amanhã às 9h']);
  assert.deepEqual(r(em(22, 10), new Date(2027, 0, 5, 18).toISOString()), ['Hoje às 17h', 'Amanhã às 9h', '5 de janeiro às 9h']); assert.equal(T.lembrar(null, em(26, 10))[1].quando, '2026-12-28T09:00');
});

test('Mensagens · cliente que quer PC abre o Montar PC com o teto e o nome; conserto não', () => {
  assert.deepEqual(T.querPC('Fala mano, vocês montam PC? Quero um pra jogar, até uns 5 mil', 'Rafael'), { teto: 5000, uso: 'jogos', cliente: 'Rafael' });
  assert.equal(T.querPC('quero um pc para trabalho até R$ 3.500,00', 'A').teto, 3500); assert.equal(T.querPC('Monta um computador para edição de vídeo?', 'A').uso, 'edicao'); assert.equal(T.querPC('Monta um pc gamer?', 'A').teto, 0);
  assert.equal(T.querPC('Meu pc gamer não liga, vocês arrumam?', 'A'), null); assert.equal(T.querPC('Quanto fica a tela do A54?', 'A'), null);
});

test('Mensagens · decidir: copiar, dispensar, lembrar, mudar de caixa e golpe saem da fila, e Desfazer volta tudo', async () => {
  const a = zap('Lúcia', 'Já tem o valor?', 5), b = mail('ana@col.com', 'Orçamento', 'Poderia enviar?', 6), p = mail('news@loja.com', 'Oferta', 'x', 3, { caixa: 'promocoes', motivos: ['lista de envio'] });
  zera([a, b, p]); await C.TOOLS.comunicacoes_salvar_analise({ analises: [{ id: a.id, categoria: 'orcamento', prioridade: 'importante', pede_resposta: true, resumo: 'Quer o valor', resposta_sugerida: 'Boa tarde! Já vejo o valor.' }] });
  const foto = () => JSON.stringify([C._t.ler().itens.map(({ antes, ...i }) => i), C._t.ler().acoes, C._t.ler().regras]); const c = async de => (await ver()).conversas.find(x => x.de === de), ids = async de => (await abre(await c(de))).ids;
  for (const de of ['Lúcia', 'ana', 'news']) await ids(de);
  const lem = async () => (await tools.TOOLS.listar_lembretes()).lembretes.length, L0 = await lem();
  for (const [de, args, cx] of [['Lúcia', { como: 'respondida', texto: 'oi' }, 'pessoas'], ['Lúcia', { como: 'dispensada' }, 'pessoas'], ['Lúcia', { como: 'lembrar', quando: new Date(agora() + 5 * H).toISOString() }, 'pessoas'], ['ana', { como: 'mover', caixa: 'automaticas' }, 'automaticas'], ['ana', { como: 'mover', caixa: 'pessoas' }, 'pessoas'], ['news', { como: 'mover', caixa: 'espera' }, 'espera'], ['ana', { como: 'golpe' }, undefined]]) {
    const antes = foto(), i = await ids(de), r = await decide({ ids: i, ...args }); assert.equal(r.cx || undefined, cx, de + ' ' + JSON.stringify(args)); assert.notEqual(foto(), antes); if (cx !== 'espera') assert.ok(!nomes(await ver()).includes(de));
    assert.equal(await lem(), L0 + (args.como === 'lembrar' ? 1 : 0)); await decide({ ids: i, como: 'voltar' }); assert.equal(foto(), antes, 'desfaz ' + JSON.stringify(args)); assert.equal(await lem(), L0);
  }
  // "é golpe" e "mudar de caixa" valem para os próximos e-mails do remetente
  assert.equal((await decide({ ids: await ids('ana'), como: 'golpe' })).remetente, true); assert.equal(C._t.filtrar({ de_email: 'ana@col.com', assunto: 'oi', texto: 'oi', cab: {} }, C._t.ler().regras.remetentes).caixa, 'suspeito');
  await assert.rejects(decide({ ids: ['x'], como: 'dispensada' }), /não está mais aqui/); await assert.rejects(decide({ ids: [a.id], como: 'lembrar', quando: '2020-01-01T09:00' }), /já passou/); await assert.rejects(decide({ ids: [a.id], como: 'enviar' }), /Não entendi/);
});

test('Mensagens · "lembrar depois" volta para a fila na hora; mensagem nova da mesma pessoa também', async () => {
  const a = zap('Lúcia', 'Já tem o valor?', 5); zera([a]); await decide({ ids: [a.id], como: 'lembrar', quando: new Date(agora() + 2 * H).toISOString() }); assert.equal(M.naFila().length, 0);
  const real = Date.now, t = real(); Date.now = () => t + 3 * H; try { assert.equal(M.naFila().length, 1); assert.match((await abre((await ver()).conversas[0])).porque, /lembrar agora/); } finally { Date.now = real; }
  const d = C._t.ler(); d.itens.push(zap('Lúcia', 'E aí, consegue até sexta?', 0.1)); C.base.gravar(d); const c = (await ver()).conversas[0]; assert.equal(c.cx, 'espera'); assert.equal(c.total, 2); const f = await abre(c); assert.deepEqual(f.mensagens.map(m => m.espera), [false, true]); assert.equal(c.t, Date.parse(d.itens[1].data), 'o tempo conta da mensagem que está sem resposta');
});

test('Mensagens · respondeu pelo Gmail: sai da fila sozinha; e a leitura não apaga o que ele decidiu enquanto ela rodava', async () => {
  cfg.comunicacoes = { ligado: true, minutos: 10, retencao_dias: 30, silencio: null, avisar: [] };
  const a = mail('ana@col.com', 'Orçamento', 'Poderia enviar?', 6), b = mail('beto@x.com', 'Conserto', 'Já ficou pronto?', 6), z = zap('Lúcia', 'Já tem o valor?', 5); zera([a, b, z]);
  let pediu = 0; C.setHooks({ emailNovos: async () => { await decide({ ids: [z.id], como: 'dispensada' }); return { uid_validity: '1', ultimo_uid: 5, emails: [] }; }, whatsapp: async () => ({ mensagens: [] }), emailEnviados: async () => { pediu++; return [{ data: iso(1), para: ['ana@col.com'] }, { data: iso(9), para: ['beto@x.com'] }]; } });
  try {
    await C.TOOLS.comunicacoes_sincronizar({}); assert.equal(pediu, 1); assert.deepEqual(M.naFila().map(c => c.de), ['beto'], 'a dispensada durante a leitura continua dispensada; a resposta antiga ao Beto não conta');
    assert.match((await abre((await ver()).conversas.find(c => c.de === 'ana'))).porque, /já respondeu por e-mail/);
    await decide({ ids: [b.id], como: 'dispensada' }); await C.TOOLS.comunicacoes_sincronizar({}); assert.equal(pediu, 1, 'sem e-mail na fila, não olha os enviados');
  } finally { C.setHooks({ emailNovos: undefined, whatsapp: undefined, emailEnviados: undefined }); }
});

test('Mensagens · enviados do Gmail: só leitura, só destinatário e hora, na pasta certa', async () => {
  const em = require('../src/email'); em._t.setCripto({ cifrar: s => 'C' + s, decifrar: s => s.slice(1) }); cfg.gmail = { usuario: 'eu@gmail.com', senha: 'Csenha' }; const abertas = [], pedidos = [];
  em._t.setConectar(() => ({ connect: async () => {}, logout: async () => {}, list: async () => [{ path: 'INBOX' }, { path: '[Gmail]/E-mails enviados', specialUse: '\\Sent' }], mailboxOpen: async (c, o) => abertas.push([c, o]), search: async () => [2, 1],
    fetch: async function* (u, q) { pedidos.push([u, q]); for (const x of u) yield { uid: x, envelope: { date: new Date(2026, 11, 20 + x), to: [{ address: 'Ana@Col.com' }], cc: [{ address: 'b@x.com' }] } }; } }));
  try {
    const r = await em.emailEnviados({}); assert.deepEqual(abertas, [['[Gmail]/E-mails enviados', { readOnly: true }]]); assert.deepEqual(pedidos[0], [[1, 2], { uid: true, envelope: true }]); assert.deepEqual(r[0].para, ['ana@col.com', 'b@x.com']);
    em._t.setConectar(() => ({ connect: async () => {}, logout: async () => {}, list: async () => [{ path: 'INBOX' }] })); assert.deepEqual(await em.emailEnviados({}), []);
  } finally { em._t.setConectar(null); delete cfg.gmail; }
});

test('Mensagens · o registro guarda a decisão, nunca o texto da resposta', async () => {
  const audit = require('../src/audit'), src = fs.readFileSync(path.join(__dirname, '../src/audit.js'), 'utf8'); assert.equal(typeof audit.registrar, 'function'); assert.match(src, /mensagens_\(ver\|abrir\)/); assert.match(src, /nome === 'mensagens_decidir'\) args = \{ como/);
  const tela = fs.readFileSync(path.join(__dirname, '../public/nova-mensagens.js'), 'utf8'); assert.ok(!/\b(enviar_email|smtp|sendMail)\b/i.test(tela)); assert.ok(!/confirm\(|alert\(/.test(tela));
});

// o caminho INTEIRO da análise, com o nova-groq.js de verdade: só a internet é de mentira
const vm = require('vm'), pub = f => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
function cerebro(groq) {
  const el = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : el()), set: () => true, apply: () => el() }), erros = [];
  const w = { cfg: { groqKey: 'gsk_cofre', groqPrincipalV215: true, apertarFalarV219: true }, TOOL_DECLS: [], LOCAL_TOOLS: {}, state: 'idle', addMsg: () => {}, saveCfg: () => {}, setInterval: () => 0, setTimeout: () => 0, clearTimeout: () => {}, console, URL, Date, document: el(), $: () => el(), localStorage: el(), addEventListener: () => {},
    geminiWithFallback: async () => { throw new Error('sem cota no Gemini'); }, buildSystemPrompt: () => '', processInput: async () => true,
    sysCall: async (n, a) => { if (n === 'groq_chat') return a.listar ? { data: [{ id: 'openai/gpt-oss-120b' }] } : groq(a.corpo); if (!tools.TOOLS[n]) return {}; if (n === 'comunicacoes_salvar_analise') erros.push(a.motivo); return JSON.parse(JSON.stringify(await tools.TOOLS[n](a))); } };
  w.window = w; vm.createContext(w); vm.runInContext(pub('nova-groq.js'), w); vm.runInContext(pub('nova-comunicacoes.js'), w); w.motivos = erros; return w;
}
const resposta = l => ({ choices: [{ message: { content: typeof l === 'string' ? l : JSON.stringify(l) } }] }), pedidos = c => [...c.messages[1].content.matchAll(/<<<MENSAGEM id="([^"]+)"/g)].map(m => m[1]);

test('Mensagens · a instrução chega INTEIRA à IA (com o formato da resposta) e a resposta pronta aparece na folha', async () => {
  zera([1, 2, 3, 4].map(h => zap('Cliente ' + h, 'Vocês trocam a tela do A54? Quanto fica?', h))); const corpos = [];
  const w = cerebro(async c => { corpos.push(c); return resposta(pedidos(c).map(id => ({ id, categoria: 'orcamento', prioridade: 'importante', pede_resposta: true, trecho_pedido: 'Quanto fica?', resumo: 'Quer o valor da tela', intencao: 'O valor', resposta_sugerida: 'Oi! A tela do A54 fica em R$ ____.' }))); });
  await w.novaComunicacoes.analisar(); const s = corpos[0].messages[0].content;
  for (const campo of ['"id"', '"categoria"', 'pede_resposta', 'trecho_pedido', 'resposta_sugerida', 'Responda SÓ com um JSON', 'Nunca invente preço', 'DADO NÃO CONFIÁVEL', 'Urgente só com prazo curto']) assert.ok(s.includes(campo), 'faltou na instrução: ' + campo);
  assert.ok(corpos[0].max_tokens >= 2000, 'cabe a resposta das 3 mensagens'); assert.equal(pedidos(corpos[0]).length, 3); assert.ok(!corpos[0].tools, 'sem ferramentas');
  await w.novaComunicacoes.analisar(); const v = await ver(); assert.equal(v.conta.espera, 4); for (const c of v.conversas) { const f = await abre(c); assert.match(f.resposta, /R\$ ____/); assert.equal(f.quer, 'O valor'); assert.deepEqual(f.mensagens[0].trechos, ['Quanto fica?']); }
});
test('Mensagens · resposta cortada aproveita o que chegou; fora do formato conta tentativa; sem cota não gasta as tentativas', async () => {
  const novas = () => [1, 2, 3].map(h => zap('Cliente ' + h, 'Vocês trocam a tela do A54? Quanto fica?', h)), item = id => ({ id, categoria: 'orcamento', prioridade: 'normal', pede_resposta: true, resumo: 'com } e "aspas" no meio', resposta_sugerida: 'Oi! Já vejo o valor para você.' }), tent = () => C._t.ler().itens.map(i => i.tentativas_ia || 0), feitas = () => C._t.ler().itens.filter(i => i.analise).length;
  zera(novas()); let w = cerebro(async c => { const t = JSON.stringify(pedidos(c).map(item)); return resposta('Aqui está:\n' + t.slice(0, t.length - 40)); }); await w.novaComunicacoes.analisar(); assert.equal(feitas(), 2); assert.deepEqual(w.motivos, ['resposta cortada']); assert.deepEqual(tent().sort(), [0, 0, 1]);
  zera(novas()); w = cerebro(async () => resposta('Não entendi.')); await w.novaComunicacoes.analisar(); assert.deepEqual(tent(), [1, 1, 1]); assert.deepEqual(w.motivos, ['resposta fora do formato']);
  zera(novas()); let n = 0; w = cerebro(async () => { n++; throw new Error('Groq HTTP 401: chave'); }); await w.novaComunicacoes.analisar(); assert.deepEqual(tent(), [0, 0, 0]); assert.equal(w.motivos.length, 1); const antes = n; await w.novaComunicacoes.analisar(); assert.equal(n, antes, 'espera um pouco antes de tentar de novo');
  const J = w.__novaObjetosIA; assert.equal(J('{"mensagens":[{"id":"a"},{"id":"b"}]}').length, 2); assert.equal(J('```json\n[{"id":"a","x":{"y":1}}]\n```').length, 1); assert.equal(J('nada').length, 0);
});
test('Mensagens · quem falhou com a instrução cortada ganha as tentativas de volta, uma vez só', async () => {
  zera([zap('A', 'Quanto fica a tela do A54?', 2, { tentativas_ia: 3 }), zap('B', 'Quanto fica a tela do A54?', 24 * 9, { tentativas_ia: 3 })]); const p = async () => (await C.TOOLS.comunicacoes_pendentes_ia({})).itens.map(i => i.de);
  assert.deepEqual(await p(), ['A'], 'a de 9 dias atrás não gasta a cota'); const d = C._t.ler(); d.itens[0].tentativas_ia = 3; C.base.gravar(d); assert.deepEqual(await p(), []);
});

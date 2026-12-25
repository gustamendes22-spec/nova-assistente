// Pesquisa do robô em várias fontes: escolha dos sites, fuga de verificação e de site suspeito, cruzamento conferido pelo código
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const TMP = path.join(__dirname, '..', '.tmp-testes', 'robo-pesquisa-' + process.pid); fs.mkdirSync(TMP, { recursive: true });
const tools = require('../src/tools'); tools.setBase?.(TMP);
const RP = require('../src/robo-pesquisa'), T = RP._t, F = require('../src/navegador-fontes');
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const cheia = (frase, n) => [`## Título ${n}`, frase, ...Array.from({ length: 14 }, (_, i) => `Parágrafo ${n}-${i}: ${['azul', 'verde', 'rocha', 'vento', 'ponte', 'livro', 'chuva'].map((x, k) => x + n + (i * 7 + k)).join(' ')} e mais um pouco de texto próprio deste site.`)].join('\n');
const CAFE = 'Beber até 400 mg de cafeína por dia é seguro para a maioria dos adultos saudáveis.';
/* navegador falso: páginas por endereço, resultados por buscador; anota tudo o que foi aberto */
function falso({ resultados = [], paginas = {}, buscador = {}, aberto = false, demora } = {}) {
  const log = [], est = { trabalho: null, fechou: 0 };
  const nav = { ocupado: () => false, aberto: () => aberto, bloqueado: () => false, fechar: async () => { est.fechou++; },
    navegador_trabalho: async o => { log.push(['trabalho', o.estado, o.motivo || '']); est.trabalho = o; },
    buscar: async ({ url }) => { const h = new URL(url).hostname; log.push(['busca', h]); const b = buscador[h]; if (b === 'barrado') return { url, resultados: [], barrado: true }; return { url, barrado: false, resultados: (typeof b === 'object' ? b : resultados).map((u, i) => ({ i, url: u, titulo: 'T' + i, trecho: '' })) }; },
    ler: async ({ url, i, conferir }) => { log.push(['ler', url, i]); if (demora) await demora(url); const p = paginas[url]; if (!p) throw new Error('a página demorou'); if (p.ruim) return p; const fim = p.para || url, mau = conferir(fim); return { url: fim, titulo: p.titulo || 'Página', data: '', texto: p.texto, ...(mau ? { ruim: { motivo: 'redirecionou para um site suspeito', tipo: 'suspeito' } } : {}) }; },
    voltar: async () => { log.push(['voltar']); return true; } };
  return { nav, log, est, abertos: () => log.filter(x => x[0] === 'ler').map(x => new URL(x[1]).hostname) };
}
const ia = r => ({ gemini: async () => r, iaJSON: async s => /buscas/.test(s) ? { buscas: ['segunda busca sobre café'] } : r, dns: async () => ({ Answer: [{ data: '1.2.3.4' }] }), passo() {} });
const usar = (f, r, extra = {}) => { T.zerar(); T.setDep({ nav: () => f.nav, ...ia(r), ...extra }); };
const BOAS = ['https://um.com.br/a', 'https://dois.com.br/a', 'https://tres.org/a', 'https://quatro.net/a', 'https://cinco.com/a', 'https://seis.com/a'];
const boasPag = () => Object.fromEntries(BOAS.map((u, i) => [u, { titulo: 'Site ' + i, texto: cheia(i < 3 ? CAFE : `O café número ${i} tem outra história bem diferente contada aqui.`, 's' + i) }]));
const resposta = (pontos, mais = {}) => ({ titulo: 'Café por dia', resposta: 'Até 400 mg de cafeína por dia é seguro para adultos saudáveis. É o que dizem as páginas lidas.', pontos, divergencias: [], faltou: '', ...mais });

test('em que site dá para confiar: golpe, imitação, aposta e arquivo ficam de fora; site comum passa', () => {
  for (const u of ['http://exemplo.com.br/', 'https://1.2.3.4/x', 'https://a:b@uol.com.br/', 'https://xn--ml-xyz.com/', 'https://promo.xyz/', 'https://baixar-crack.com/', 'https://superbet.com/', 'https://bet365.com/', 'https://betano.bet.br/', 'https://mercadolivre-ofertas.com/', 'https://nubank.seguro-cliente.com/', 'https://site.com.br/arquivo.exe', 'https://site.com.br:8443/']) assert.ok(T.suspeito(u), u);
  for (const u of ['https://g1.globo.com/x', 'https://alphabet.com/', 'https://www.mercadolivre.com.br/', 'https://nubank.com.br/', 'https://pt.wikipedia.org/wiki/Café', 'https://www.gov.br/receitafederal/pt-br', 'https://tibet.com/', 'https://caixa-de-som.com.br/', 'https://blog.nubank.com.br/', 'https://tecnoblog.net/a']) assert.equal(T.suspeito(u), '', u);
  assert.equal(T.dominio('https://noticias.uol.com.br/a'), T.dominio('https://www.uol.com.br')); assert.notEqual(T.dominio('https://saude.gov.br'), T.dominio('https://anvisa.gov.br'));
  assert.equal(F.enderecoReal('https://www.google.com/url?q=https://a.com/b&sa=1'), 'https://a.com/b'); assert.equal(F.enderecoReal('https://duckduckgo.com/l/?uddg=https%3A%2F%2Fa.com%2Fb'), 'https://a.com/b');
});

test('a página atrapalha: verificação de robô, login, erro, golpe e assinatura viram motivo; matéria que só fala de captcha é lida', () => {
  const p = o => ({ titulo: 'Site', corpo: '', texto: 'x'.repeat(3000), tamanho: 4000, ...o });
  assert.equal(F.obstaculo(p()), null); assert.equal(F.obstaculo(p({ corpo: 'O captcha pergunta se você é humano, e eu não sou um robô' })), null);
  assert.equal(F.obstaculo(p({ titulo: 'Just a moment...', texto: '', tamanho: 90 })).tipo, 'verificacao'); assert.equal(F.obstaculo(p({ corpo: 'Verifique que você é humano', texto: '', tamanho: 120 })).tipo, 'verificacao');
  assert.equal(F.obstaculo(p({ texto: 'curto' }), 403).tipo, 'verificacao'); assert.equal(F.obstaculo(p(), 404).tipo, 'erro'); assert.equal(F.obstaculo(p({ senha: true, texto: 'entre' })).tipo, 'login');
  assert.equal(F.obstaculo(p({ corpo: 'Clique em Permitir para continuar' })).tipo, 'suspeito'); assert.match(F.obstaculo(p({ texto: 'Assine', corpo: 'Assine para ler' })).motivo, /assinantes/);
});

test('lê vários sites diferentes, volta quando pede verificação, troca o buscador barrado e não abre site suspeito', async () => {
  const pag = boasPag(); pag['https://um.com.br/a'] = { ruim: { motivo: 'pediu verificação de robô', tipo: 'verificacao' } };
  const f = falso({ resultados: ['https://um.com.br/a', 'https://superbet.com/x', 'https://perigo.com/a', 'https://www.youtube.com/watch?v=1', 'https://dois.com.br/a', 'https://blog.dois.com.br/b', 'https://tres.org/a', 'https://quatro.net/a', 'https://cinco.com/a', 'https://seis.com/a'], paginas: pag, buscador: { 'www.bing.com': 'barrado' } });
  usar(f, resposta([{ texto: 'O limite seguro é de 400 mg por dia.', provas: [{ fonte: 1, trecho: 'Beber até 400 mg de cafeína por dia é seguro' }, { fonte: 2, trecho: 'Beber até 400 mg de cafeína por dia é seguro' }] }]), { dns: async h => ({ Answer: [{ data: h === 'perigo.com' ? '0.0.0.0' : '1.1.1.1' }] }) });
  const passos = [], r = await RP.pesquisar({ pergunta: 'quanto café faz mal por dia', aoMudar: t => passos.push(t), cartaoId: 'c1' });
  assert.equal(r.fontes.length, 5); assert.equal(new Set(f.abertos()).size, f.abertos().length); assert.deepEqual(f.abertos().slice(0, 2), ['um.com.br', 'dois.com.br']);
  for (const h of ['superbet.com', 'perigo.com', 'www.youtube.com', 'blog.dois.com.br']) assert.ok(!f.abertos().includes(h), h);
  assert.equal(f.log.find(x => x[0] === 'busca')[1], 'www.bing.com'); assert.equal(f.log.filter(x => x[1] === 'www.bing.com').length, 1, 'buscador que pediu verificação não é tentado de novo');
  const k = f.log.findIndex(x => x[1] === 'https://um.com.br/a'); assert.equal(f.log[k + 1][0], 'voltar', 'volta aos resultados depois da verificação');
  assert.deepEqual(Object.fromEntries(r.puladas.map(p => [p.site, p.tipo])), { 'superbet.com': 'suspeito', 'perigo.com': 'suspeito', 'um.com.br': 'verificacao' });
  assert.equal(r.confirmados, 1); assert.equal(r.pontos[0].n, 2); assert.equal(f.est.trabalho.ok, true); assert.equal(f.est.fechou, 1, 'fecha o navegador que ela mesma abriu');
  assert.ok(passos.some(p => /DuckDuckGo/.test(p)) && passos.some(p => /Cruzando/.test(p))); const a = RP.andamento(RP.idAtual()); assert.equal(a.cartao, 'c1'); assert.equal(a.total, 5); assert.ok(a.partes.some(p => p.pulada));
});

test('página que leva para outro lugar: site suspeito ou já lido não conta como fonte', async () => {
  const pag = boasPag(); pag['https://um.com.br/a'].para = 'https://premio-gratis.xyz/'; pag['https://dois.com.br/a'].para = 'https://tres.org/a';
  const f = falso({ resultados: ['https://um.com.br/a', 'https://tres.org/a', 'https://dois.com.br/a', 'https://quatro.net/a', 'https://cinco.com/a'], paginas: pag, aberto: true });
  usar(f, resposta([{ texto: 'Vale o limite de 400 mg.', provas: [{ fonte: 1, trecho: 'Beber até 400 mg de cafeína por dia é seguro' }] }]));
  const r = await RP.pesquisar({ pergunta: 'quanto café faz mal' }); assert.deepEqual(r.fontes.map(x => x.site), ['tres.org', 'quatro.net', 'cinco.com']); assert.equal(f.est.fechou, 0, 'o navegador já estava aberto: não fecha');
  assert.match(r.puladas.map(p => p.motivo).join(), /suspeito/);
});

test('o código confere a IA: trecho inventado cai, número que não está na página cai, matéria repetida conta uma vez, divergência só com prova dos dois lados', () => {
  const igual = cheia(CAFE, 'z'), fontes = [{ texto: igual }, { texto: igual.replace('## Título z', '## Outro título') }, { texto: cheia('Mais de 200 mg de cafeína por dia já atrapalha o sono de muita gente.', 'w') }]; T.agrupar(fontes);
  const p = (fonte, trecho) => ({ fonte, trecho }), a = 'Beber até 400 mg de cafeína por dia é seguro', b = 'Mais de 200 mg de cafeína por dia já atrapalha';
  const r = T.conferirResposta({ titulo: 'x', resposta: 'O limite é de 400 mg por dia para adultos saudáveis. Estudos com 9871 pessoas provam isso.', faltou: '', pontos: [
    { texto: 'Até 400 mg é seguro.', provas: [p(1, a), p(2, a)] }, { texto: 'Café cura gripe.', provas: [p(1, 'o café cura a gripe em dois dias de uso')] }, { texto: 'O limite é 750 mg.', provas: [p(1, a)] }, { texto: 'Atrapalha o sono.', provas: [p(3, b), p(9, b)] }],
    divergencias: [{ assunto: 'quanto é demais', lados: [{ diz: '400 mg', provas: [p(1, a)] }, { diz: '200 mg', provas: [p(3, b)] }] }, { assunto: 'preço', lados: [{ diz: 'caro', provas: [p(1, a)] }, { diz: 'barato', provas: [p(2, 'isso não existe na página de jeito nenhum')] }] }] }, fontes);
  assert.deepEqual(r.pontos.map(x => [x.texto, x.n]), [['Até 400 mg é seguro.', 1], ['Atrapalha o sono.', 1]]); assert.equal(r.fala, 'O limite é de 400 mg por dia para adultos saudáveis.'); assert.deepEqual(r.divergencias.map(d => d.assunto), ['quanto é demais']);
  assert.equal(T.conferirResposta({ resposta: 'tudo inventado', pontos: [{ texto: 'x', provas: [p(1, 'nada disso está escrito em lugar algum')] }] }, fontes), null);
});

test('sem IA mostra os trechos e diz que não cruzou; nada legível vira erro claro; cancelar para e solta o navegador; o tempo tem limite', async () => {
  // o Google esconde o endereço (google.com/goto): sem resultado aproveitável, passa para o próximo em vez de parar
  let f = falso({ resultados: BOAS, paginas: boasPag(), buscador: { 'www.bing.com': ['https://www.google.com/goto?url=CAES'] } }); usar(f, null, { gemini: async () => { throw new Error('cota'); }, iaJSON: async () => { throw new Error('cota'); } });
  let r = await RP.pesquisar({ pergunta: 'quanto café faz mal' }); assert.equal(r.semCruzar, true); assert.equal(r.pontos.length, r.fontes.length); assert.match(r.fala, /não consegui cruzar/); assert.equal(r.confirmados, 0);
  f = falso({ buscador: { 'www.google.com': 'barrado', 'www.bing.com': 'barrado', 'html.duckduckgo.com': 'barrado' } }); usar(f, null); await assert.rejects(RP.pesquisar({ pergunta: 'quanto café faz mal' }), /verificação de robô/); assert.equal(RP.ativa(), false); assert.match(f.est.trabalho.motivo, /verificação/);
  const ab = new AbortController(); f = falso({ resultados: BOAS, paginas: boasPag(), demora: async u => { if (/dois/.test(u)) ab.abort(); } }); usar(f, resposta([]));
  await assert.rejects(RP.pesquisar({ pergunta: 'quanto café faz mal', signal: ab.signal }), /cancelada/i); assert.equal(f.abertos().length, 2); assert.equal(f.est.trabalho.motivo, 'Pesquisa cancelada.'); assert.equal(RP.andamento(RP.idAtual()).cancelada, true);
  let t = 0; f = falso({ resultados: BOAS, paginas: boasPag(), demora: async () => { t += 60e3; } }); usar(f, null, { agora: () => t }); r = await RP.pesquisar({ pergunta: 'quanto café faz mal' }); assert.equal(r.fontes.length, 3, 'passou do tempo: cruza o que já leu');
  t = 0; let p = 0; f = falso({ resultados: BOAS, paginas: boasPag(), demora: async () => { t += 60e3; p += 59e3; } }); f.nav.parado = () => p; usar(f, null, { agora: () => t }); r = await RP.pesquisar({ pergunta: 'quanto café faz mal' }); assert.equal(r.fontes.length, 5, 'tempo pausado não conta'); T.setDep({ agora: () => Date.now() });
});

test('robô: "pesquisa X" abre a pesquisa em várias fontes; com o site dito só abre a busca; de longe não mexe na tela', async () => {
  const M = require('../src/robo-tarefas'), R = M._t, robo = require('../src/robo'), d = R.dep, orig = { ...d }; tools.getConfig().robo = { atalhos: [] };
  const p = t => { const e = R.entender(t); return e.passos.map(x => x.acao + ':' + x.alvo + (x.onde ? '@' + x.onde : '')).join(' | ') + (e.resto ? ' >> ' + e.resto : ''); };
  assert.equal(p('pesquisa sobre a história de São Roque e me faz um resumo'), 'investigar:a história de São Roque'); assert.equal(p('pesquise em várias fontes qual o melhor celular até 2 mil e cruza todos os dados'), 'investigar:qual o melhor celular até 2 mil');
  assert.equal(p('investiga por que a conta de luz subiu'), 'investigar:por que a conta de luz subiu'); assert.equal(p('pesquisa como fazer pão e montar uma padaria'), 'investigar:como fazer pão e montar uma padaria'); assert.equal(p('pesquisa café, me faz um resumo e depois abre o gmail'), 'investigar:café | site:https://mail.google.com');
  assert.equal(p('pesquisa receita de bolo no google'), 'pesquisar:receita de bolo@google'); assert.match(p('pesquisa 5 oficinas em São Roque'), /^lista:/); assert.equal(p('pesquisa meu email do banco'), ' >> pesquisa meu email do banco');
  try {
    R.zerar(); d.central = () => ({ iniciar() {}, evento() {}, concluir() {} }); let ped = 0; const feito = { tipo: 'pesquisa', titulo: 'T', fala: 'Oi.', pontos: [], divergencias: [], faltou: '', fontes: [{ site: 'a' }, { site: 'b' }], puladas: [], secoes: [], modelo: 'Luna' };
    d.pesquisa = () => ({ ativa: () => false, ocupado: () => '', pesquisar: async o => { ped++; assert.equal(o.pergunta, 'se colágeno funciona'); assert.equal(R.atual().cartao.estado, 'pesquisando'); return feito; } });
    const r = M.tentar('pesquisa se colágeno funciona'); assert.match(r.resposta, /várias fontes/); await R.atual().promessa; assert.equal(ped, 1); const c = (await M.TOOLS.pedido_estado()).pedido; assert.equal(c.cartao.estado, 'pronto'); assert.equal(c.passos[0].estado, 'feito'); assert.match(c.passos[0].detalhe, /2 fontes/);
    d.pesquisa = () => ({ ativa: () => false, ocupado: () => 'O navegador está ocupado.' }); assert.equal(M.tentar('pesquisa outra coisa qualquer').pedido, undefined); assert.ok((await M.TOOLS.pesquisar_fundo({ assunto: 'outra coisa' })).ocupado);
    robo._t.setRemoto(true); assert.match((await robo.TOOLS.robo_executar({ nome: 'pesquisar_fundo', args: { assunto: 'café' } })).erro, /de longe/);
  } finally { robo._t.setRemoto(false); Object.assign(d, orig); R.zerar(); T.zerar(); }
});

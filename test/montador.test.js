const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-pc-')), B = require('../src/pessoal-base'); B.setBase(path.join(TMP, 'pessoal'));
const P = require('../src/pesquisador'), M = require('../src/montador'), T = M.TOOLS, t = M._t;
test.after(() => { B.setBase(null); fs.rmSync(TMP, { recursive: true, force: true }); });
const op = (produto, preco) => ({ produto, preco, loja: 'KaBuM!', fonte: 'https://www.kabum.com.br/produto/' + produto.length });
const OPCOES = () => ({
  'Processador': [op('Processador AMD Ryzen 5 5500', 500), op('Processador AMD Ryzen 5 5600', 700), op('Processador AMD Ryzen 5 7600', 1200)],
  'Placa-mãe': [op('Placa-Mãe MSI B550M DDR4 mATX', 700), op('Placa-Mãe Gigabyte B650M DDR5', 1100)],
  'Memória RAM': [op('Memória Fury 16GB DDR4 3200', 250), op('Memória Fury 16GB DDR5 5600', 400)],
  'SSD': [op('SSD Kingston 1TB NVMe', 400)], 'Placa de vídeo': [op('Placa de Vídeo RX 7600 8GB', 1600), op('Placa de Vídeo RTX 4060 8GB', 1900)],
  'Fonte': [op('Fonte 500W 80 Plus', 280), op('Fonte 650W 80 Plus', 350)], 'Gabinete': [op('Gabinete Gamer', 230)] });
const cria = (o = {}) => { const opcoes = OPCOES(), ms = P._t.montarPeloCodigo({ montagens: 3, orcamento: 5000 }, opcoes); return M.guardar({ job: 'j', pedido: 'monta um pc gamer até 5000', orcamento: 5000, montagens: ms, opcoes, lista: 'l1', ...o }); };

test('Montar PC · sem dizer quantas, são três opções; o uso muda as peças', () => {
  const f = P.pedidoDeMontagem;
  assert.deepEqual(f('monta um pc gamer até 5 mil'), { qtd: 3, orcamento: 5000 }); assert.equal(f('monta 2 configurações de PC gamer').qtd, 2);
  assert.deepEqual(f('monta 3 configurações de PC para trabalho e estudo até 2500 reais'), { qtd: 3, orcamento: 2500, uso: 'trabalho' }); assert.equal(f('monta um PC para edição de vídeo e 3D até 9 mil').uso, 'edicao');
  assert.equal(f('monta um pc gamer para meu trabalho').uso, undefined, 'gamer vale mais');
  const esc = P._t.planoDeMontagem('x', { qtd: 3, orcamento: 2500, uso: 'trabalho' }); assert.ok(!esc.partes.some(x => /vídeo$/i.test(x.parte))); assert.equal(esc.partes.length, 6); assert.equal(P._t.planoDeMontagem('x', { qtd: 3, orcamento: 5000 }).partes.length, 7);
  const op2 = { 'Processador': [op('Ryzen 5 5600', 700), op('Ryzen 5 5600GT', 850), op('Ryzen 7 5700G', 1100)], 'Placa-mãe': [op('B550M DDR4', 500)], 'Memória RAM': [op('Memória 16GB DDR5', 200), op('Memória 16GB DDR4', 220)], 'SSD': [op('SSD 500GB', 250)], 'Fonte': [op('Fonte 500W', 250)], 'Gabinete': [op('Gabinete micro ATX', 150)] };
  const ms = P._t.montarPeloCodigo({ montagens: 3, orcamento: 3000 }, op2); assert.equal(ms.length, 2); { const maior = P._t.montarPeloCodigo({ montagens: 3, orcamento: 3000 }, { ...op2, 'Processador': [op('Ryzen 5 5600GT', 850)], 'SSD': [op('SSD 500GB', 250), op('SSD 1TB', 400)], 'Memória RAM': [op('Memória 16GB DDR4', 220), op('Memória 32GB DDR4', 450)] }); assert.equal(new Set(maior.map(m => m.total)).size, 3, 'com um processador só, muda a memória e o SSD'); assert.match(maior[0].esc.map(x => x.produto).join(), /32GB.*1TB/); } assert.ok(ms.every(m => /G/.test(m.esc[0].produto.split('5').pop() + 'G') && M.temVideo(m.esc[0].produto)), 'sem placa de vídeo, só processador que dá imagem'); assert.ok(ms.every(m => /DDR4/.test(m.esc[2].produto)), 'B550 é DDR4, mesmo com a DDR5 mais barata');
});
test('Montar PC · vídeo integrado e cooler pelo nome do processador', () => {
  for (const [n, v] of [['Ryzen 5 5600GT', true], ['Ryzen 5 5600', false], ['Ryzen 5 7600', true], ['Ryzen 5 7500F', false], ['Ryzen 5 8400F', false], ['Ryzen 7 8700G', true], ['Ryzen 7 5800X3D', false], ['Intel Core i5-12400F', false], ['Intel Core i5-12400', true], ['Core Ultra 5 225F', false], ['Athlon 3000G', null]]) assert.equal(M.temVideo(n), v, n);
  for (const [n, v] of [['Ryzen 7 5700X', true], ['Ryzen 5 5600X', false], ['Ryzen 5 5600', false], ['Core i5-14600KF', true], ['Core i5-12400F', false], ['Ryzen 5 7600X', true]]) assert.equal(t.semCooler(n), v, n);
});
test('Montar PC · confere o encaixe e separa o que garante do que falta conferir', () => {
  const e = (a) => t.conferir(Object.entries(a).map(([parte, produto]) => ({ parte, produto, preco: 1 }))), ruim = l => l.filter(x => x.ok === false).map(x => x.t), falta = l => l.filter(x => x.ok === null).map(x => x.t);
  const bom = e({ Processador: 'Ryzen 5 5600', 'Placa-mãe': 'B550M DDR4', 'Memória RAM': '16GB DDR4', 'Placa de vídeo': 'RX 7600', Fonte: 'Fonte 600W', Gabinete: 'Gabinete' }); assert.deepEqual([ruim(bom), falta(bom), bom.length], [[], [], 3]);
  assert.match(ruim(e({ Processador: 'Ryzen 5 7600', 'Placa-mãe': 'B550M' }))[0], /O processador é AM5 e a placa-mãe é AM4: não encaixa/);
  assert.match(ruim(e({ 'Placa-mãe': 'B650M', 'Memória RAM': '16GB DDR4' }))[0], /usa DDR5 e a memória é DDR4/); assert.match(ruim(e({ 'Placa de vídeo': 'RTX 4070 Ti', Fonte: 'Fonte 500W' }))[0], /fraca: use uma de 650 W/);
  assert.match(ruim(e({ Processador: 'Ryzen 5 5600', 'Placa de vídeo': '' }))[0], /não vai dar imagem/); assert.match(ruim(e({ 'Placa-mãe': 'X570 ATX DDR4', Gabinete: 'Gabinete Micro ATX' }))[0], /maior do que o gabinete/);
  assert.equal(falta(e({ Processador: 'Processador misterioso', 'Placa-mãe': 'Placa qualquer', Fonte: 'Fonte boa', 'Placa de vídeo': 'RX 7600' })).length, 2); assert.match(falta(e({ Processador: 'Ryzen 7 5700X', 'Placa-mãe': 'B550M DDR4' }))[0], /sem cooler/);
});
test('Montar PC · margem, mão de obra, preço escrito por ele e o aviso de teto', async () => {
  const id = cria(); let p = (await T.montador_ver({ id })).projeto; assert.equal(p.montagens.length, 3); assert.equal(p.nome, 'PC gamer'); assert.ok(p.montagens.every(m => m.encaixa && m.cliente === m.custo && m.sobra === 0));
  const c = p.montagens[0].custo; p = (await T.montador_mudar({ id, margem: '12,5', mao: 'R$ 150' })).projeto; const m = p.montagens[0]; assert.equal(m.cliente, Math.round((c * 1.125 + 150) * 100) / 100); assert.equal(m.sobra, Math.round((m.cliente - c) * 100) / 100); assert.equal(m.acima, Math.max(0, Math.round((m.cliente - 5000) * 100) / 100));
  p = (await T.montador_mudar({ id, montagem: 0, preco: '4.990' })).projeto; assert.deepEqual([p.montagens[0].cliente, p.montagens[0].fixo, p.montagens[0].acima], [4990, true, 0]);
  p = (await T.montador_mudar({ id, montagem: 0, parte: 'Fonte', op: 1 })).projeto; assert.equal(p.montagens[0].fixo, false, 'trocou a peça: o preço volta a ser calculado');
  await assert.rejects(T.montador_mudar({ id, margem: '900' }), /Margem/); await assert.rejects(T.montador_mudar({ id, margem: 'abc' }), /Margem/); await assert.rejects(T.montador_mudar({ id: 'nada' }), /Não achei/);
  assert.equal((await T.montador_ver({ id: cria() })).projeto.margem, 12.5, 'a margem fica para o próximo');
});
test('Montar PC · trocar peça mostra o que não encaixa; peça da loja e "o cliente já tem"', async () => {
  await T.montador_mudar({ id: cria(), margem: 0, mao: 0 }); const id = cria(), v = (await T.montador_ver({ id })).projeto, i = v.montagens.findIndex(m => /5500|5600/.test(m.esc[0].produto)), r = await T.montador_trocas({ id, montagem: i, parte: 'Processador' });
  const x = r.pecas.find(o => /7600/.test(o.produto)); assert.match(x.problema, /não encaixa/); assert.equal(r.pecas.find(o => o.i === r.atual).dif, 0); assert.ok(r.pecas.filter(o => /5500|5600/.test(o.produto)).every(o => !o.problema));
  let p = (await T.montador_mudar({ id, montagem: i, parte: 'Processador', op: x.i, escolhida: i })).projeto; assert.equal(p.montagens[i].encaixa, false); await assert.rejects(T.montador_orcamento({ id, pdf: true }), /não encaixa/);
  p = (await T.montador_mudar({ id, montagem: i, parte: 'Processador', op: r.atual })).projeto; assert.equal(p.montagens[i].encaixa, true);
  p = (await T.montador_mudar({ id, montagem: i, parte: 'Gabinete', peca: { produto: 'Gabinete da loja, preto', preco: '99,90' } })).projeto; const g = p.montagens[i].esc.find(e => e.parte === 'Gabinete'); assert.deepEqual([g.produto, g.preco, g.loja], ['Gabinete da loja, preto', 99.9, 'sua peça']);
  await assert.rejects(T.montador_mudar({ id, montagem: i, parte: 'Gabinete', peca: { produto: '', preco: '10' } }), /nome e o preço/);
  const antes = p.montagens[i].custo; p = (await T.montador_mudar({ id, montagem: i, parte: 'SSD', op: -1 })).projeto; assert.equal(p.montagens[i].custo, Math.round((antes - 400) * 100) / 100); const o = await T.montador_orcamento({ id }); assert.match(o.texto, /Não inclui: SSD\./); assert.ok(!/Kingston 1TB/.test(o.texto));
});
test('Montar PC · o cliente nunca vê custo, loja nem margem; PDF e Telegram; não escreve por cima', async () => {
  const id = cria(), docs = path.join(TMP, 'docs'), tg = []; let html = ''; t.setDep({ docs: () => docs, pdf: async h => { html = h; return Buffer.from('%PDF-1.4'); }, telegram: async (...a) => tg.push(a), abrirArquivo: () => {} });
  await T.montador_mudar({ id, margem: 20, mao: 200, cliente: 'Ana <b>', contato: '(11) 90000-0000', inclui: 'Montagem e testes inclusos.', escolhida: 1 });
  const p = (await T.montador_ver({ id })).projeto, m = p.montagens[1], o = await T.montador_orcamento({ id }); assert.match(o.texto, /^\*Orçamento: PC gamer\*\nPara: Ana <b>\n\n• Processador: /); assert.ok(o.texto.includes(`*Total: ${B.brl(m.cliente)}*`)); assert.match(o.texto, /Válido até \d\d\/\d\d\/\d{4}, enquanto as peças tiverem estoque\.\n\nGSM Assistência Técnica\n\(11\) 90000-0000$/);
  const a = await T.montador_orcamento({ id, pdf: true }), b = await T.montador_orcamento({ id, pdf: true }); assert.notEqual(a.arquivo, b.arquivo); assert.match(path.basename(b.arquivo), /^Orçamento PC - Ana b - \d\d-\d\d-\d{4} \(2\)\.pdf$/); assert.ok(fs.existsSync(a.arquivo));
  await T.montador_orcamento({ id, telegram: true }); assert.equal(tg.length, 1); assert.ok(!/\*/.test(tg[0][3])); assert.ok(html.includes('Ana &lt;b&gt;'), 'nome do cliente não vira código na folha');
  const folha = html.replace(/base64,[^)"]+/g, ''); for (const s of [o.texto, folha, tg[0][3]]) for (const x of ['KaBuM', 'kabum', 'argem', 'usto', '20%', B.brl(m.custo).slice(3), B.brl(m.sobra).slice(3)]) assert.ok(!s.includes(x), 'apareceu para o cliente: ' + x);
});
test('Montar PC · nome curto na linha da peça, sem perder o que confere o encaixe', () => {
  for (const [k, n, r] of [['Processador', 'Processador AMD Ryzen 5 5600, AM4', 'AMD Ryzen 5 5600, AM4'], ['Placa-mãe', 'Placa-Mãe MSI B550M', 'MSI B550M'], ['Placa-mãe', 'Placa Mãe Asus', 'Asus'.length > 5 ? 'Asus' : 'Placa Mãe Asus'], ['Memória RAM', 'Memória Kingston Fury 16GB', 'Kingston Fury 16GB'], ['Memória RAM', 'Memória RAM XPG 16GB', 'XPG 16GB'], ['Placa de vídeo', 'Placa de Vídeo RX 7600', 'RX 7600'], ['Fonte', 'Fonte MSI 550W', 'MSI 550W'], ['Gabinete', 'Gabinete Gamer Rise Mode', 'Rise Mode'], ['SSD', 'SSD Kingston 1TB', 'SSD Kingston 1TB'], ['Processador', 'AMD Ryzen 5', 'AMD Ryzen 5'], ['Fonte', 'Fontes diversas', 'Fontes diversas']]) assert.equal(t.curto(k, n), r, n);
});
test('Montar PC · o formulário tira a parte dele antes de procurar, e o resultado volta com o que ele escreveu', async () => {
  const idas = []; t.setDep({ pesquisar: async a => { idas.push(a.pedido); return { comecou: true, id: 'job9' }; } });
  const r = await T.montador_novo({ uso: 'jogos', teto: '5.000', margem: '15', mao: '200', cliente: 'João' }); assert.equal(r.pecas_ate, 4173); assert.equal(idas[0], 'monta 3 configurações de PC gamer até 4173 reais'); assert.deepEqual(P.pedidoDeMontagem(idas[0]), { qtd: 3, orcamento: 4173 });
  let p = (await T.montador_ver({ id: cria({ job: 'job9', orcamento: 4173 }) })).projeto; assert.deepEqual([p.teto, p.margem, p.mao, p.cliente], [5000, 15, 200, 'João']); p = (await T.montador_ver({ id: cria({ job: 'outro', pedido: 'monta um PC gamer para o Pedro Lima até 5000' }) })).projeto; assert.deepEqual([p.teto, p.cliente], [5000, 'Pedro Lima']);
  await assert.rejects(T.montador_novo({ teto: '300' }), /a partir de R\$ 800/); await assert.rejects(T.montador_novo({ teto: '900', mao: '700' }), /sobram só/); await assert.rejects(T.montador_novo({ teto: '5000', uso: 'x' }), /jogos, trabalho/);
  t.setDep({ pesquisar: async () => ({ ocupado: true, aviso: 'Ainda estou montando a lista "x".' }) }); await assert.rejects(T.montador_novo({ teto: '5000' }), /Ainda estou/);
  for (const [s, n] of [['monta um pc para o trabalho', ''], ['monta um PC para jogar', ''], ['orçamento de pc pro cliente Zé', 'Zé']]) assert.equal(t.nomeCliente(s), n, s);
});

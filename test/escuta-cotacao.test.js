'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const escuta = require('../public/nova-escuta');
const { criarDetector } = require('../public/nova-palmas-detector');
const { _t: cotacao } = require('../src/cotacao-itens');

test('Live exige chamada no começo e distingue os modos de escuta', () => {
  assert.equal(escuta.chamado('NOVA, faça a cotação', 'Nova'), 'faça a cotação');
  assert.equal(escuta.chamado('A Nova pode fazer isso?', 'Nova'), null);
  assert.equal(escuta.chamado('novamente, pode falar', 'Nova'), null);
  assert.equal(escuta.chamado('Nóva Assistente, pausa', 'Nova Assistente'), 'pausa');
  assert.equal(escuta.chamado('nova', 'NOVA'), '');
  assert.equal(escuta.modo(undefined), 'chamar');
  assert.equal(escuta.modo('livre'), 'livre');
  const janela = escuta.criarJanela();
  assert.equal(janela.ativa(100), false);
  janela.abrir(100, 1000); janela.prolongar(700, 1000);
  assert.equal(janela.ativa(1300), true);
  assert.equal(janela.ativa(1700), false);
  janela.abrir(1900, 1000); janela.fechar();
  assert.equal(janela.ativa(1901), false);
});

test('Detector de palmas aceita um par e rejeita pulso isolado, fala e par lento', () => {
  function detectar(picos, persistente) {
    const d = criarDetector();
    let acertos = 0;
    for (let ms=0;ms<2000;ms+=8) {
      const forte = picos.some(t => ms>=t && ms<t+(persistente ? 160 : 16));
      if (d({ agora:ms,rms:forte?.10:.002,pico:forte?.56:.004,agudo:forte?.85:.20 })) acertos++;
    }
    return acertos;
  }
  assert.equal(detectar([160,440]),1);
  assert.equal(detectar([160]),0);
  assert.equal(detectar([160,840]),0);
  assert.equal(detectar([160,440],true),0);
  assert.equal(detectar([160,440,700,960]),1);
});

test('Cotação calcula subtotal em centavos sem inventar frete ou usar estoque desconhecido', () => {
  const oferta = (o={}) => ({ loja:'Loja',url:'https://loja.example.com/produto',moeda:'BRL',preco:19.99,frete:null,estoque:'disponivel',...o });
  const r = cotacao.lerRelatorio(JSON.stringify({itens:[
    { item:'SSD',modelo:'SSD X',quantidade:2,situacao:'confirmado',ofertas:[
      oferta(), oferta({preco:1,estoque:'esgotado'}), oferta({preco:12,estoque:'desconhecido'}), oferta({preco:1,url:'javascript:alert(1)'})] },
    { item:'Memória',situacao:'a_confirmar',ofertas:[oferta()] },
    { item:'Monitor',situacao:'confirmado',ofertas:[oferta({moeda:'USD'}),oferta({preco:null})] }
  ]}));
  assert.equal(r.subtotal,3998);
  assert.equal(r.encontrados,1);
  assert.equal(r.itens[0].ofertas[0].frete,null);
  assert.equal(r.itens[0].ofertas.length,3);
  assert.equal(r.itens[2].ofertas.length,0);
  assert.equal(cotacao.destino('https://127.0.0.1/item'),null);
  assert.match(cotacao.prompt({pedido:'PC',cep:'',orcamento:123456}),/1234\.56/);
});

test('Cotação usa a sessão de anexos do agente escolhido e ferramentas de pesquisa', async t => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { EventEmitter } = require('node:events');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-cotacao-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive:true, force:true }));
  require('../src/tools').loadConfig(path.join(pasta, 'config.json'));
  require('../src/pessoal-base').setBase(pasta);
  const chat = require('../src/chat-agentes');
  const { TOOLS: api } = require('../src/cotacao-itens');
  const C = require('../src/claude')._chat;
  const resposta = JSON.stringify({ itens:[{ item:'Memória', situacao:'a_confirmar', ofertas:[] }] });
  let codex, claude;
  chat._t.setDep({
    atividade: () => null,
    codex: () => ({ async execCodex(o) { codex = o; return { ok:true, texto:resposta, modelo_usado:'codex-falso' }; } }),
    claude: () => ({ ...C, findClaude:async()=> 'claude-falso', kill(){}, spawnClaude(_exe,args,{cwd}) {
      const ch = new EventEmitter(); ch.stdout = new EventEmitter(); ch.stderr = new EventEmitter();
      ch.stdin = { on(){}, end(prompt) {
        claude = { args,prompt,cwd };
        setImmediate(() => {
          ch.stdout.emit('data', JSON.stringify({ type:'result', is_error:false, result:resposta, modelUsage:{ 'claude-falso':{} } }) + '\n');
          ch.emit('close',0);
        });
      } };
      return ch;
    } })
  });
  for (const agente of ['codex','claude']) {
    const { sessao } = await chat.TOOLS.chat_criar({ lados:[agente] });
    const csv = await chat.TOOLS.chat_anexar({ id:sessao.id,nome:'pecas.csv',base64:Buffer.from('item\nDDR5\n').toString('base64') });
    const foto = await chat.TOOLS.chat_anexar({ id:sessao.id,nome:'placa.png',base64:Buffer.from('imagem de teste').toString('base64') });
    const busca = await api.cotacao_iniciar({ id:sessao.id, agente, anexos:[csv.anexo,foto.anexo], pedido:'Cote as peças do anexo' });
    await chat._t.esperar(sessao.id,agente);
    const r = await api.cotacao_resultado(busca);
    assert.equal(r.estado,'pronto');
    assert.equal(r.relatorio.itens[0].situacao,'a_confirmar');
  }
  assert.equal(codex.sandbox,'read-only');
  assert.equal(codex.somentePesquisa,true);
  assert.equal(codex.busca,true);
  assert.equal(codex.imagens.length,1);
  assert.match(codex.prompt,/DDR5/);
  assert.ok(claude.args.includes('--strict-mcp-config'));
  assert.ok(claude.args.includes('Read,Glob,Grep,WebSearch,WebFetch'));
  assert.match(claude.prompt,/placa\.png/);
  assert.ok(fs.existsSync(path.join(claude.cwd,'pecas.csv')));
});

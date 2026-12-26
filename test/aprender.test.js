const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const B=require('../src/pessoal-base');
const A=require('../src/aprender'),visao=require('../src/visao'),{create,intent}=require('../src/operador');
const until=async(fn,m)=>{for(let i=0;i<300;i++){if(await fn())return;await wait(10)}throw Error('O estado esperado não chegou: '+m)};
const base=t=>{const antes=B.base(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'aprender-'));B.setBase(dir);t.after(()=>{B.setBase(antes);fs.rmSync(dir,{recursive:true,force:true})});return dir};
const J={hwnd:7,programa:'sistema',titulo:'Clientes - Sistema',descricao:'Sistema da loja',caminho:'C:\\Loja\\sistema.exe'},M={x:100,y:100,w:800,h:600};
const el=(tipo,nome,x=0,y=0,aid='')=>({tipo,nome,aid,ret:{x:100+x,y:100+y,w:80,h:20}});
const clique=(alvo,t,extra={})=>({ev:'clique',botao:'esquerdo',x:alvo?alvo.ret.x+5:300,y:alvo?alvo.ret.y+5:300,t,janela:J,moldura:M,alvo,...extra});
const texto=(alvo,s,antes='')=>({ev:'texto',janela:J,moldura:M,alvo,texto:s,antes});
const tecla=(teclas,emCampo=false)=>({ev:'tecla',teclas,janela:J,emCampo});
const fora=j=>visao.proibida(j)||visao.terminal(j);
function grava(evs){const p=[],c={fora:false,aviso:''};for(const e of evs)A._t.acrescentar(p,e,c,fora);return {passos:A._t.limpar(p),ctx:c,ver:()=>A._t.limpar(p).map(A.rotulo)}}
test('Aprender · dos cliques e do texto final aos passos que ele lê',()=>{
  const nome=el('Edit','Nome',10,50),tel=el('Edit','Telefone',10,90);
  const g=grava([{ev:'janela',janela:{...J,programa:'chrome',titulo:'Outra'}},{ev:'janela',janela:J},
    clique(el('Button','Novo cliente'),1000),clique(nome,3000),texto(nome,'Mar'),texto(nome,'Marina Alves','Mar'),texto(tel,'(11) 90000-0000'),tecla('enter',true),texto(tel,''),
    clique(el('ListItem','Marina Alves',10,200),9000),clique(el('ListItem','Marina Alves',10,200),9200),clique(null,12000),tecla('ctrl+s'),{...clique(el('MenuItem','Copiar'),15000),botao:'direito'}]);
  assert.deepEqual(g.ver(),['Ir para Sistema da loja','Clicar em “Novo cliente”','Escrever “Marina Alves” em “Nome”','Escrever “(11) 90000-0000” em “Telefone” e apertar Enter','Clicar duas vezes em “Marina Alves”','Clicar em um ponto da janela','Apertar Ctrl + S','Clicar com o botão direito em “Copiar”']);
  assert.ok(!JSON.stringify(g.passos).includes('"t"'));assert.deepEqual(g.passos[5].ponto,{px:.25,py:.333});
  // o Windows não disse a tempo o que havia no clique: se o ponto caiu dentro do campo que recebeu o texto, era para entrar nele
  const noTel=(x,y)=>({...clique(null,1),x,y});
  assert.deepEqual(grava([noTel(150,200),texto(tel,'123')]).ver().slice(1),['Escrever “123” em “Telefone”']);
  assert.deepEqual(grava([noTel(500,500),texto(tel,'123')]).ver().slice(1),['Clicar em um ponto da janela','Escrever “123” em “Telefone”']);
  assert.ok(!JSON.stringify(g.passos).includes('"xy"'));
  // trocar o texto de um campo e colar algo copiado em outro lugar
  assert.deepEqual(grava([clique(nome,1),tecla('ctrl+a',true),texto(nome,'B','A')]).ver().slice(1),['Escrever “B” em “Nome”']);
  assert.deepEqual(grava([clique(nome,1),tecla('ctrl+a',true),tecla('ctrl+c',true),clique(tel,900),tecla('ctrl+v',true),texto(tel,'colado')]).ver().slice(1),['Clicar em “Nome”','Apertar Ctrl + A','Apertar Ctrl + C','Clicar em “Telefone”','Apertar Ctrl + V']);
});
test('Aprender · nunca guarda senha, cartão, banco nem terminal; em documento só o que foi acrescentado',()=>{
  const g=grava([{ev:'senha',janela:J,moldura:M,alvo:{...el('Edit','Entrar'),senha:true}},texto(el('Edit','Senha do Wi-Fi'),'abc123'),texto(el('Edit','PIN'),'4821'),texto(el('Edit','Número'),'4111 1111 1111 1111'),texto(el('Edit','CPF'),'111.444.777-35'),
    clique(el('Button','Pagar'),1,{janela:{...J,programa:'chrome',titulo:'Nubank - Google Chrome'}}),{ev:'janela',janela:{...J,programa:'powershell',titulo:'Windows PowerShell'}},{ev:'texto',janela:{...J,programa:'powershell',titulo:'x'},alvo:el('Edit','x'),texto:'segredo'}]);
  assert.deepEqual(g.ver().slice(1),['Esperar você preencher “Entrar”','Esperar você preencher “Senha do Wi-Fi”','Esperar você preencher “PIN”','Esperar você preencher “Número”','Escrever “111.444.777-35” em “CPF”']);
  assert.doesNotMatch(JSON.stringify(g.passos),/abc123|4821|4111|segredo|Nubank/);assert.match(g.ctx.aviso,/protegida/);
  const doc=el('Document','Editor de texto');
  const d=grava([texto(doc,'Compras\r\nLeite\r\nPão','Compras\r\nLeite')]);assert.equal(d.passos[1].texto,'Pão');assert.equal(d.passos[1].inserir,true);
  assert.equal(grava([texto(doc,'abc','abc def')]).passos.length,0,'só apagar no documento não vira passo');
});
test('Aprender · guarda com nome, reconhece a fala, não repete nome e esquece',t=>{
  const dir=base(t);const passos=[{tipo:'janela',janela:J},{tipo:'digitar',alvo:{tipo:'Edit',nome:'Token',aid:''},texto:'zzz'},{tipo:'clicar',modo:'simples',alvo:{tipo:'Button',nome:'Salvar',aid:''}}];
  assert.throws(()=>A.guardar({nome:' ',passos}),/nome/);assert.throws(()=>A.guardar({nome:'x y',passos:passos.slice(0,1)}),/nenhum passo/);
  const s=A.guardar({nome:'Cadastrar cliente',passos});assert.throws(()=>A.guardar({nome:'cadastra um cliente',passos}),/Já existe/);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,'aprendidas.json'),'utf8'),/zzz/);
  for(const f of ['cadastra cliente','NOVA, cadastre um cliente','repete cadastrar cliente','Operador, faz o cadastrar cliente'])assert.equal(intent(f),'repetir',f);
  for(const f of ['cadastrar cliente novo no site da prefeitura','lista de clientes','cliente'])assert.notEqual(intent(f),'repetir',f);
  for(const f of ['aprende isso','NOVA, aprende isso que eu vou fazer','aprende a lançar uma venda','vou te ensinar uma coisa','grava o que eu vou fazer'])assert.equal(intent(f),'aprender',f);
  for(const f of ['aprende que eu gosto de rock','me ensina a tocar violão','quero aprender inglês','grava isso','aprende a minha voz'])assert.equal(intent(f),'',f);
  assert.equal(A.nomeDoPedido('aprende a lançar uma venda'),'lançar uma venda');assert.equal(A.nomeDoPedido('vou te ensinar a cadastrar cliente.'),'cadastrar cliente');assert.equal(A.nomeDoPedido('aprende isso'),'');
  A.usou(s.id);assert.equal(A.listar()[0].usos,1);A.esquecer(s.id);assert.deepEqual(A.nomes(),[]);assert.equal(intent('cadastra cliente'),'');
});
// um "Windows" de mentira com um formulário; o visao.js é o de verdade
function janelaFalsa(t,{escondido=[],sem=[]}={}){
  const w={feito:[],cursor:{x:500,y:500},campos:{Nome:'',Telefone:''},abertas:[J],y:0,sem:new Set(sem),frente:J};
  const itens=()=>[['Edit','Nome',10,50],['Edit','Telefone',10,90],['Button','Salvar',10,200],['Button','Salvar',600,500],['Button','Excluir cliente',10,300]].filter(i=>!w.sem.has(i[1])&&!escondido.includes(i[1])).map(([tipo,nome,x,y])=>({...el(tipo,nome,x,y+w.y),ativo:true,valor:w.campos[nome]||''}));
  visao.setChamar(async(cmd,a)=>{
    if(cmd==='alvo'||cmd==='alvo_frente')return w.frente;if(cmd==='cursor')return {...w.cursor};if(cmd==='janelas')return {lista:w.abertas};if(cmd==='focar'){w.frente=w.abertas.find(x=>x.hwnd===a.hwnd);w.feito.push('focar');return {}}
    if(cmd==='elementos')return {janela:M,itens:itens(),textos:[]};
    if(cmd==='procurar'){w.feito.push('procurar '+a.d.nome);if(!escondido.includes(a.d.nome))return {achou:false};escondido.splice(escondido.indexOf(a.d.nome),1);return {achou:true,item:{...el('Button',a.d.nome,10,400),ativo:true,valor:''}}}
    if(cmd==='clicar'){w.cursor={x:a.d.ret.x+a.d.ret.w/2,y:a.d.ret.y+a.d.ret.h/2};w.feito.push('clicar '+(a.d.nome||a.d.ret.x+','+a.d.ret.y)+(a.modo==='simples'?'':' '+a.modo));return {x:1,y:1}}
    if(cmd==='digitar'){const s=Buffer.from(a.b64,'base64').toString();w.campos[a.d.nome]=s;w.feito.push('digitar '+a.d.nome+'='+s+(a.inserir?' (inserir)':''));return {via:'campo'}}
    if(cmd==='teclas'){w.feito.push('teclas '+a.teclas);return {}}
  });
  t.after(()=>visao.setChamar(null));return w;
}
const alvo=(tipo,nome,px,py)=>({tipo,nome,aid:'',px,py});
const rapido={sleep:()=>wait(1),check:async()=>{},ui:visao.aprenderUI};
test('Repetir · acha pelo nome mesmo com a tela mudada, rola até o que está fora da vista e espera ele na senha',async t=>{
  const w=janelaFalsa(t,{escondido:['Imprimir']});w.y=140;const feitos=[],ajudas=[];
  await A.repetir([{tipo:'janela',janela:J},{tipo:'digitar',alvo:alvo('Edit','Nome',.06,.1),texto:'João',enter:true},{tipo:'voce',alvo:alvo('Edit','Telefone')},{tipo:'clicar',modo:'simples',alvo:alvo('Button','Imprimir',.1,.9)},{tipo:'clicar',modo:'duplo',alvo:alvo('Button','Salvar',.8,.9)},{tipo:'clicar',modo:'simples',ponto:{px:.5,py:.5}},{tipo:'teclas',teclas:'ctrl+s'}],
    {...rapido,feito:n=>feitos.push(n),ajuda:async m=>{ajudas.push(m);return ''}});
  assert.deepEqual(w.feito,['focar','digitar Nome=João','teclas enter','procurar Imprimir','clicar Imprimir','clicar Salvar duplo','clicar 500,400','teclas ctrl+s']);
  assert.deepEqual(ajudas,['Preencha “Telefone” você mesmo e clique em Continuar.']);assert.deepEqual(feitos,[1,2,3,4,5,6,7]);
  assert.equal(A._t.escolher([{tipo:'Button',nome:'Salvar',ret:{x:110,y:300,w:80,h:20}},{tipo:'Button',nome:'Salvar',ret:{x:700,y:600,w:80,h:20}}],alvo('Button','Salvar',.8,.9),M).ret.x,700,'entre dois iguais, o que está perto de onde ele clicou');
});
test('Repetir · pergunta antes de apagar, para se ele mexer no mouse, e deixa pular o que sumiu',async t=>{
  const w=janelaFalsa(t,{sem:['Relatório']}),confirmar=require('../src/confirmar');const perguntas=[];let resposta=false;
  t.mock.method(confirmar,'pedir',async m=>{perguntas.push(m);return resposta});
  const clica=nome=>({tipo:'clicar',modo:'simples',alvo:alvo('Button',nome,.1,.5)}),ajudas=[];
  await A.repetir([{tipo:'janela',janela:J},clica('Excluir cliente'),clica('Relatório'),clica('Salvar')],{...rapido,feito:n=>{if(n===3)w.cursor={x:1,y:1}},ajuda:async m=>{ajudas.push(m);if(/autorizou/.test(m)){resposta=true;return ''}return /Relatório/.test(m)?'pular':''}});
  assert.equal(perguntas.length,2);assert.match(perguntas[0],/Excluir cliente/);
  assert.equal(ajudas.length,2);assert.match(ajudas[1],/Não achei “Relatório”/);
  assert.deepEqual(w.feito.filter(f=>/^clicar/.test(f)),['clicar Excluir cliente','clicar Salvar']);
  const m=[];await A.repetir([clica('Salvar'),clica('Salvar')],{...rapido,feito:n=>{if(n===1)w.cursor={x:900,y:20}},ajuda:async x=>{m.push(x);return ''}});assert.deepEqual(m,['Você mexeu no mouse. Continue quando quiser.']);
  // banco: nem com a tarefa guardada ("Itaú" com acento escapava da regra antiga)
  for(const x of ['Itaú','Itaú - Google Chrome','itau','Banco Itaú | Início','Nubank','Caixa Econômica'])assert.equal(visao.proibida({titulo:x,programa:'chrome'}),true,x);
  for(const x of ['Capital','Itaúna do Sul - Mapas','Caixa de entrada'])assert.equal(visao.proibida({titulo:x,programa:'chrome'}),false,x);
  w.frente={...J,titulo:'Itaú - Google Chrome'};w.abertas=[w.frente];await assert.rejects(A.repetir([clica('Salvar')],{...rapido,ajuda:async()=>''}),/banco/);
});
// o gravador de mentira: o mesmo formato do PowerShell
function gravadorFalso(t){
  const p=Object.assign(new EventEmitter(),{stdout:Object.assign(new EventEmitter(),{setEncoding(){}}),stderr:new EventEmitter(),morto:false,kill(){p.morto=true}});
  p.diz=o=>p.stdout.emit('data',JSON.stringify(o)+'\n');p.stdin={write(){setTimeout(()=>{p.ultimo?.();p.diz({ev:'fim'})},5)}};
  A._t.setGravador(()=>{setTimeout(()=>p.diz({ev:'pronto'}),5);return p});return p;
}
test('Operador · "aprende isso", confere, guarda, repete perguntando o que muda e entra na fila',async t=>{
  base(t);const w=janelaFalsa(t),p=gravadorFalso(t),janela=[];let chamou=0;
  const o=create({locked:()=>false,intervalo:15,aprender:A,tela:visao.aprenderUI,fora,wait:()=>wait(1),attention:()=>chamou++,compacta:x=>janela.push(x),auto:{resumoTarefa:()=>null},dir:()=>'/tmp',
    sheet:{plan:async()=>({title:'x',cols:[],rows:[],totals:[],moneyCols:[]}),write:async()=>({file:'/tmp/x'})}});
  await o.request({pedido:'aprende a cadastrar cliente'});await until(()=>o.status().gravando,'gravando');assert.deepEqual(janela,[true]);
  p.diz({ev:'janela',janela:J});p.diz(clique(el('Edit','Nome',10,50),1));p.diz(texto(el('Edit','Nome',10,50),'Marina'));
  await until(()=>o.status().done===2,'dois passos');assert.equal(o.status().passos.at(-1).texto,'Escrever “Marina” em “Nome”');
  p.ultimo=()=>p.diz(clique(el('Button','Salvar',10,200),9000));   // o último clique chega junto com o fim
  assert.match(o.pause(),/Parei de gravar/);await until(()=>o.status().state==='revisar','revisão');
  let s=o.status();assert.equal(s.name,'cadastrar cliente');assert.equal(s.passos.length,3);assert.deepEqual(janela,[true,false]);assert.ok(chamou>=1);
  await assert.rejects(o.handle('save',{id:s.id,name:'',passos:[{i:0},{i:1}]}),/nome/);
  await o.handle('save',{id:s.id,name:'cadastrar cliente',passos:[{i:0},{i:1,perguntar:true},{i:2}]});assert.equal(o.status().state,'fim');
  // repetir, junto com outro pedido
  await o.request({pedido:'cadastra cliente e cria uma planilha de gastos'});await until(()=>o.status().state==='dados','dados');
  s=o.status();assert.deepEqual(s.perguntas,[{i:1,campo:'Nome',exemplo:'Marina'}]);assert.equal(s.fila.length,1);assert.deepEqual(w.feito,[]);
  await o.handle('dados',{id:s.id,respostas:{1:'João'}});await until(()=>o.status().kind==='planilha'&&o.status().state==='fim','planilha depois');
  assert.deepEqual(w.feito,['focar','digitar Nome=João','clicar Salvar']);assert.equal(o.status().feitos[0].name,'cadastrar cliente');assert.equal((await o.handle('aprendidas'))[0].usos,1);
  // em branco: não escreve; botão sumido: pede ajuda e aceita pular; cancelar no meio para de verdade
  w.feito.length=0;w.sem.add('Salvar');await o.request({pedido:'faz o cadastrar cliente'});await until(()=>o.status().state==='dados','dados 2');
  await o.handle('dados',{id:o.status().id,respostas:{1:''}});await until(()=>o.status().travou,'travou');assert.match(o.status().msg,/Não achei “Salvar”/);
  await o.handle('pular',{id:o.status().id});await until(()=>o.status().state==='fim','fim pulando');assert.deepEqual(w.feito.filter(f=>!/procurar/.test(f)),['focar']);
  await o.handle('esquecer',{item:(await o.handle('aprendidas'))[0].id});assert.deepEqual(await o.handle('aprendidas'),[]);
});
test('Operador · cancelar a gravação não guarda nada, e o gravador que não abre explica',async t=>{
  base(t);const p=gravadorFalso(t);const o=create({locked:()=>false,aprender:A,fora,auto:{resumoTarefa:()=>null}});
  await o.request({pedido:'aprende isso'});await until(()=>o.status().gravando,'gravando');p.diz(clique(el('Button','Salvar'),1));
  await o.handle('cancel',{id:o.status().id});assert.equal(o.status().state,'cancelada');assert.match(o.status().msg,/Não guardei nada/);await wait(30);assert.deepEqual(A.listar(),[]);
  A._t.setGravador(()=>{setTimeout(()=>{p.stderr.emit('data','bloqueado');p.emit('exit',1)},5);return p});
  await o.request({pedido:'aprende isso'});await until(()=>o.status().state==='erro','erro');assert.match(o.status().msg,/não abriu/);
});

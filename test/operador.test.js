const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {setTimeout:wait}=require('node:timers/promises');
const {create,intent}=require('../src/operador');
const p=require('../src/playlist');
const sheet=require('../src/planilha-viva');
const id=n=>String(n).padStart(22,'0');
const track=(n,name,year=2004)=>({id:id(n),name,artists:[{name:'Grupo Exemplo'}],album:{name:'Disco',release_date:year+'-01-01'}});
const until=async(fn)=>{for(let i=0;i<200;i++){if(await fn())return;await wait(25)}throw Error('O estado esperado não chegou')};
const empty=()=>{};
test('Operador · comandos de voz ou texto e reprodução anterior',()=>{
  for(const s of ['NOVA, monta uma playlist de MPB','Crie uma lista de músicas de rock','playlist: A; B'])assert.equal(intent(s),'spotify');
  for(const s of ['Toca a playlist da loja','Coloca a playlist do carro','Como criar uma planilha?','Não quero criar uma playlist'])assert.equal(intent(s),'');
  assert.equal(intent('Crie uma planilha com os gastos'),'planilha');
  assert.equal(intent('Operador, abra o bloco de notas'),'pc');
  assert.equal(intent('Operador, pausa'),'controle');
});
test('Spotify · gênero, década, repetição e exclusão de gravações ao vivo',async()=>{
  const plan=p.parse('Monta uma playlist com 50 músicas de rock dos anos 2000 sem versões ao vivo');
  assert.equal(plan.count,50);assert.equal(plan.genre,'rock');assert.deepEqual(plan.range,[2000,2009]);
  const calls=[];
  const r=await p.search(plan,{check:empty,step:empty,api:async(method,url)=>{
    assert.equal(method,'GET');const q=new URL(url,'https://example.org').searchParams;
    assert.equal(q.get('q'),'genre:"rock" year:2000-2009');calls.push(q.get('offset'));
    return {tracks:{next:calls.length===1,items:[track(1,'Luz'),track(2,'Luz (Ao vivo)'),track(3,'Luz'),track(4,'Ontem',1994),track(7,'Rio')]}};
  }});
  assert.deepEqual(calls,['0','10']);assert.deepEqual(r.songs.map(t=>t.name),['Luz','Rio']);
});
test('Spotify · respeita nomes, links, autores e ordem, relata ausentes',async()=>{
  const plan=p.parse('Playlist com as músicas: Sol — Grupo Exemplo; Mar de Outro; https://open.spotify.com/track/'+id(20));
  const r=await p.search(plan,{check:empty,step:empty,api:async(_,url)=>url.startsWith('/tracks/')?track(20,'Estrela'):{tracks:{items:[track(1,'Mar'),track(2,'Sol')]}}});
  assert.deepEqual(r.songs.map(t=>t.id),[id(2),id(20)]);assert.deepEqual(r.missing,['Mar de Outro']);
  assert.throws(()=>p.parse('Cria uma playlist com 120 músicas de jazz'),/100/);
});
test('Spotify · somente a revisão local pode gravar e só uma vez mesmo se perder a resposta',async()=>{
  const posts=[];let inserted=false;
  const api=async(m,url,b)=>{
    if(m==='POST')posts.push([url,b]);
    if(url.startsWith('/search'))return {tracks:{items:[track(2,'Azul'),track(3,'Vento')]}};
    if(url==='/me/playlists')return {id:id(7)};
    if(m==='POST'){inserted=true;throw Error('Sem resposta')}
    return {items:inserted?[{item:track(2,'Azul')}]:[]};
  };
  const o=create({locked:()=>false,spotify:{session:()=>1,TOOLS:{spotify_status:async()=>({pode_criar:true})},api}});
  await o.request({pedido:'Crie uma playlist de jazz'});
  await until(()=>o.status().state==='revisar');
  assert.equal(posts.length,0);
  const data={id:o.status().id,selected:[id(2),id(6)],name:'Treino'};
  await assert.rejects(o.handle('save',{...data,id:'velho'}),/mudou/);
  await Promise.all([o.handle('save',data),o.handle('save',data)]);
  await until(()=>o.status().state==='fim');
  assert.deepEqual(posts,[['/me/playlists',{name:'Treino',public:false}],['/playlists/'+id(7)+'/items',{uris:['spotify:track:'+id(2)]}]]);
});
test('Spotify · reconexão, autorização negada e conta trocada',async()=>{
  let auth=false,session=1,write=false;
  const o=create({locked:()=>false,spotify:{session:()=>session,TOOLS:{spotify_status:()=>({pode_criar:auth})},
    api:async m=>{if(m!=='GET')write=true;return {tracks:{items:[track(2,'Azul')]}}}}});
  await o.request({pedido:'Playlist de rock'});await until(()=>o.status().state==='conectar');
  const args={id:o.status().id};auth=true;await o.handle('retry',args);
  await until(()=>o.status().state==='revisar');session++;
  await o.handle('save',{...args,name:'Jazz',selected:[id(2)]});
  await until(()=>o.status().state==='erro');assert.equal(write,false);
});
test('Planilha · salva XLSX com moeda, fórmula, caracteres especiais e conteúdo inerte',async t=>{
  const dir=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'operador-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const table=sheet.manual('Planilha de peças\nPeça;Quantidade;Preço unitário\n=1+4;2;1.500,15\nSSD;3;49,90');
  const rows=[];
  const {file}=await sheet.write(table,{dir,check:empty,progress:i=>rows.push(i),native:null});
  const book=new(require('exceljs').Workbook)();await book.xlsx.readFile(file);
  const ws=book.worksheets[0];
  assert.deepEqual(rows,[1,2]);assert.equal(ws.getCell('A2').value,'=1+4');assert.equal(ws.getCell('A2').formula,undefined);
  assert.equal(ws.getCell('C2').value,1500.15);assert.equal(ws.getCell('D2').result,3000.3);
  assert.equal(ws.getCell('D4').formula,'SUM(D2:D3)');assert.equal(ws.getCell('D4').result,3150);
  assert.equal(ws.views[0].state,'frozen');
});
test('Planilha · pausa antes de gravar e cancelamento entre duas linhas do Excel',async t=>{
  const dir=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'operador-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const sent=[];let closed=false;
  const native={start:async()=>({send:m=>sent.push(m),close:()=>{closed=true}})};
  const table=sheet.manual('Item;Valor\nControle;10\nSuporte;20');
  await assert.rejects(sheet.write(table,{dir,native,progress:empty,check:()=>{if(sent.length===2)throw Error('cancelou')}}),/cancelou/);
  assert.deepEqual(sent[1],{row:2,values:['Controle',10]});assert.equal(sent.length,2);assert.ok(closed);
});
test('Planilha · reaproveita os resultados reais e as fontes de uma pesquisa parcial',async()=>{
  const table={nome:'Resultados',colunas:['Item','Preço'],total:1,linhas:[{valores:{Item:'Disco',Preço:'R$ 149,99'},fonte:'https://example.org'}]};
  const o=create({dir:empty,locked:()=>false,research:{pesquisa_lista:async()=>({id:'j'}),pesquisa_lista_status:async()=>({atual:{id:'j',lista:'l',fim:1,parcial:true,ok:true}})},
    lists:{lista_ver:({lista})=>lista==='l'?table:null},sheet:{write:async()=>({file:'novo.xlsx'})}});
  await o.request({pedido:'Pesquise SSD e crie uma planilha'});await until(()=>o.status().state==='fim');
  assert.deepEqual(o.status().table.rows,[['Disco',149.99,'https://example.org']]);assert.equal(o.status().partial,true);
});
test('Operador · só inicia controle presencial após clique, aceita pausa, orientação e cancelamento',async()=>{
  let started=false,answer='';
  const task={status:'planejando',id:'pc1',etapas:[],etapa:0};
  const auto={resumoTarefa:()=>started?task:null,TOOLS:{tarefa_autonoma:()=>{started=true;return {iniciada:true}},
    tarefa_pausar:()=>{task.status='pausada'},tarefa_continuar:a=>{answer=a.resposta;task.status='executando'},tarefa_cancelar:()=>{task.status='cancelada'}}};
  const o=create({auto,locked:()=>false});
  await o.request({pedido:'Operador, abra dois programas'});assert.equal(started,false);
  const data={id:o.status().id};
  await o.handle('start',data);await until(()=>started);
  await o.handle('pause',data);assert.equal(task.status,'pausada');
  await o.handle('resume',{...data,answer:'Use a outra janela'});assert.equal(answer,'Use a outra janela');
  await o.handle('cancel',data);assert.equal(task.status,'cancelada');
});
test('Windows · impede execução na janela errada e ignora alvos protegidos',async t=>{
  const visao=require('../src/visao');
  const janela={titulo:'Notas',programa:'Notepad',hwnd:7};
  const calls=[];
  visao.setChamar(async cmd=>{
    calls.push(cmd);
    if(cmd==='janelas')return {lista:[janela,{...janela,programa:'WindowsTerminal'},{...janela,titulo:'Banco do Brasil'}]};
    if(cmd==='alvo')return janela;
    return {feito:true};
  });
  t.after(()=>visao.setChamar(null));
  assert.deepEqual(await visao.janelas(),[janela]);
  await visao.focar(janela);
  await assert.rejects(visao.TOOLS.tela_teclas({teclas:'tab'},{...janela,hwnd:8}),/mudou/);
  assert.deepEqual(calls,['janelas','focar','alvo']);
});
test('Voz · só a transcrição final inicia o Operador e o Live não duplica',async t=>{
  const robo=require('../src/robo-tarefas'),tools=require('../src/tools');
  const cmd={fala:'voz-exemplo',texto:'NOVA, monte uma playlist de rock'};
  const run=t.mock.method(tools,'runTool',async()=>({resposta:'Painel'}));
  t.mock.method(require('../src/security'),'isLocked',()=>false);
  t.after(()=>robo._t.zerar());
  await robo.TOOLS.pedido_falando(cmd);assert.equal(run.mock.calls.length,0);
  assert.equal((await robo.TOOLS.pedido_falando({...cmd,fim:true})).resposta,'Painel');
  await robo.TOOLS.pedido_falando({...cmd,fim:true});
  assert.equal(run.mock.calls.length,1);
  assert.deepEqual(run.mock.calls[0].arguments,['operador_iniciar',{pedido:cmd.texto}]);
  assert.match(robo.antesDaFerramenta('fazer_lista',{},cmd.fala).instrucao,/Operador/);
});
test('Windows · pausa e retoma durante o plano, muda de janela, rola e confere a etapa',async t=>{
  const auto=require('../src/autonomia'),visao=require('../src/visao'),tools=require('../src/tools');
  const state={},events=[];
  t.mock.method(tools,'getConfig',()=>state);t.mock.method(tools,'saveConfig',empty);
  t.mock.method(require('../src/security'),'isLocked',()=>false);
  t.mock.method(require('../src/cofre'),'chave',()=>'');
  t.mock.method(require('../src/audit'),'registrar',empty);
  const win={hwnd:4,titulo:'Relatório',programa:'Notepad'};
  const actions=[{tipo:'focar',n:1},{tipo:'rolar',direcao:'baixo'},{tipo:'etapa_ok',prova:'Fim do relatório'}];
  let release;
  const gate=new Promise(r=>{release=r});
  t.mock.method(require('../src/robo-tarefas'),'pensar',async({sistema,valida})=>{
    if(sistema===auto._t.PLANO){await gate;return {dados:valida({etapas:[{texto:'Ler relatório'}]})}}
    return {dados:valida({acao:actions.shift()})};
  });
  visao.setChamar(async(cmd,p)=>{
    if(cmd==='alvo')return win;
    if(cmd==='cursor')return {x:0,y:0};
    if(cmd==='elementos')return {itens:[],textos:['Fim do relatório']};
    if(cmd==='janelas')return {lista:[win]};
    events.push([cmd,p.hwnd,p.teclas]);return {feito:true};
  });
  t.after(()=>visao.setChamar(null));
  const plan=auto.TOOLS.tarefa_autonoma({objetivo:'Vá ao fim do relatório'},true);
  const id=auto.resumoTarefa().id;
  await auto.TOOLS.tarefa_pausar();
  assert.equal(auto.resumoTarefa().status,'pausada');
  await auto.TOOLS.tarefa_continuar();release();
  await plan;await until(()=>!auto._t.rodando);
  assert.equal(auto.resumoTarefa().id,id);
  assert.equal(auto.resumoTarefa().status,'concluida',auto.resumoTarefa().motivo);
  assert.deepEqual(events,[['focar',4,undefined],['teclas',4,'pagedown']]);
});
test('Spotify · quantidades ditadas e seleção de títulos por voz',()=>{
  const a=p.parse('Crie uma playlist com vinte e cinco músicas do gênero rock nacional');
  assert.equal(a.genre,'brazilian rock');assert.equal(a.count,25);
  assert.deepEqual(p.parse('Cria uma playlist com as músicas Azul e Mar').list,['Azul','Mar']);
  assert.deepEqual(p.parse('Playlist:\nAzul e Mar\nOutra faixa').list,['Azul e Mar','Outra faixa']);
});

function liveSpotify({sleep=empty,post,open=empty}={}){
  const items=[],calls=[],pins=[];
  let session=1;
  const spotify={session:()=>session,TOOLS:{
    spotify_status:()=>({pode_criar:true}),
    spotify_abrir:async({url})=>{calls.push('open');assert.equal(url,'https://open.spotify.com/playlist/'+id(77));await open()}
  },api:async(method,path,body)=>{
    if(path.startsWith('/search'))return {tracks:{items:[track(1,'Areia'),track(2,'Ponte'),track(3,'Lago')]}};
    if(path==='/me/playlists'){calls.push('create');assert.equal(body.public,false);return {id:id(77)}}
    if(method==='GET')return {items:items.map(id=>({item:{id}}))};
    const batch=body.uris.map(uri=>uri.split(':')[2]);
    calls.push(batch);
    if(post)return post(items,batch);
    items.push(...batch);return {snapshot_id:'teste'};
  }};
  const o=create({spotify,wait:sleep,pin:v=>pins.push(v),locked:()=>false});
  async function start(live=true){
    await o.request({pedido:'Playlist de rock com 3 músicas'});
    await until(()=>o.status().state==='revisar');
    assert.deepEqual(calls,[]);
    const data={id:o.status().id,live,selected:[id(1),id(3)],name:'Ao vivo'};
    await o.handle('save',data);return data;
  }
  return {o,calls,items,pins,start,swap:()=>session++};
}
test('Playlist ao vivo · abre antes do primeiro envio, aceita pausa, mantém a ordem revisada',async()=>{
  let next;
  const {o,start,items,calls,pins}=liveSpotify({sleep:ms=>ms===950?new Promise(r=>{next=r}):null});
  const data=await start();
  await until(()=>next);
  assert.deepEqual(calls,['create','open',[id(1)]]);
  assert.deepEqual(pins,[true]);assert.equal(o.status().total,2);assert.equal(o.status().done,1);
  assert.deepEqual(o.status().songs.map(s=>s.id),[id(1),id(3)]);
  assert.ok(o.pause());next();await wait(180);
  assert.equal(o.status().paused,true);assert.equal(items.length,1);
  await o.handle('resume',data);await until(()=>o.status().state==='fim');
  assert.deepEqual(items,[id(1),id(3)]);assert.deepEqual(pins,[true,false]);assert.equal(o.status().done,2);
});
test('Playlist ao vivo · parar mantém a playlist acessível e interrompe os próximos envios',async()=>{
  let next;
  const {o,start,items,calls}=liveSpotify({sleep:ms=>ms===950?new Promise(r=>{next=r}):null});
  const data=await start();await until(()=>next);
  await o.handle('cancel',data);next();await wait(60);
  assert.equal(o.status().state,'cancelada');assert.deepEqual(items,[id(1)]);
  await o.handle('open',data);assert.equal(calls.at(-1),'open');
});
test('Playlist ao vivo · erro ao abrir não interrompe e resposta perdida não duplica faixa',async()=>{
  const {o,start,items}=liveSpotify({open:()=>{throw Error('Sem aplicativo')},post:(rows,batch)=>{
    rows.push(...batch);throw Error('Conexão perdida');
  }});
  await start();await until(()=>o.status().state==='fim');
  assert.match(o.status().notice,/aplicativo/);assert.deepEqual(items,[id(1),id(3)]);
});
test('Playlist ao vivo · rejeição por limite aguarda, mudança de conta impede prosseguir',async()=>{
  const delays=[];
  const {o,start,items,swap}=liveSpotify({post:(rows,batch)=>{
    if(!delays.includes(3000))throw Object.assign(Error('Limite'),{code:429,retryAfter:3});
    rows.push(...batch);
  },sleep:ms=>{delays.push(ms);if(ms===950)swap()}});
  await start();await until(()=>o.status().state==='erro');
  assert.match(o.status().msg,/conta mudou/);
  assert.deepEqual(items,[id(1)]);assert.deepEqual(delays,[1000,3000,950]);
});
test('Playlist rápida · um único envio sem abrir ou fixar o painel',async()=>{
  const {o,start,calls,pins}=liveSpotify();
  await start(false);await until(()=>o.status().state==='fim');
  assert.deepEqual(calls,['create',[id(1),id(3)]]);assert.deepEqual(pins,[]);
});
test('Operador · playlist completa começa sozinha com o mouse, e qualquer toque segura; correção refaz a busca',async()=>{
  const {setTimeout:espera}=require('node:timers/promises');
  const pedidos=[];
  const o=create({locked:()=>false,visual:true,ui:{},config:()=>({}),spotify:{session:()=>1,TOOLS:{spotify_status:()=>({pode_criar:true})},
    api:async(m,url)=>{pedidos.push(m+' '+url);if(/type=artist/.test(url))return {artists:{items:[{id:'art1',name:'Grupo Exemplo'}]}};
      return {tracks:{items:[1,2,3,4].map(n=>({...track(n,['Sol','Mar','Rio','Lua'][n-1]),artists:[{id:'art1',name:'Grupo Exemplo'}]}))}}}}});
  await o.request({pedido:'Monta uma playlist do Grupo Exemplo com 4 músicas'});await until(()=>o.status().state==='revisar');
  const s=o.status();assert.equal(s.mode,'visual');assert.ok(s.auto>5&&s.auto<=14);assert.equal(s.entendi,'Músicas de Grupo Exemplo.');
  await o.handle('hold',{id:s.id});assert.ok(!o.status().auto);
  assert.ok(!pedidos.some(p=>p.startsWith('POST')),'nada é criado antes da hora');
  await o.handle('fix',{id:s.id,text:'do Grupo Exemplo, mas sem ao vivo'});await until(()=>o.status().state==='revisar');assert.equal(o.status().songs.length,4);
  assert.ok(o.pause(),'Ctrl+Alt+P também segura a contagem');assert.ok(!o.status().auto);
  await o.handle('cancel',{id:s.id});await espera(5);assert.equal(o.status().state,'cancelada');
});
test('Operador · corrigir só a quantidade mantém o que ela entendeu e traz o número pedido',async()=>{
  const feitas=[],letra=n=>String.fromCharCode(97+n).repeat(3);
  const o=create({locked:()=>false,ui:{},config:()=>({}),think:async x=>{feitas.push(x.titulo);throw Error('não era para precisar')},spotify:{session:()=>1,TOOLS:{spotify_status:()=>({pode_criar:true})},
    api:async(m,url)=>{const q=new URL(url,'https://x.y').searchParams,i=+q.get('offset')||0;if(q.get('type')==='artist')return {artists:{items:[{id:'art1',name:'Grupo Exemplo'}]}};
      return {tracks:{next:i<20,items:Array.from({length:10},(_,k)=>({...track(i+k+1,'Faixa '+letra(i+k)),artists:[{id:'art1',name:'Grupo Exemplo'}]}))}}}}});
  await o.request({pedido:'Monta uma playlist do Grupo Exemplo com 8 músicas'});await until(()=>o.status().state==='revisar');assert.equal(o.status().songs.length,8);
  const corrige=async(text,n)=>{await o.handle('fix',{id:o.status().id,text});await until(()=>o.status().state==='revisar');const s=o.status();assert.equal(s.songs.length,n,text);assert.equal(s.total,n);assert.equal(s.entendi,'Músicas de Grupo Exemplo.')};
  await corrige('só veio 8, eu quero 20 músicas',20);await corrige('coloca mais 5',25);await corrige('só 10',10);assert.deepEqual(feitas,[]);
  await assert.rejects(o.handle('fix',{id:o.status().id,text:'quero 300 músicas'}),/até 100/);
  await o.handle('cancel',{id:o.status().id});
});
test('Operador · organiza a agenda só depois do clique e desfaz o que marcou',async()=>{
  const usadas=[];
  const o=create({locked:()=>false,agenda:{organizar:async()=>({nome:'Agenda',blocos:[{id:'b1',titulo:'A'},{id:'b2',titulo:'B'}],entendi:'2 itens',aviso:''}),gravar:require('../src/agenda-organizar').gravar},
    tool:async(n,a)=>{usadas.push([n,a.titulo||a.id]);return {compromisso:{id:'c-'+a.titulo}}}});
  for(const f of ['organiza minha agenda','NOVA, organize a minha semana','organiza as minhas tarefas'])assert.equal(intent(f),'agenda',f);
  for(const f of ['abre a agenda','organiza minha pasta de downloads','abra o Bloco de Notas e organize minhas tarefas'])assert.notEqual(intent(f),'agenda',f);
  await o.request({pedido:'organiza minha agenda'});await until(()=>o.status().state==='revisar');assert.deepEqual(usadas,[]);
  const d={id:o.status().id};await o.handle('save',{...d,selected:['b2']});await until(()=>o.status().state==='fim');
  assert.deepEqual(usadas,[['agenda_criar','B']]);assert.equal(o.status().desfazer,true);
  await o.handle('undo',d);assert.deepEqual(usadas.at(-1),['agenda_apagar','c-B']);await o.handle('undo',d);assert.equal(usadas.length,2);
});
test('Windows · cancelar sem código para a tarefa do PC, e clicar sem parar no mesmo lugar conta como travado',async t=>{
  const auto=require('../src/autonomia'),visao=require('../src/visao'),tools=require('../src/tools'),state={};
  t.mock.method(tools,'getConfig',()=>state);t.mock.method(tools,'saveConfig',empty);t.mock.method(require('../src/security'),'isLocked',()=>false);
  t.mock.method(require('../src/cofre'),'chave',()=>'');t.mock.method(require('../src/audit'),'registrar',empty);
  // o servidor registra as ferramentas nesta ordem: a de missões entra depois e tinha tomado o nome
  const TOOLS={...auto.TOOLS,...require('../src/trabalho-fluxo').TOOLS};
  state.tarefaAuto={id:'x',objetivo:'teste',status:'pausada',etapas:[],passos:[],etapa:0,acoes:0};
  assert.deepEqual(await TOOLS.tarefa_cancelar({}),{ok:true});assert.equal(auto.resumoTarefa().status,'cancelada');
  const win={hwnd:4,titulo:'To Do',programa:'Todo'};let cliques=0,tela=0;const prompts=[];
  const antes=tools.TOOLS.listar_tarefas;tools.TOOLS.listar_tarefas=async()=>({tarefas:[{texto:'Comprar tela',data:'2026-12-26',hora:''}]});t.after(()=>{tools.TOOLS.listar_tarefas=antes});
  t.mock.method(require('../src/robo-tarefas'),'pensar',async({sistema,valida,prompt})=>{prompts.push(prompt);return {dados:valida(sistema===auto._t.PLANO?{etapas:[{texto:'Abrir a lista'}]}:{acao:{tipo:'clicar',n:1}})}});
  visao.setChamar(async cmd=>{
    if(cmd==='alvo'||cmd==='alvo_frente')return win;if(cmd==='cursor')return {x:0,y:0};if(cmd==='janelas')return {lista:[win]};
    if(cmd==='elementos')return {janela:{x:0,y:0,w:900,h:600},itens:[{tipo:'Button',nome:'Menu',ativo:true,ret:{x:5,y:5,w:40,h:20}}],textos:['Relógio '+tela++]};
    if(cmd==='clicar')cliques++;return {feito:true};
  });
  t.after(()=>visao.setChamar(null));
  await auto.TOOLS.tarefa_autonoma({objetivo:'Abra um programa e organize as tarefas'},true);await until(()=>state.tarefaAuto.etapas[0].tentativas>=1);
  assert.ok(cliques>=3&&cliques<=4,'clicou '+cliques);assert.ok(state.tarefaAuto.passos.some(p=>/mesmo lugar/.test(p.txt)));
  await TOOLS.tarefa_cancelar({});await until(()=>!auto._t.rodando);assert.equal(auto.resumoTarefa().status,'cancelada');
  assert.match(prompts[0],/Tarefas dele: Comprar tela \(26\/12\/2026\)/);
});

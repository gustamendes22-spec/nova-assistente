const test=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const {create}=require('../src/operador');
const {parse}=require('../src/playlist');
const {matchRow}=require('../src/spotify-visual');
const code=i=>String(i).padStart(22,'0');
const tracks=['Linha violeta','Luz amarela'].map((name,i)=>({id:code(i+1),name,artists:[{name:'Grupo Teste'}],album:{name:'Cores',release_date:'2003'}}));
const entry=(nome,tipo='Button',x=10,y=20,valor='')=>({nome,tipo,valor,ret:{x,y,w:80,h:20}});
const field=val=>entry('Buscar músicas ou episódios','Edit',10,100,val);
// como o Spotify de verdade informa ao Windows: o título só aparece no botão de tocar
const row=t=>[entry('Tocar '+t.name+' de '+t.artists[0].name,'Button',20,195),entry(t.artists[0].name,'Hyperlink',50,204),entry(t.album.name,'Hyperlink',250,195),entry('Adicionar à playlist','Button',470,195)];
async function until(predicate){
  for(let i=0;i<100;i++){if(predicate())return;await wait(10)}
  throw Error('Estado esperado não chegou');
}
test('Spotify Visual · intenção de acompanhar não contamina o gênero',()=>{
  for(const phrase of ['e quero acompanhar','no modo visual','quero ver o mouse mexendo','com o mouse']){
    const p=parse('Crie uma playlist de rock '+phrase);
    assert.equal(p.mode,'visual');assert.equal(p.genre,'rock');
  }
  assert.equal(parse('Playlist de jazz no modo rápido').mode,'fast');
  assert.equal(parse('Crie uma playlist de jazz sem versões ao vivo').mode,'live');
});
test('Spotify Visual · só aceita o botão da música certa',()=>{
  const song={name:tracks[0].name,artist:'Grupo Teste',id:code(1),album:'Cores'},acha=(l,s=song)=>matchRow(l,s,field('')),items=row(tracks[0]),mais=y=>items.map(e=>({...e,ret:{...e.ret,y:e.ret.y+y}}));
  assert.equal(acha(items),items[3]);
  assert.equal(acha(items,{...song,artist:'Outro grupo'}),null);assert.equal(acha(items,{...song,name:'Outra música'}),null);
  // a mesma música em dois discos: fica com o disco pedido
  const outra=mais(60);items[2]={...items[2],nome:'Coletânea'};assert.equal(acha([...items,...outra]),outra[3]);
  // o álbum com o nome da música não engana, nem a versão ao vivo; outra remasterização da mesma gravação serve
  const l=nome=>[entry('Tocar '+nome+' de Grupo Teste','Button',20,195),entry('Grupo Teste','Hyperlink',50,204),entry('Linha violeta','Hyperlink',250,195),entry('Adicionar à playlist','Button',470,195)];
  assert.equal(acha(l('Outra faixa')),null);assert.equal(acha(l('Linha violeta (Ao Vivo)')),null);assert.ok(acha(l('Linha violeta - 2013 Remaster')));assert.ok(acha(l('Linha violeta - Remastered 2011')));
  assert.ok(acha([entry('Tocar Filha de Rei de Grupo Teste, Outro','Button',20,195),entry('Adicionar à playlist','Button',470,195)],{...song,name:'Filha de Rei'}));
  // telas que informam o título como texto ou pelo link continuam valendo
  assert.ok(acha([entry('Linha violeta','Text',50,185),entry('Grupo Teste','Hyperlink',50,204),entry('Adicionar','Button',470,195)]));
  assert.ok(acha([entry('Nome diferente','Hyperlink',50,185,'https://open.spotify.com/track/'+code(1)),entry('Adicionar','Button',470,195)]));
});
test('Spotify Visual · tela real do Spotify para Windows: a linha é reconhecida pelo botão de tocar',()=>{
  const e=(tipo,nome,x,y,w,h)=>({tipo,nome,valor:'',ret:{x,y,w,h}});
  const tela=[e('ComboBox','O que você quer ouvir?',698,10,594,60),e('Button','Adicionar a Músicas curtidas',225,945,21,40),e('Button','Tocar Rock internacional',130,90,60,60),
    e('Button','Tocar Bohemian Rhapsody de Queen',151,76,51,51),e('Hyperlink','Queen',241,103,55,25),e('Hyperlink','A Night At The Opera',822,89,168,25),e('Button','Adicionar à playlist',1203,81,121,41),
    e('Button',"Tocar Don't Stop Believin' de Journey",151,146,51,51),e('Hyperlink','Journey',216,173,66,25),e('Hyperlink','The Essential Journey',822,159,173,25),e('Button','Adicionar à playlist',1203,151,121,41),
    e('Button',"Tocar Don't Stop Me Now de Queen",151,216,51,51),e('Hyperlink','Queen',241,243,55,25),e('Hyperlink','Greatest Hits',822,229,106,25),e('Button','Adicionar à playlist',1203,221,121,41),
    e('Button',"See more from Don't Stop Me Now",1294,502,31,37),e('Button','Ver todas as músicas',1294,784,31,37)];
  const acha=(name,artist,album='')=>matchRow(tela,{name,artist,album,id:code(9)},{ret:{x:0,y:-1000,w:0,h:0}});
  assert.equal(acha("Don't Stop Me Now",'Queen','Jazz').ret.y,221);assert.equal(acha("Don't Stop Me Now - Remastered 2011",'Queen').ret.y,221);
  assert.equal(acha('Bohemian Rhapsody','Queen').ret.y,81);assert.equal(acha("Don't Stop Believin'",'Journey').ret.y,151);
  assert.equal(acha('Zombie','The Cranberries'),null);assert.equal(acha("Don't Stop Me Now",'Journey'),null);
});
// Spotify de mentira: a playlist já existe (criada pela conexão); a busca fica embaixo, fora da tela, e aparece com a rodinha
function fixture({interrupt='',lost=false,mutate=false,semBusca=false,rolagem=0,comecaEm=0,relink=false}={}){
  let recusas=interrupt==='alvo'?2:0;
  const log=[],saved=[],posts=[],faltou=[];
  let query='',rolou=0,mouse={x:1,y:1},focuses=0;
  const snapshot=()=>{
    const t=tracks.find(t=>query.startsWith(t.name)),l=[entry('Café da tarde','Text',10,20-rolou),entry('O que você quer ouvir?','Edit',300,2)];
    return semBusca||rolou<rolagem||rolou>rolagem+2?l:[...l,field(query),...(t?row(t):[])];
  };
  const ui={
    windows:async()=>[{programa:'Chrome',hwnd:55},{programa:'Spotify',hwnd:9}],
    focus:async w=>{assert.equal(w.hwnd,9);focuses++},
    cursor:async()=>mouse,
    read:async h=>{
      assert.equal(h,9);
      if(interrupt==='window'){interrupt='';throw Error('A janela do Spotify mudou.')}
      return {items:snapshot(),mouse};
    },
    wheel:async(h,at,delta)=>{assert.deepEqual(at,mouse);log.push('roda '+delta);if(Math.abs(delta)===240)rolou=Math.max(0,Math.min(12,rolou-Math.sign(delta)))},
    hover:async()=>{log.push('meio da página');return mouse={x:450,y:400}},
    move:async(h,e)=>{
      log.push('move '+e.nome);mouse={x:e.ret.x,y:e.ret.y};
      if(interrupt==='song'&&e.nome==='Adicionar à playlist'){interrupt='';o.pause()}
      return mouse;
    },
    click:async(h,e)=>{
      assert.equal(log.at(-1),'move '+e.nome);
      if(recusas-->0){log.push('recusou');throw Error('O alvo do clique mudou.|Button Outro')}
      log.push('click '+e.nome);
      if(e.nome==='Adicionar à playlist'&&!lost){const t=mutate?tracks[1]:tracks.find(t=>query.startsWith(t.name));saved.push(relink?{...t,id:code(90+saved.length)}:t);query=''}
    },
    type:async(h,e,at,value)=>{assert.equal(e.tipo,'Edit');assert.match(e.nome,/Buscar músicas/);log.push('type '+value);query=value}
  };
  const spotify={session:()=>1,TOOLS:{spotify_status:()=>({pode_criar:true}),spotify_abrir:a=>{log.push(a.url||'app');rolou=comecaEm}},
    api:async(method,path,body)=>{
      if(method==='POST'){
        posts.push([path,body]);
        if(path==='/me/playlists'){assert.deepEqual(body,{name:'Café da tarde',public:false});return {id:code(7)}}
        saved.push(...body.uris.map(u=>tracks.find(t=>u.endsWith(t.id))));return {};
      }
      if(path.startsWith('/search'))return {tracks:{items:tracks}};
      if(path.includes('/items?'))return {items:saved.map(item=>({item}))};
      throw Error('Consulta inesperada '+path);
    }};
  const o=create({locked:()=>false,ui,spotify,wait:async()=>{},falhou:(p,c)=>faltou.push([p,c])});
  const start=async()=>{
    await o.request({pedido:'NOVA, crie uma playlist de rock com 2 músicas, quero acompanhar'});
    await until(()=>o.status().state==='revisar');
    assert.equal(o.status().mode,'visual');assert.deepEqual(log,[]);assert.deepEqual(posts,[]);
    await o.handle('save',{mode:'visual',name:'Café da tarde',selected:tracks.map(t=>t.id),id:o.status().id});
  };
  return {o,log,saved,posts,faltou,start,focuses:()=>focuses};
}
const fim=async o=>{await until(()=>o.status().state!=='rodando'||o.status().paused);assert.equal(o.status().state,'fim',o.status().msg)};
test('Spotify Visual · nasce privada e cada música é pesquisada e adicionada com o mouse',async()=>{
  const {o,start,log,saved,posts}=fixture();
  await start();await fim(o);
  assert.deepEqual(posts.map(p=>p[0]),['/me/playlists']);   // nenhuma música pela conexão
  assert.deepEqual(log.filter(s=>s.startsWith('type ')),['type Linha violeta Grupo Teste','type Luz amarela Grupo Teste']);
  assert.equal(log.filter(s=>s==='click Adicionar à playlist').length,2);assert.deepEqual(saved,tracks);
  assert.equal(o.status().done,2);assert.equal(o.status().notice,undefined);
  assert.ok(!log.some(s=>/O que você quer ouvir/.test(s)),'não confunde com a busca geral do Spotify');
});
test('Spotify Visual · passou da busca: chega ao fim da página e volta até achar',async()=>{
  const {o,start,log,saved}=fixture({rolagem:2,comecaEm:9});
  await start();await fim(o);assert.deepEqual(saved,tracks);assert.ok(log.includes('roda 240'));assert.equal(o.status().notice,undefined);
});
test('Spotify Visual · página que se mexe na hora do clique: tenta de novo sem parar para pedir ajuda',async()=>{
  const {o,start,saved,log}=fixture({interrupt:'alvo'});
  await start();await fim(o);assert.deepEqual(saved,tracks);assert.equal(log.filter(s=>s==='recusou').length,2);assert.equal(o.status().notice,undefined);
});
test('Spotify Visual · rola a página até a busca, sem clicar no título',async()=>{
  const {o,start,log,saved}=fixture({rolagem:3});
  await start();await fim(o);
  assert.deepEqual(saved,tracks);assert.ok(log.filter(s=>s==='roda -240').length>=3);
  assert.ok(log.includes('meio da página'));assert.ok(!log.includes('click Café da tarde'));
});
test('Spotify Visual · versão da mesma música com outro código vale; outra música para tudo',async()=>{
  const a=fixture({relink:true});await a.start();await fim(a.o);assert.equal(a.saved.length,2);
  const b=fixture({mutate:true});await b.start();await until(()=>b.o.status().state==='erro');
  assert.equal(b.log.filter(s=>s==='click Adicionar à playlist').length,1);assert.equal(b.o.status().done,0);assert.ok(b.o.status().url);
});
test('Spotify Visual · sem a busca na tela ou sem retorno do clique, confere e termina pela conexão sem duplicar',async()=>{
  const a=fixture({semBusca:true});await a.start();await fim(a.o);
  assert.deepEqual(a.saved,tracks);assert.equal(a.posts.length,3);assert.match(a.o.status().notice,/conexão/);
  assert.match(a.faltou[0][0],/busca/);assert.ok(a.faltou[0][1].tela.some(c=>/O que você quer ouvir/.test(c)));assert.ok(a.faltou[0][1].rastro.some(c=>/não apareceu/.test(c)));
  const b=fixture({lost:true});await b.start();await fim(b.o);assert.deepEqual(b.saved,tracks);
});
test('Spotify Visual · mudança da janela pausa sem acionar outro programa',async()=>{
  const {o,start,log}=fixture({interrupt:'window'});
  await start();await until(()=>o.status().paused);
  await o.handle('cancel',{id:o.status().id});assert.equal(o.status().state,'cancelada');
  assert.ok(!log.some(s=>/click|type/.test(s)));
});
test('Spotify Visual · pausar antes do clique e continuar refaz a busca sem duplicar',async()=>{
  const {o,start,log,saved,focuses}=fixture({interrupt:'song'});
  await start();await until(()=>o.status().paused);
  assert.deepEqual(saved,[]);const antes=focuses();
  await o.handle('resume',{id:o.status().id});await fim(o);
  assert.deepEqual(saved,tracks);assert.ok(focuses()>antes);
  assert.equal(log.filter(s=>s===o.status().url).length,2);
});
test('Spotify Visual · Windows carrega o worker nativo e rejeita uma janela inválida',{skip:process.platform!=='win32'},()=>{
  const fs=require('node:fs'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nova-visual-'));
  try{
    const file=path.join(dir,'test.ps1');
    fs.writeFileSync(file,'\ufeff'+require('../src/visao-worker.ps1.js').replace('__PIDS__',String(process.pid)));
    const r=require('node:child_process').spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-STA','-File',file],
      {encoding:'utf8',timeout:25000,input:'{"id":1,"cmd":"ping"}\n{"id":2,"cmd":"sp_read","hwnd":-1}\n'});
    assert.equal(r.status,0,r.stderr);
    const data=r.stdout.trim().split(/\r?\n/).filter(l=>l.startsWith('{')).map(l=>JSON.parse(l));
    assert.equal(data[0].r.ok,true);
    assert.equal(data[1].ok,false);assert.match(data[1].erro,/janela/i);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

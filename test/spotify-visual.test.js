const test=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const {create}=require('../src/operador');
const {parse}=require('../src/playlist');
const {matchRow}=require('../src/spotify-visual');
const code=i=>String(i).padStart(22,'0');
const tracks=['Linha violeta','Luz amarela'].map((name,i)=>({id:code(i+1),name,artists:[{name:'Grupo Teste'}],album:{name:'Cores',release_date:'2003'}}));
const entry=(nome,tipo='Button',x=10,y=20,valor='')=>({nome,tipo,valor,ret:{x,y,w:80,h:20}});
const field=val=>entry('Buscar músicas e episódios','Edit',10,100,val);
const row=t=>[entry(t.name,'Hyperlink',50,185),entry(t.artists[0].name,'Hyperlink',50,204),entry('Adicionar','Button',470,195)];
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
test('Spotify Visual · só aceita o botão da faixa correta e rejeita gravação ambígua',()=>{
  const song={name:tracks[0].name,artist:'Grupo Teste',id:code(1),album:'Cores'};
  const items=row(tracks[0]);
  assert.equal(matchRow(items,song,field('')),items[2]);
  assert.equal(matchRow(items,{...song,artist:'Outro grupo'},field('')),null);
  assert.equal(matchRow(items.concat(row(tracks[0])),song,field('')),null);
  items[0].valor='https://open.spotify.com/track/'+code(2);
  assert.equal(matchRow(items,song,field('')),null);
});
function fixture({privacy=true,interrupt='',lost=false,mutate=false}={}){
  const log=[],saved=[];
  let view='home',playlist,query='',title='',mouse={x:1,y:1},apiCalls=0,focuses=0;
  const snapshot=()=>{
    const t=tracks.find(t=>query.startsWith(t.name));
    switch(view){
      case 'home':return [entry('Criar playlist ou pasta')];
      case 'menu':return [entry('Playlist Crie uma playlist com músicas ou episódios','MenuItem')];
      case 'blank':return [entry(playlist.name,'Text'),entry('Mais opções para '+playlist.name)];
      case 'options':return [entry('Tornar privada','MenuItem')];
      case 'confirm':return [entry('Tornar privada')];
      case 'edit':return [entry('Nome da playlist','Edit',10,15,title||playlist.name),entry('Salvar')];
      case 'list':return [field(query),...(t?row(t):[])];
    }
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
    move:async(h,e)=>{
      log.push('move '+e.nome);mouse={x:e.ret.x,y:e.ret.y};
      if(interrupt==='song'&&e.nome==='Adicionar'){interrupt='';o.pause()}
      if(interrupt==='pause'){interrupt='';o.pause()}
      return mouse;
    },
    click:async(h,e)=>{
      assert.equal(log.at(-1),'move '+e.nome);
      log.push('click '+e.nome);
      switch(view){
        case 'home':view='menu';break;
        case 'menu':playlist={name:'Minha playlist #7',public:privacy,id:code(7),owner:{id:'me'}};view='blank';break;
        case 'blank':view=e.nome.startsWith('Mais')?'options':'edit';break;
        case 'options':view='confirm';break;
        case 'confirm':playlist.public=false;view='blank';break;
        case 'edit':if(e.nome==='Salvar'){playlist.name=title;view='list'}break;
        case 'list':if(e.nome==='Adicionar'&&!lost)saved.push(mutate?tracks[1]:tracks.find(t=>query.startsWith(t.name)));break;
      }
    },
    type:async(h,e,at,value)=>{
      assert.equal(playlist.public,false);assert.equal(e.tipo,'Edit');
      log.push('type '+value);
      if(view==='edit')title=value;else query=value;
    }
  };
  const spotify={session:()=>1,TOOLS:{spotify_status:()=>({pode_criar:true}),spotify_abrir:a=>log.push(a.url||'app')},
    api:async(method,path)=>{
      assert.equal(method,'GET');apiCalls++;
      if(path.startsWith('/search'))return {tracks:{items:tracks}};
      if(path==='/me')return {id:'me'};
      if(path.startsWith('/me/playlists'))return {items:playlist?[playlist]:[]};
      if(path.includes('/items?'))return {items:saved.map(item=>({item}))};
      return {...playlist};
    }};
  const o=create({locked:()=>false,ui,spotify,wait:async()=>{}});
  const start=async()=>{
    await o.request({pedido:'NOVA, crie uma playlist de rock com 2 músicas, quero acompanhar'});
    await until(()=>o.status().state==='revisar');
    assert.equal(o.status().mode,'visual');assert.deepEqual(log,[]);
    await o.handle('save',{mode:'visual',name:'Café da tarde',selected:tracks.map(t=>t.id),id:o.status().id});
  };
  return {o,log,saved,start,focuses:()=>focuses,apiCalls:()=>apiCalls};
}
test('Spotify Visual · criação, privacidade, teclado e cliques simulados da ponte com API de leitura',async()=>{
  const {o,start,log,saved}=fixture();
  await start();await until(()=>o.status().state!=='rodando'||o.status().paused);
  assert.equal(o.status().state,'fim',o.status().msg);
  assert.deepEqual(log.filter(s=>s.startsWith('type ')),['type Café da tarde','type Linha violeta Grupo Teste','type Luz amarela Grupo Teste']);
  assert.deepEqual(saved,tracks);assert.equal(o.status().done,2);
});
test('Spotify Visual · pausa depois de mover e antes do clique, retoma com nova leitura',async()=>{
  const {o,start,log,focuses}=fixture({interrupt:'pause',privacy:false});
  await start();await until(()=>o.status().paused);
  assert.equal(log.filter(s=>s.startsWith('click')).length,0);
  await o.handle('resume',{id:o.status().id});await until(()=>o.status().state==='fim');
  assert.ok(focuses()>1);assert.equal(log.filter(s=>s.startsWith('click Criar')).length,1);
});
test('Spotify Visual · mudança da janela pausa sem acionar outro programa',async()=>{
  const {o,start,log}=fixture({interrupt:'window'});
  await start();await until(()=>o.status().paused);
  await o.handle('cancel',{id:o.status().id});assert.equal(o.status().state,'cancelada');
  assert.deepEqual(log,['app']);
});
test('Spotify Visual · não repete inclusão sem retorno ou divergente',async()=>{
  for(const opts of [{lost:true},{mutate:true}]){
    const {o,start,log}=fixture(opts);
    await start();await until(()=>o.status().state==='erro');
    assert.equal(log.filter(a=>a==='click Adicionar').length,1);
    assert.equal(o.status().done,0);assert.ok(o.status().url);
  }
});
test('Spotify Visual · retomar antes de Adicionar reabre a playlist alvo sem duplicar',async()=>{
  const {o,start,log,saved}=fixture({interrupt:'song'});
  await start();await until(()=>o.status().paused);
  assert.deepEqual(saved,[]);
  await o.handle('resume',{id:o.status().id});await until(()=>o.status().state==='fim');
  assert.deepEqual(saved,tracks);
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

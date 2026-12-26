// O modo com o mouse de verdade: Windows, mouse e teclado reais, numa janela que imita a playlist do Spotify
// (montada a partir do que o Spotify de verdade informou ao Windows no PC do Gustavo).
// Só roda no Windows (é o que o gerador do instalador usa). Se não der para controlar a área de trabalho, avisa e não vale como teste.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {spawn}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
let electron='';try{electron=require('electron')}catch{}
const DISCO=['Bohemian Rhapsody','Smells Like Teen Spirit','Back In Black','Hotel California - 2013 Remaster','Zombie','Creep',"Don't Stop Me Now"].map((name,k)=>({id:String(k+1).padStart(22,'0'),name,artist:'Banda '+k,album:'Disco '+k}));
test('Spotify · mouse e teclado reais pesquisam e adicionam cada música numa janela do Windows',{skip:process.platform!=='win32'||typeof electron!=='string'||!fs.existsSync(electron),timeout:240000},async t=>{
  const {assemble}=require('../src/spotify-visual'),visao=require('../src/visao');
  const salvas=[],passos=[];
  const srv=http.createServer((q,r)=>{const id=new URL(q.url,'http://x').searchParams.get('id');if(id)salvas.push(id);r.end()});await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
  const exe=path.join(path.dirname(electron),'Spotify.exe');fs.copyFileSync(electron,exe);
  const env={...process.env,NOVA_FALSO:new URLSearchParams({porta:srv.address().port,nome:'Rock internacional',ja:'3',disco:JSON.stringify(DISCO)}).toString()};delete env.ELECTRON_RUN_AS_NODE;
  const app=spawn(exe,[path.join(__dirname,'apoio','janela-falsa.js')],{env,stdio:'ignore'});
  t.after(async()=>{visao.parar();app.kill();srv.close();await wait(1200);try{fs.rmSync(exe,{force:true})}catch{}});
  let janela;for(let i=0;i<60&&!janela;i++){await wait(500);janela=(await visao.janelas().catch(e=>{passos.push(e.message);return []})).find(w=>w.programa==='Spotify')}
  assert.ok(janela,'a janela de teste não abriu: '+passos.slice(-2).join('; '));await wait(1500);
  try{await visao.focar(janela)}catch(e){t.diagnostic('SEM ÁREA DE TRABALHO: '+e.message);return t.skip(e.message)}
  const falhas=[];
  const r=await assemble({id:'P'.repeat(22),name:'Rock internacional',songs:DISCO.map(s=>({...s})),ui:visao.spotifyUI,sleep:wait,ready:async()=>{},revision:()=>0,open:async()=>{},
    report:(e,n,m)=>passos.push(m),paused:async m=>{throw Error('pausou: '+m)},falhou:(p,d)=>falhas.push([p,d.rastro,d.tela.slice(0,60)]),
    api:async(m,url,body)=>{if(m==='POST'){salvas.push(body.uris[0].split(':')[2]);return {}}return {items:salvas.map(id=>({item:{...(DISCO.find(s=>s.id===id)||{name:'errada'}),id}}))}}}).catch(e=>{throw Error(e.message+'\n'+passos.slice(-6).join('\n')+'\n'+JSON.stringify(falhas,null,1).slice(0,6000))});
  t.diagnostic('pelo mouse: '+(DISCO.length-r.pelaConexao)+' de '+DISCO.length);
  assert.equal(r.pelaConexao,0,JSON.stringify(falhas,null,1).slice(0,6000));assert.deepEqual(salvas,DISCO.map(s=>s.id));
});

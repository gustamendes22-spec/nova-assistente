// Mouse e teclado de verdade, em janelas de verdade do Windows. Só roda no Windows (é o que o gerador do instalador usa).
// Tudo neste arquivo só: o Node roda arquivos ao mesmo tempo, e só existe um mouse e uma janela na frente.
// Se não der para controlar a área de trabalho, avisa e não vale como teste.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {spawn}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
let electron='';try{electron=require('electron')}catch{}
const DISCO=['Bohemian Rhapsody','Smells Like Teen Spirit','Back In Black','Hotel California - 2013 Remaster','Zombie','Creep',"Don't Stop Me Now"].map((name,k)=>({id:String(k+1).padStart(22,'0'),name,artist:'Banda '+k,album:'Disco '+k}));
// cópia do Electron com outro nome (o programa de teste) + servidor local; a limpeza é marcada antes de abrir, para um erro não prender o gerador
async function abrirJanela(t,nome,env,aoPedir){
  const visao=require('../src/visao');let app,exe=path.join(path.dirname(electron),nome+'.exe');
  const srv=http.createServer((q,r)=>{aoPedir(new URL(q.url,'http://x').searchParams);r.end()});
  t.after(async()=>{visao.parar();app?.kill();srv.close();srv.closeAllConnections?.();await wait(1200);try{fs.rmSync(exe,{force:true})}catch{}});
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
  fs.copyFileSync(electron,exe);
  const e={...process.env,...env(srv.address().port)};delete e.ELECTRON_RUN_AS_NODE;
  app=spawn(exe,[path.join(__dirname,'apoio','janela-falsa.js')],{env:e,stdio:'ignore'});app.on('error',()=>{});
  const erros=[];let janela;for(let i=0;i<60&&!janela;i++){await wait(500);janela=(await visao.janelas().catch(x=>{erros.push(x.message);return []})).find(w=>w.programa===nome)}
  assert.ok(janela,'a janela de teste não abriu: '+erros.slice(-2).join('; '));await wait(1500);
  try{await visao.focar(janela);return true}catch(x){t.diagnostic('SEM ÁREA DE TRABALHO: '+x.message);t.skip(x.message);return false}
}
test('Spotify · mouse e teclado reais pesquisam e adicionam cada música numa janela do Windows',{skip:process.platform!=='win32'||typeof electron!=='string'||!fs.existsSync(electron),timeout:240000},async t=>{
  const {assemble}=require('../src/spotify-visual'),visao=require('../src/visao');
  const salvas=[],passos=[];
  if(!await abrirJanela(t,'Spotify',porta=>({NOVA_FALSO:new URLSearchParams({porta,nome:'Rock internacional',ja:'3',disco:JSON.stringify(DISCO)}).toString()}),p=>{const id=p.get('id');if(id)salvas.push(id)}))return;
  const falhas=[];
  const r=await assemble({id:'P'.repeat(22),name:'Rock internacional',songs:DISCO.map(s=>({...s})),ui:visao.spotifyUI,sleep:wait,ready:async()=>{},revision:()=>0,open:async()=>{},
    report:(e,n,m)=>passos.push(m),paused:async m=>{throw Error('pausou: '+m)},falhou:(p,d)=>falhas.push([p,d.rastro,d.tela.slice(0,60)]),
    api:async(m,url,body)=>{if(m==='POST'){salvas.push(body.uris[0].split(':')[2]);return {}}return {items:salvas.map(id=>({item:{...(DISCO.find(s=>s.id===id)||{name:'errada'}),id}}))}}}).catch(e=>{throw Error(e.message+'\n'+passos.slice(-6).join('\n')+'\n'+JSON.stringify(falhas,null,1).slice(0,6000))});
  t.diagnostic('pelo mouse: '+(DISCO.length-r.pelaConexao)+' de '+DISCO.length);
  assert.equal(r.pelaConexao,0,JSON.stringify(falhas,null,1).slice(0,6000));assert.deepEqual(salvas,DISCO.map(s=>s.id));
});
// O "aprende isso": o gravador olha cliques reais numa janela, e a NOVA repete com o mouse depois que a tela mudou de lugar.
test('Aprender · grava cliques e textos reais numa janela do Windows e repete com a tela mudada',{skip:process.platform!=='win32'||typeof electron!=='string'||!fs.existsSync(electron),timeout:240000},async t=>{
  const A=require('../src/aprender'),visao=require('../src/visao'),ui=visao.aprenderUI,salvos=[];
  let g;t.after(()=>g?.parar());
  if(!await abrirJanela(t,'SistemaTeste',porta=>({NOVA_PAGINA:'formulario.html',NOVA_FALSO:'porta='+porta}),p=>{if(p.has('nome'))salvos.push([p.get('nome'),p.get('fone'),p.get('senha')])}))return;
  const acha=async(tipo,nome)=>{for(let i=0;i<20;i++){const x=(await ui.ler()).itens.find(x=>x.tipo===tipo&&x.nome.startsWith(nome));if(x)return x.n;await wait(300)}throw Error('não vi '+nome+': '+visao._t.ultimo.itens.map(x=>x.tipo+' '+x.nome).join(', '))};
  g=A.gravar({fora:j=>visao.proibida(j)||visao.terminal(j)});await g.comecou;await wait(1200);
  await ui.clicar(await acha('Button','Novo cliente'));await wait(900);
  await ui.clicar(await acha('Edit','Nome'));await wait(400);await ui.digitar(await acha('Edit','Nome'),'Marina Alves',false);await wait(500);
  await ui.clicar(await acha('Edit','Telefone'));await wait(400);await ui.digitar(await acha('Edit','Telefone'),'(11) 90000-0000',false);await wait(500);
  await ui.clicar(await acha('Edit','Senha'));await wait(500);await ui.teclas('a b c');await wait(400);
  await ui.clicar(await acha('Button','Salvar cadastro'));await wait(900);
  const passos=await g.parar();g=null;const ver=passos.map(A.rotulo);t.diagnostic('passos: '+ver.join(' | '));
  assert.deepEqual(salvos,[['Marina Alves','(11) 90000-0000','3']]);
  assert.deepEqual(ver.slice(1),['Clicar em “Novo cliente”','Escrever “Marina Alves” em “Nome”','Escrever “(11) 90000-0000” em “Telefone”','Esperar você preencher “Senha do portal”','Clicar em “Salvar cadastro”']);
  assert.equal(passos[0].tipo,'janela');assert.equal(passos[0].janela.programa,'SistemaTeste');assert.doesNotMatch(JSON.stringify(passos),/abc/);
  // de novo, com outro nome, a tela em outro lugar e o botão de salvar fora da vista
  passos[2].texto='João Reis';const ajudas=[];
  await A.repetir(passos,{ui,sleep:wait,check:async()=>{},ajuda:async m=>{ajudas.push(m);if(ajudas.length>3)throw Error('parou: '+ajudas.join(' / '));
    if(/Senha/.test(m)){await ui.clicar(await acha('Edit','Senha'));await wait(400);await ui.teclas('d e')}return ''}});
  await wait(900);t.diagnostic('ajudas: '+ajudas.join(' | '));
  assert.deepEqual(salvos[1],['João Reis','(11) 90000-0000','2'],ajudas.join(' | '));assert.equal(ajudas.length,1);
});
async function cenasWhats(t,abre){
  const Z=require('../src/whatsapp-escrever'),tools=require('../src/tools'),visao=require('../src/visao'),visto={abriu:[],texto:'',enviou:0},diag=[],salva=tools.saveConfig,cfg=tools.getConfig(),antes=cfg.whatsNomes;
  tools.saveConfig=()=>{};Z._t.dep.gravar=d=>diag.push(d);t.after(()=>{tools.saveConfig=salva;cfg.whatsNomes=antes;delete Z._t.dep.gravar});
  if(!await abre(p=>{if(p.has('abriu'))visto.abriu.push(p.get('abriu'));if(p.has('texto'))visto.texto=p.get('texto');if(p.has('enviou'))visto.enviou++}))return;
  const passos=[],faz=(contato,texto)=>Z.escrever({contato,texto},{aoMudar:x=>passos.push(x)}).catch(async e=>{let l={};try{l=await visao.whatsUI.ler()}catch(x){l={erro:x.message}}throw Object.assign(Error((e.detalhe||e.message)+'\n'+JSON.stringify({paginas:l.paginas,campos:(l.itens||[]).map(i=>[i.tipo,i.nome,i.valor,i.ret]),textos:(l.rotulos||[]).map(i=>[i.nome,i.ret]),erro:l.erro}).slice(0,5000)),{curto:e.message})});
  const r=await faz('avó','Já estou indo');await wait(700);assert.equal(r.escrito,true);assert.deepEqual(visto.abriu,['Vó ❤️']);assert.equal(visto.texto.trim(),'Já estou indo');assert.equal(r.conferido,true,JSON.stringify(diag).slice(0,3000));
  await assert.rejects(faz('Marina','oi'),e=>/Marina Alves, Marina Souza/.test(e.curto)||assert.fail(e.message));
  await assert.rejects(faz('Pedro','novo'),e=>/rascunho/.test(e.curto)||assert.fail(e.message));
  await assert.rejects(faz('Fulano','oi'),e=>/Não achei “Fulano”/.test(e.curto)||assert.fail(e.message));
  await wait(500);const l=await visao.whatsUI.ler();t.diagnostic('whatsapp: '+passos.join(' | ')+' · páginas '+l.paginas+' · busca '+JSON.stringify(l.itens.find(i=>i.tipo==='Edit')?.ret)+' janela '+JSON.stringify(l.janela.ret));assert.equal(visto.enviou,0,'nada pode ser enviado');assert.equal(visto.texto.trim(),'Já estou indo');
}
test('WhatsApp · acha a pessoa, confere a conversa e escreve com o mouse, sem nunca enviar',{skip:process.platform!=='win32'||typeof electron!=='string'||!fs.existsSync(electron),timeout:240000},t=>
  cenasWhats(t,ver=>abrirJanela(t,'WhatsAppTeste',porta=>({NOVA_PAGINA:'whatsapp-falso.html',NOVA_FALSO:'porta='+porta}),ver)));
// programa de teste com o navegador por dentro: monta, abre e coloca na frente
async function abrirWeb(t,ver,{comando,exe,programa}){
  const visao=require('../src/visao'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nova-web-')),apoio=path.join(__dirname,'apoio');let app;
  const srv=http.createServer((q,r)=>{if(q.url.startsWith('/pagina')){r.setHeader('content-type','text/html; charset=utf-8');return r.end(fs.readFileSync(path.join(apoio,'whatsapp-falso.html')))}ver(new URL(q.url,'http://x').searchParams);r.end()});
  t.after(async()=>{visao.parar();app?.kill();srv.close();srv.closeAllConnections?.();await wait(1500);try{fs.rmSync(dir,{recursive:true,force:true})}catch{}});await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PSModulePath$/i.test(k))),[cmd,...args]=comando(dir,apoio);
  const [cod,feito]=await new Promise(ok=>{let s='';const p=spawn(cmd,args,{env});p.stdout.on('data',d=>s+=d);p.stderr.on('data',d=>s+=d);p.on('error',e=>ok([1,e.message]));p.on('close',c=>ok([c,s]))});
  const pula=m=>{t.diagnostic('SEM PROGRAMA DE TESTE: '+m);t.skip('não montou o programa de teste');return false};
  if(cod||!fs.existsSync(exe(dir)))return pula(cod+' '+(feito.split('\n').filter(l=>/error/i.test(l)).slice(0,4).join(' ')||feito.slice(-500)));
  const porta=srv.address().port;app=spawn(exe(dir),[],{cwd:path.dirname(exe(dir)),env:{...env,NOVA_URL:`http://127.0.0.1:${porta}/pagina?porta=${porta}`,WEBVIEW2_USER_DATA_FOLDER:path.join(dir,'dados')},stdio:'ignore'});app.on('error',()=>{});
  let j;for(let i=0;i<60&&!j;i++){await wait(500);j=(await visao.janelas().catch(()=>[])).find(w=>w.programa===programa)}
  if(!j)return pula('a janela não abriu, saída '+app.exitCode);await wait(4000);
  try{await visao.focar(j);return true}catch(x){t.diagnostic('SEM ÁREA DE TRABALHO: '+x.message);t.skip(x.message);return false}
}
test('WhatsApp · o mesmo num programa com navegador por dentro (WebView2)',{skip:process.platform!=='win32',timeout:300000},t=>cenasWhats(t,ver=>abrirWeb(t,ver,{programa:'WhatsAppWeb',exe:d=>path.join(d,'WhatsAppWeb.exe'),
  comando:(d,a)=>['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(a,'janela-webview.ps1'),'-Pasta',d]})));
test('WhatsApp · o mesmo com o navegador numa janela solta (WinUI), como o WhatsApp do Windows',{skip:process.platform!=='win32',timeout:600000},t=>cenasWhats(t,ver=>abrirWeb(t,ver,{programa:'WhatsAppWinUI',exe:d=>path.join(d,'pronto','WhatsAppWinUI.exe'),
  comando:(d,a)=>{fs.cpSync(path.join(a,'winui'),path.join(d,'p'),{recursive:true});return ['dotnet','build',path.join(d,'p','WhatsAppWinUI.csproj'),'-c','Release','-p:Platform=x64','-o',path.join(d,'pronto'),'-v','m','--nologo']}})));
test('Ícones · o Windows abre o cavalo em todos os arquivos, e a bandeja aceita os dois',{skip:process.platform!=='win32'||typeof electron!=='string'||!fs.existsSync(electron),timeout:60000},async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nova-icones-')),saida=path.join(dir,'r.json'),pacote=path.join(dir,'app.asar');t.after(()=>{try{fs.rmSync(dir,{recursive:true,force:true})}catch{}});
  await (await import('@electron/asar')).createPackage(path.join(__dirname,'../assets'),pacote);   // no programa instalado eles ficam dentro do pacote
  const env={...process.env,NOVA_SAIDA:saida,NOVA_ICONES:pacote};delete env.ELECTRON_RUN_AS_NODE;
  await new Promise(ok=>spawn(electron,[path.join(__dirname,'apoio','icones.js')],{env,stdio:'ignore'}).on('exit',ok).on('error',ok));
  const r=JSON.parse(fs.readFileSync(saida,'utf8'));t.diagnostic(JSON.stringify(r));
  assert.ok(!r.erro,r.erro);assert.ok(r.bandeja);for(const n of ['icon.ico','icon.png','bandeja.ico','bandeja-clara.ico'])assert.ok(r[n]>=16,n);
});

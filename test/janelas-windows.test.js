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
// O Técnico: o programa que vai no pendrive, aberto como ele abriria (.cmd), com a janela de verdade, a permissão de administrador e a foto da tela.
test('Técnico · abre pelo .cmd, mostra o código, conecta, muda como administrador só com autorização e fecha',{skip:process.platform!=='win32',timeout:420000},async t=>{
  const os=require('os'),{execFileSync}=require('child_process'),tools=require('../src/tools'),B=require('../src/pessoal-base'),M=require('../src/tecnico'),X=M._t,T=M.TOOLS,TMP=fs.mkdtempSync(path.join(os.tmpdir(),'nova tec é ')),cfg0=tools.getConfig,salva0=tools.saveConfig;
  tools.getConfig=()=>({tecnico:{}});tools.saveConfig=()=>{};B.setBase(path.join(TMP,'pessoal'));X.dep.porta=0;X.dep.tmp=TMP;X.dep.ips=()=>[{ip:'127.0.0.1'}];t.after(()=>{M.stop();tools.getConfig=cfg0;tools.saveConfig=salva0});
  const ps=c=>execFileSync('powershell.exe',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8;'+c],{encoding:'utf8'}),ate=async(f,s,o)=>{const t0=Date.now();for(;;){const r=await f();if(r)return r;if(Date.now()-t0>s*1000)throw Error('não aconteceu: '+(typeof o==='function'?o():o));await wait(250)}};
  const janela=()=>ps("Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes;$c=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,'NOVA Técnico');$w=[Windows.Automation.AutomationElement]::RootElement.FindFirst('Children',$c);if($w){$w.FindAll('Descendants',[Windows.Automation.Condition]::TrueCondition)|%{$_.Current.Name}}");
  const TP=path.join(TMP,'temp dele'),env={...process.env,TEMP:TP,TMP:TP};fs.mkdirSync(TP);await T.tecnico_inicio();const cmd=path.join(TMP,'NOVA-Tecnico.cmd');fs.writeFileSync(cmd,X.ajudante());spawn('cmd.exe',['/d','/s','/c',`""${cmd}""`],{windowsVerbatimArguments:true,stdio:'ignore',env});
  await ate(()=>X.pend.size,90,()=>'o programa chamar a NOVA; janela: '+janela());let lido='';const cod=await ate(()=>((lido=janela()).match(/\b[A-Z2-9]{4}-[A-Z2-9]{4}\b/)||[])[0],40,()=>'o código aparecer na janela: '+lido+' | '+ps("Get-Process|?{$_.MainWindowTitle -or $_.Name -eq 'powershell'}|%{$_.Name+':'+$_.MainWindowTitle+':'+$_.MainWindowHandle};Get-Content $env:TEMP\\NOVA-Tecnico-erro.txt -ErrorAction SilentlyContinue"));
  const {id}=await T.tecnico_conectar({codigo:cod}),s=X.sess.get(id),fase=(...f)=>ate(async()=>{const e=await T.tecnico_estado({id});if(e.erro)throw Error(e.erro+' '+JSON.stringify(s.hist.slice(-3)));return !e.ocupada&&f.includes(e.fase)&&e},200,()=>f.join('/')+' (está em '+s.fase+')');await fase('pedir');assert.match(s.nome,/Windows/);assert.match(s.base,/## Discos/);t.diagnostic(s.nome);
  const K='HKLM:\\SOFTWARE\\NOVA-Teste',R=[{acao:'olhar',comandos:[{titulo:'Drivers',comando:'pnputil /enum-drivers'},{titulo:'Impressoras',comando:'Get-Printer | Format-Table Name,PortName'},{titulo:'Apagar',comando:'Remove-Item C:\\x'}]},
    {acao:'plano',tipo:'tarefa',causa:'Teste',explicacao:'x',passos:[{titulo:'Criar a chave',comando:`$null=New-Item '${K}' -Force; 'criei'`,admin:true,desfazer:`Remove-Item '${K}'`},{titulo:'Do usuário',comando:"'eu sou '+$env:USERNAME",admin:false,reinicia:!!process.env.NOVA_TESTE_REINICIO},{titulo:'Assinado',comando:"$a=Baixar-Assinado -Url 'https://live.sysinternals.com/whois.exe' -Nome 'whois.exe' -Fabricante 'Microsoft Corporation'; \"veio $a\"",minutos:3},{titulo:'Outro dono',comando:"Baixar-Assinado -Url 'https://live.sysinternals.com/whois.exe' -Nome 'b.exe' -Fabricante 'Fulano'",minutos:3}],conferir:[{titulo:'Existe',comando:`Test-Path '${K}'`}]},{acao:'nao_da',motivo:'fim do teste'}];
  const falas=[];X.dep.pensar=async p=>{falas.push(p);return JSON.stringify(R.shift())};Object.defineProperty(s,'uAdmin',{get:()=>false,set(){}});   // como num Windows comum: precisa pedir a permissão
  await T.tecnico_pedir({id,pedido:'faz o teste'});let e=await fase('plano');assert.match(falas[1],/\.inf/);assert.match(falas[1],/RECUSADO pelo código/);await T.tecnico_autorizar({id,plano:e.plano.id,passos:[0,1,2,3]});
  if(!process.env.NOVA_TESTE_REINICIO)e=await fase('sem_ponto','nao_da');else e=await fase('sem_ponto');
  if(e.fase==='sem_ponto'){t.diagnostic('este Windows não cria ponto de restauração (servidor)');assert.equal(ps(`Test-Path '${K}'`).trim(),'False','nada antes de decidir');await T.tecnico_autorizar({id,plano:e.plano.id,sem_ponto:true})}
  if(process.env.NOVA_TESTE_REINICIO){   // o reinício é marcado para daqui a 15 s: cancela e faz o que o Windows faria ao voltar
    const v=await ate(()=>{try{return ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce' -ErrorAction Stop).'NOVA-Tecnico'").trim()}catch{return ''}},120,()=>'marcar a volta; fase '+s.fase);
    await ate(()=>{try{execFileSync('shutdown.exe',['/a']);return true}catch{return false}},14,'cancelar o reinício');t.diagnostic('reinício cancelado e volta simulada');spawn('cmd.exe',['/d','/s','/c',`"${v}"`],{windowsVerbatimArguments:true,stdio:'ignore',env})}
  e=await fase('nao_da');
  assert.equal(ps(`Test-Path '${K}'`).trim(),'True','criou como administrador');const u=falas[falas.length-1];assert.match(u,/criei/);assert.match(u,/eu sou/);assert.match(u,/Assinado por Microsoft Corporation/);assert.match(u,/assinado por Microsoft Corporation, e nao por Fulano/);
  const f=await T.tecnico_foto({id});assert.ok(f.foto.length>8000,'foto da tela');if(process.env.NOVA_TESTE_FOTO)f.foto.match(/.{1,50000}/g).forEach((x,i)=>console.log('FOTO t'+i+' '+x));
  await T.tecnico_desfazer({id});await fase('fim');assert.equal(ps(`Test-Path '${K}'`).trim(),'False','desfez');await T.tecnico_sair({id});await ate(()=>!janela().trim(),40,'a janela fechar');await ate(()=>!fs.readdirSync(TP).some(x=>/^(nova-tecnico-[0-9a-f]{32}|NOVA-Tecnico-\d+\.ps1)$/.test(x))&&!fs.readdirSync(process.env.ProgramData).some(x=>/^NOVA-Tecnico-/.test(x)),30,()=>'limpar: '+fs.readdirSync(TP).join()+' '+ps("Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\"|%{$_.CommandLine}").slice(0,900)+' '+fs.readdirSync(process.env.ProgramData).filter(x=>/tecnico/i.test(x)).join());
});
// O Técnico clicando: um instalador de verdade, aberto como administrador, com termos, brinde marcado e cópia demorada; e o som medido no navegador.
test('Técnico · lê a janela e clica: aceita os termos, desmarca o brinde, espera, para se mexerem no mouse e não vê janela que já estava aberta',{skip:process.platform!=='win32',timeout:420000},async t=>{
  const os=require('os'),{execFileSync}=require('child_process'),tools=require('../src/tools'),B=require('../src/pessoal-base'),M=require('../src/tecnico'),X=M._t,T=M.TOOLS,TMP=fs.mkdtempSync(path.join(os.tmpdir(),'nova-tela-')),cfg0=tools.getConfig,salva0=tools.saveConfig;
  tools.getConfig=()=>({tecnico:{}});tools.saveConfig=()=>{};B.setBase(path.join(TMP,'pessoal'));X.dep.porta=0;X.dep.tmp=TMP;X.dep.rapido=250;X.dep.ips=()=>[{ip:'127.0.0.1'}];let antiga;t.after(()=>{antiga?.kill();M.stop();tools.getConfig=cfg0;tools.saveConfig=salva0});
  const ps=c=>execFileSync('powershell.exe',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8;$env:PSModulePath="$env:SystemRoot\\system32\\WindowsPowerShell\\v1.0\\Modules";'+c],{encoding:'utf8'}),ate=async(f,s,o)=>{const t0=Date.now();for(;;){const r=await f();if(r)return r;if(Date.now()-t0>s*1000)throw Error('não aconteceu: '+(typeof o==='function'?o():o));await wait(200)}};
  const exe=path.join(TMP,'InstaladorTeste.exe'),cs=path.join(TMP,'i.cs'),saida=path.join(TMP,'fim.txt');fs.writeFileSync(cs,'\ufeff'+fs.readFileSync(path.join(__dirname,'apoio/instalador-falso.cs'),'utf8'));ps(`Add-Type -Path '${cs}' -OutputAssembly '${exe}' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing`);antiga=spawn(exe,['antiga'],{stdio:'ignore'});await wait(1500);
  await T.tecnico_inicio();const cod=X.novoCodigo(),aj=path.join(TMP,'aj.ps1');fs.writeFileSync(aj,'\ufeff'+X.ajudante(['127.0.0.1:'+X.dep.porta]));const p=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-STA','-File',aj,'-Codigo',cod],{stdio:'ignore'});t.after(()=>p.kill());
  await ate(()=>X.pend.size,90,'o programa chamar');const {id}=await T.tecnico_conectar({codigo:cod}),s=X.sess.get(id),fase=(...f)=>ate(async()=>{const e=await T.tecnico_estado({id});if(e.erro)throw Error(e.erro+' '+JSON.stringify(s.hist.slice(-3))+' '+(telas.slice(-1)[0]||''));return (f.includes('pausa')||!e.ocupada)&&f.includes(e.fase)&&e},200,()=>f.join('/')+' (está em '+s.fase+': '+s.precisa+') cliques '+JSON.stringify(s.cliques)+' olhadas '+telas.length+' '+feito+(telas.slice(-1)[0]||''));await fase('pedir');Object.defineProperty(s,'uAdmin',{get:()=>false,set(){}});
  const telas=[];let mexi=false,feito='';const R=[{acao:'plano',tipo:'tarefa',causa:'Instalar',passos:[{titulo:'Instalar o programa',comando:`Rodar-Instalador '${exe}' '"${saida}"'`,admin:true,telas:true,objetivo:'instalar com o padrão, sem brindes',minutos:3}]},{acao:'nao_da',motivo:'fim'}];
  X.dep.pensar=async(q,o)=>{if(!/opera a janela/.test(o.sistema))return JSON.stringify(R.shift());const v=q.slice(q.indexOf('JANELA:'));telas.push(v);feito=q.slice(q.indexOf('O QUE VOCÊ'),q.indexOf('JANELA:'));const n=r=>{const m=v.match(new RegExp('^(\\d+) \\w+ "'+r,'m'));return m&&+m[1]},ag=(...i)=>JSON.stringify({acao:'agir',porque:'avançando',itens:i});
    if(/Bem-vindo/.test(v))return ag({n:n('Avançar'),faz:'clicar'});if(/aceito os termos.*desmarcado/.test(v))return ag({n:n('Eu aceito'),faz:'marcar'});if(/aceito os termos.*\[marcado/.test(v))return ag({n:n('Avançar'),faz:'clicar'});
    if(/barra Ofertas" \[marcado/.test(v)){if(!mexi){mexi=true;ps(`Add-Type -Name M -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(uint f,int x,int y,uint d,System.UIntPtr e);';[N.M]::mouse_event(1,7,7,0,[UIntPtr]::Zero)`)}return ag({n:n('Instalar também'),faz:'desmarcar'},{n:n('Instalar"'),faz:'clicar'})}
    if(/Copiando/.test(v))return JSON.stringify({acao:'esperar',segundos:2});if(/foi instalado/.test(v))return ag({n:n('Concluir'),faz:'clicar'});return JSON.stringify({acao:'foto'})};
  // modo visível: o mouse desliza de verdade; um programa à parte fotografa a tela inteira no meio do caminho
  s.visivel=true;const vistos=[],sinal=path.join(TMP,'ja.txt'),fotoT=path.join(TMP,'tela.jpg');{const f=path.join(TMP,'cam.ps1');fs.writeFileSync(f,`Add-Type -AssemblyName System.Drawing,System.Windows.Forms
while(-not (Test-Path '${sinal}')){Start-Sleep -Milliseconds 40}
$r=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$m=New-Object Drawing.Bitmap 1500,860;$g=[Drawing.Graphics]::FromImage($m);for($i=0;$i -lt 6;$i++){$b=New-Object Drawing.Bitmap $r.Width,$r.Height;$h=[Drawing.Graphics]::FromImage($b);$h.CopyFromScreen($r.Location,[Drawing.Point]::Empty,$r.Size);$p=[Windows.Forms.Cursor]::Position;$h.FillEllipse([Drawing.Brushes]::Red,$p.X-7,$p.Y-7,14,14);$g.DrawImage($b,($i%3)*500,[math]::Floor($i/3)*430,495,425);Start-Sleep -Milliseconds 170};$m.Save('${fotoT}',[Drawing.Imaging.ImageFormat]::Jpeg)`);const c=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-STA','-File',f],{stdio:'ignore'});t.after(()=>c.kill())}
  const olho=setInterval(()=>{if(s.mira&&s.mira!==olho.ja){olho.ja=s.mira;vistos.push(JSON.stringify(s.mira));if(vistos.length===2)setTimeout(()=>fs.writeFileSync(sinal,'1'),350)}},30);t.after(()=>clearInterval(olho));
  await T.tecnico_pedir({id,pedido:'instala o programa teste'});let e=await fase('plano');assert.equal(e.plano.passos[0].telas,true);await T.tecnico_autorizar({id,plano:e.plano.id,passos:[0]});e=await fase('sem_ponto','pausa');if(e.fase==='sem_ponto')await T.tecnico_autorizar({id,plano:e.plano.id,sem_ponto:true});
  e=await fase('pausa');assert.match(e.precisa,/mexeu/);const f=await T.tecnico_tela({id});assert.ok(f.foto.length>4000,'foto só da janela');if(process.env.NOVA_TESTE_FOTO)f.foto.match(/.{1,50000}/g).forEach((x,i)=>console.log('FOTO t'+i+' '+x));await T.tecnico_continuar({id});await wait(1200);for(let extra=0;;){e=await fase('nao_da','pausa');if(e.fase==='nao_da')break;t.diagnostic('mexeram de novo no mouse deste Windows');assert.ok(++extra<=3,'parou vezes demais');await T.tecnico_continuar({id});await wait(1200)}t.diagnostic('mexidas: '+JSON.stringify(s.mexidas));
  assert.equal(fs.readFileSync(saida,'utf8'),'barra=0');assert.ok(!telas.some(v=>/antiga/i.test(v)),'não viu a janela do cliente');t.diagnostic('olhadas com IA: '+telas.length);assert.ok(vistos.length>=4,'moldura na tela dele: '+vistos.join(' '));for(const v of vistos)assert.ok(JSON.parse(v).every(x=>x>=0&&x<=1),v);assert.ok((s.andou||[]).length>=4&&s.andou.every(x=>+x.split(' ')[0]>8),'o mouse deslizou: '+JSON.stringify(s.andou));t.diagnostic('mouse: '+s.andou.join(' | '));if(process.env.NOVA_TESTE_FOTO&&fs.existsSync(fotoT))fs.readFileSync(fotoT).toString('base64').match(/.{1,50000}/g).forEach((x,i)=>console.log('FOTO t'+i+' '+x));clearInterval(olho);s.visivel=false;assert.match(s.hist.map(h=>h.t).join('\n'),/Cliques: .*desmarcar "Instalar também a barra Ofertas"/);
  // o som, no navegador (só onde há uma saída de som)
  const som=await X.rodar(s,{titulo:'som',comando:'Medir-Som -Segundos 1',so_leitura:true},60);t.diagnostic('som: '+som.saida.trim().slice(0,200));if(/SEM SAIDA/.test(som.saida)){if(process.env.NOVA_TESTE_SOM)throw Error('sem saída de som: '+som.saida);return T.tecnico_sair({id})}
  const vistas=[];X.dep.pensar=async(q,o)=>{if(!/opera a janela/.test(o.sistema)){if(/RESULTADO DO TESTE/.test(q)){vistas.push(q.slice(q.lastIndexOf('RESULTADO DO TESTE')));return JSON.stringify({passou:/ESTA SAINDO SOM/.test(vistas.at(-1)),viu:'medi'})}return JSON.stringify(Q.shift())}const v=q.slice(q.indexOf('JANELA:'));vistas.push(v);if(/"Tocando"/.test(v))return JSON.stringify({acao:'pronto',viu:'tocando'});const ou=!/^JANELA: NOVA teste/.test(v)&&v.match(/OUTRAS.*"(NOVA teste[^"]*)"/);if(ou)return JSON.stringify({acao:"janela",titulo:ou[1]});const m=v.match(/^(\d+) \w+ "Tocar o som/m);return JSON.stringify({acao:'agir',porque:'tocar',itens:[m?{n:+m[1],faz:'clicar'}:{faz:'ponto',x:.5,y:.6}]})};
  const Q=[{acao:'testar',titulo:'Tocar um som no Edge',explica:'abre',comando:'Abrir-Teste-Som -Programa msedge',programas:['msedge'],objetivo:'clicar em Tocar o som',mede:'Medir-Som -Programa msedge -Segundos 4',passa_se:'sai som'},{acao:'nao_da',motivo:'fim'}];await T.tecnico_novo({id});await T.tecnico_pedir({id,pedido:'o edge não sai som'});await fase('teste');await T.tecnico_testar({id});try{await fase('nao_da')}catch(e){if(process.env.NOVA_TESTE_FOTO&&s.tela)s.tela.match(/.{1,50000}/g).forEach((x,i)=>console.log('FOTO t'+i+' '+x));throw Error(e.message.slice(0,300)+'\n'+vistas.slice(-2).join('\n---\n').slice(0,2500))}t.diagnostic(vistas.join('\n---\n').slice(-1500));assert.equal(s.teste.antes.passou,true,vistas.join('\n---\n').slice(-3000));
  // o defeito de verdade: navegador mudo no misturador, conserto e a mesma medida de novo
  await X.rodar(s,{titulo:'abre',comando:'Abrir-Teste-Som -Programa msedge',telas:true,programas:['msedge']},120);await X.operar(s,{objetivo:'clicar em Tocar o som',minutos:2});const mede=async()=>(await X.rodar(s,{titulo:'mede',comando:'Medir-Som -Programa msedge -Segundos 3',so_leitura:true},60)).saida.trim(),poe=c=>X.rodar(s,{titulo:'ajusta',comando:'Ajustar-Som -Programa msedge '+c},60);
  const m0=await mede(),r1=await poe('-Mudo $true'),m1=await mede(),r2=await poe('-Volume 100 -Mudo $false'),m2=await mede(),tudo=[m0,r1.saida,m1,r2.saida,m2].join('\n---\n');t.diagnostic(tudo.slice(0,1800));assert.match(m0,/ESTA SAINDO SOM/,tudo);assert.doesNotMatch(m1,/ESTA SAINDO SOM/,tudo);assert.match(m1,/mudo/i,tudo);assert.match(m2,/ESTA SAINDO SOM/,tudo);
  // as ferramentas do modo sozinho: saídas, bipe com microfone, lista de drivers e troca do driver de um dispositivo de verdade (pelo mesmo que já estava)
  const roda=async(c,le,papel)=>{const r=await X.rodar(s,{titulo:'t',comando:c,...(le?{so_leitura:true}:{})},240,papel);t.diagnostic(c.slice(0,60)+' => '+(r.recusado||r.saida).trim().replace(/\s*\r?\n/g,' | ').slice(0,700));return r};
  assert.match((await roda('Procurar-Atualizacao',true)).saida,/A procura funcionou|A PROCURA DEU ERRO/);assert.match((await roda('Procurar-Atualizacao -Drivers',true)).saida,/A procura funcionou|A PROCURA DEU ERRO/);assert.match((await roda('Achar-Impressora',true)).saida,/impressora respondeu|responde nas portas|sem rede/);assert.match((await roda("Get-Service Spooler | Select-Object Name,Status; Get-PhysicalDisk | Select-Object FriendlyName,HealthStatus",true)).saida,/FriendlyName/);const sd=await roda('Ver-Saidas-Som',true);assert.match(sd.saida,/\[PADRAO\] .*ligada, Id \{0\.0\.0/);assert.equal((await roda(`Usar-Saida-Som -Id '${sd.saida.match(/\[PADRAO\].*Id (\{\S+)/)[1]}'`)).codigo,0);assert.match((await roda('Ouvir-Som',true)).saida,/OUVI O BIPE|NAO DEU PARA OUVIR/);
  const dv=(await roda("Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceClass -eq 'MEDIA' -and $_.InfName } | Select-Object -First 1 | ForEach-Object { 'ID=' + $_.DeviceID + '=' + $_.InfName }",true)).saida.match(/ID=(.+)=(\S+)/);if(dv){assert.match((await roda(`Ver-Drivers -Id '${dv[1]}'`,true)).saida.toLowerCase(),new RegExp('estao neste windows:[\\s\\S]*'+dv[2].toLowerCase().replace('.','\\.')));const tr=await roda(`Trocar-Driver -Id '${dv[1]}' -Inf '${dv[2]}'`,false,'a');assert.ok([0,3010].includes(tr.codigo),tr.saida);assert.notEqual((await roda(`Trocar-Driver -Id '${dv[1]}' -Inf 'naoexiste.inf'`,false,'a')).codigo,0)}else if(process.env.NOVA_TESTE_SOM)throw Error('sem dispositivo de som para trocar');
  await T.tecnico_sair({id});
});
// A tela azul de verdade: instala o WinDbg como a NOVA instala, faz um arquivo real do núcleo deste Windows e lê pela conexão do Técnico.
test('Técnico · instala o WinDbg, traz arquivos reais de C:\\Windows\\Minidump e lê o código certo',{skip:!process.env.NOVA_TESTE_QUEDA,timeout:1500000},async t=>{
  const os=require('os'),{execFileSync}=require('child_process'),tools=require('../src/tools'),B=require('../src/pessoal-base'),Q=require('../src/tecnico-quedas'),M=require('../src/tecnico'),X=M._t,T=M.TOOLS,TMP=fs.mkdtempSync(path.join(os.tmpdir(),'nova-queda-t-')),cfg0=tools.getConfig,salva0=tools.saveConfig;tools.getConfig=()=>({tecnico:{}});tools.saveConfig=()=>{};B.setBase(path.join(TMP,'pessoal'));X.dep.porta=0;X.dep.tmp=TMP;X.dep.ips=()=>[{ip:'127.0.0.1'}];t.after(()=>{M.stop();tools.getConfig=cfg0;tools.saveConfig=salva0});
  t.diagnostic('antes: '+JSON.stringify(Q.estado())+' '+Q.acharCdb());let t0=Date.now();const i=await Q.instalar();t.diagnostic('instalar: '+JSON.stringify(i)+' '+Q.acharCdb()+' em '+Math.round((Date.now()-t0)/1000)+'s');assert.ok(i.pronto,i.erro);
  const cdb=Q.acharCdb(),grande=path.join(TMP,'viva.dmp'),mini=path.join(process.env.SystemRoot,'Minidump');fs.mkdirSync(mini,{recursive:true});t.diagnostic(execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'apoio/queda-viva.ps1'),'-Arquivo',grande,'-Codigo',String(0xD1)],{encoding:'utf8'}));
  t.diagnostic(execFileSync(cdb,['-z',grande,'-c',`.dump /m ${path.join(mini,'122926-1-01.dmp')}; q`],{encoding:'utf8',maxBuffer:1e8}).slice(-600));fs.copyFileSync(path.join(mini,'122926-1-01.dmp'),path.join(mini,'122926-2-01.dmp'));fs.rmSync(grande);
  await T.tecnico_inicio();const cod=X.novoCodigo(),aj=path.join(TMP,'aj.ps1');fs.writeFileSync(aj,'\ufeff'+X.ajudante(['127.0.0.1:'+X.dep.porta]));const p=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-STA','-File',aj,'-Codigo',cod],{stdio:'ignore'});t.after(()=>p.kill());
  const ate=async(f,s,o)=>{const a=Date.now();for(;;){const r=await f();if(r)return r;if(Date.now()-a>s*1000)throw Error('não aconteceu: '+o);await wait(250)}};await ate(()=>X.pend.size,90,'chamar');const {id}=await T.tecnico_conectar({codigo:cod}),s=X.sess.get(id),fase=f=>ate(async()=>{const e=await T.tecnico_estado({id});if(e.erro)throw Error(e.erro+' '+JSON.stringify(s.hist.slice(-2)));return !e.ocupada&&e.fase===f&&e},900,f);await fase('pedir');
  for(const [c,le] of [['Ver-Quedas',true],['Guardar-Quedas -Tipo 3',false],['Guardar-Quedas',false]]){const r=await X.rodar(s,{titulo:'t',comando:c,...(le?{so_leitura:true}:{})},240,'u');t.diagnostic(c+' => '+(r.recusado||r.saida).slice(0,2500));assert.equal(r.codigo,0,c);if(le)assert.match(r.saida,/Telas azuis anotadas em 60 dias: \d+[\s\S]*Desligou de repente: \d+[\s\S]*WHEA\): \d+/)}
  const R=[{acao:'quedas'},{acao:'nao_da',motivo:'x'}],falas=[];X.dep.pensar=async x=>{falas.push(x);return JSON.stringify(R.shift())};await T.tecnico_pedir({id,pedido:'tela azul'});let e=await fase('quedas');assert.equal(e.leitor.pronto,true);t0=Date.now();await T.tecnico_quedas({id});e=await fase('nao_da');t.diagnostic('leu em '+Math.round((Date.now()-t0)/1000)+'s: '+falas[1].slice(falas[1].indexOf('TELAS AZUIS')));
  const g=Object.values(B.ler('tecnico-quedas',{}))[0];t.diagnostic(JSON.stringify(g));assert.equal(g.lista.length,2);assert.ok(g.lista.every(q=>q.lido&&q.codigo===0xD1&&q.windows==='ntkrnlmp'&&!q.driver),'leu de verdade');assert.equal(e.quedas.prova,false);await T.tecnico_sair({id});
});
test('Robô · confere se a página e o programa apareceram, com o Chrome e o Bloco de Notas de verdade',{skip:process.platform!=='win32',timeout:180000},async t=>{
  const visao=require('../src/visao'),V=require('../src/robo-conferir'),os=require('node:os'),{execFileSync}=require('node:child_process');
  const chrome=[process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean).map(r=>path.join(r,'Google','Chrome','Application','chrome.exe')).find(p=>fs.existsSync(p));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nova-chrome-')),pids=[];
  t.after(async()=>{for(const p of pids)try{execFileSync('taskkill',['/PID',String(p),'/T','/F'],{stdio:'ignore'})}catch{}visao.parar();await wait(1000);try{fs.rmSync(dir,{recursive:true,force:true})}catch{}});
  let A=null;for(let i=0;i<6&&!A;i++)A=await V.antes();if(!A)return t.skip('sem área de trabalho');
  // primeiro, nada abriu: tem de perceber
  if(!A.some(j=>/chrome|msedge/i.test(j.programa)))assert.equal(await V.site({url:'https://chatgpt.com',nome:'chatgpt'},A),'nada');
  const pag=path.join(dir,'p.html');fs.writeFileSync(pag,'<title>ChatGPT</title><h1>teste</h1>');
  if(chrome){const p=spawn(chrome,['--user-data-dir='+path.join(dir,'u'),'--no-first-run','--no-default-browser-check',pag],{stdio:'ignore'});pids.push(p.pid);let r='';for(let i=0;i<4&&r!=='sim';i++)r=await V.site({url:'https://chatgpt.com',nome:'chatgpt'},A);assert.equal(r,'sim','não viu a página: '+JSON.stringify(await visao.janelas()))}else t.diagnostic('sem Chrome');
  A=await V.antes();const n=spawn('notepad.exe',{stdio:'ignore'});pids.push(n.pid);assert.equal(await V.programa('Bloco de Notas',A),'sim');
});

// Sessão local do Operador. O agente pode preparar a seleção, nunca aprová-la.
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {setTimeout:wait}=require('node:timers/promises');
const tools=require('./tools');
const intent=require('../public/operador-intencao');
const {dividir,NOME,juntar}=require('./operador-fila');
const playlist=require('./playlist');
const sheet=require('./planilha-viva');
const auto=()=>require('./autonomia');
const locked=()=>require('./security').isLocked();
function deps(){
  return {
    ui:require('./visao').spotifyUI,spotify:require('./spotify'), auto:auto(), research:require('./pesquisador').TOOLS,
    lists:require('./listas').TOOLS, navigate:require('./navegador').TOOLS,
    think:require('./robo-tarefas').pensar, locked, sheet, agenda:require('./agenda-organizar'),
    web:consulta=>require('./extras').TOOLS.buscar_na_web({consulta,paginas:4}), tool:tools.runTool,
    visual:process.platform==='win32', config:()=>tools.getConfig(),
    // o que o Spotify mostrava quando um controle não apareceu (só neste PC): é o que permite ajustar a versão seguinte
    falhou:(passo,d={})=>{try{
      const A=require('./audit');A.registrar('operador_visual',{passo,musica:d.musica,ultimos:(d.rastro||[]).slice(-6).join(' > ')},false,'Não apareceu na tela: '+passo);
      // a tela inteira fica num arquivo à parte (só a última falha), ao lado da auditoria
      require('node:fs').writeFileSync(path.join(A.dir(),'operador-spotify.json'),JSON.stringify({quando:new Date().toISOString(),passo,...d},null,1));
    }catch{}},
    dir:()=>tools.checkAllowed(path.join(tools.knownFolders().documentos,'NOVA Planilhas')),
    open:file=>require('electron').shell.openPath(file)
  };
}
function create(d,show=()=>{}){
  let job;
  // Uma tarefa por vez; o que chega durante ela espera na fila e começa sozinho quando a atual termina.
  let fila=[],feitos=[],proxima=0,parada=false,relogio;
  const MAX_FILA=8;
  const active=j=>j && !['fim','erro','cancelada'].includes(j.state);
  function status(){
    if(d.locked())return {state:'bloqueada'};
    const espera={fila:fila.map(x=>({id:x.id,kind:x.kind,text:x.text})),parada,
      proximo:proxima&&fila.length?Math.max(1,Math.ceil((proxima-Date.now())/1000)):0,
      feitos:feitos.filter(j=>j!==job).map(j=>({id:j.id,kind:j.kind,state:j.state,name:j.name||j.text,msg:j.msg,abrir:!!(j.file||j.url),desfazer:!!j.criados?.length}))};
    if(!job)return {state:'inicio',...espera};
    const {state,kind,text,msg,id,done,total,songs,missing,name,table,file,url,partial,paused,engine}=job;
    return {...espera,state,kind,text,msg,id,done,total,songs,missing,name,table,file,url,partial,paused,engine,
      entendi:job.entendi,aviso:job.aviso,fontes:job.fontes,blocos:job.blocos,desfazer:!!job.criados?.length,
      auto:job.auto&&job.state==='revisar'?Math.max(0,Math.ceil((job.auto-Date.now())/1000)):undefined,
      mode:job.mode,saving:!!job.saving,live:!!job.live,stage:job.stage,notice:job.notice, task:kind==='pc' && job.taskId===d.auto.resumoTarefa()?.id && job.taskId ? d.auto.resumoTarefa():null};
  }
  function guard(j){
    if(j!==job||j.abort.signal.aborted)throw Error('Tarefa cancelada.');
    if(d.locked())throw Error('A NOVA foi bloqueada. A operação foi interrompida.');
  }
  async function check(j){
    guard(j);
    while(j.paused){await wait(150);guard(j)}
  }
  function run(j,fn){
    j.state='rodando';
    Promise.resolve().then(async()=>{await check(j);await fn()}).catch(e=>{
      if(j!==job||j.abort.signal.aborted)return;
      j.state='erro';j.msg=e.message||'Não consegui concluir a tarefa.';
      if(j.draft?.id)j.url='https://open.spotify.com/playlist/'+j.draft.id;
    }).then(()=>{
      acabou(j);
      if(j===job&&j.daFila&&['revisar','duvida','conectar'].includes(j.state)&&!j.auto)d.attention?.();   // veio da fila: ele pode não estar olhando
    });
  }
  /* ---------- a fila ---------- */
  function acabou(j){
    if(j!==job||active(j)||j.contada)return;
    j.contada=true;feitos=[j,...feitos].slice(0,MAX_FILA);
    if(fila.length&&!parada)agendar();
  }
  function agendar(ms=d.intervalo??4000){
    clearTimeout(relogio);proxima=Date.now()+ms;
    relogio=setTimeout(()=>{
      if(!fila.length||active(job)||parada){proxima=0;return}
      if(d.locked())return agendar(1000);
      proxima=0;iniciar({...fila.shift(),daFila:true});
    },ms);
    relogio.unref?.();
  }
  function segurar(){clearTimeout(relogio);proxima=0;parada=true}
  function seguir(){parada=false;if(fila.length&&!active(job))agendar(0)}
  function esvaziar(){clearTimeout(relogio);proxima=0;parada=false;fila=[]}
  function iniciar({text,kind,daFila}){
    show();
    const j=job={id:randomUUID(),text,kind,daFila,msg:'Preparando',done:0,total:0,abort:new AbortController()};
    if(kind==='pc'){j.state='autorizar';j.msg='Confira a tarefa e as janelas abertas antes de iniciar.';if(daFila)d.attention?.()}
    else run(j,()=>kind==='spotify'?prepareMusic(j):kind==='agenda'?prepareAgenda(j):spreadsheet(j));
    return j;
  }
  async function prepareMusic(j){
    const plan=playlist.parse(j.text,{solto:true});
    const auth=await d.spotify.TOOLS.spotify_status();
    await check(j);
    if(!auth.pode_criar){
      j.state='conectar';j.msg=auth.client_id?'Reconecte o Spotify para permitir criar playlists privadas.':'Informe seu Client ID em Configurar → Spotify na NOVA.';return;
    }
    const session=d.spotify.session();
    // Ele quer ver a NOVA montando: com o mouse é o padrão no Windows. "modo ao vivo", "modo rápido" ou a escolha na tela mudam.
    j.mode=plan.mode==='live'&&d.visual&&d.ui&&!/modo ao vivo|sem o mouse/i.test(j.text)?(d.config?.().operadorPlaylistModo||'visual'):plan.mode;
    j.total=plan.count;j.engine='Spotify';j.msg='Entendendo o pedido';
    j.stage='searching';
    const opts={api:d.spotify.api,check:()=>check(j),step:(songs,missing)=>{
      j.songs=songs;j.missing=missing;j.done=songs.length;
    }};
    const r=plan.list.length&&!j.correcao?await playlist.search(plan,{...opts,
      searching:(q,page)=>{j.msg=page?'Pesquisando '+q+' · página '+page:'Procurando “'+q+'”'}}):
      await require('./playlist-entender').montar(plan,j.text,{...opts,web:d.web,origem:d.origem,correcao:j.correcao,signal:j.abort.signal,
        think:d.think&&(o=>d.think({...o,aoMotor:m=>{j.engine=m}})),avisa:msg=>{guard(j);j.msg=msg}});
    await check(j);
    j.engine='Spotify';
    if(r.duvida)return ask(j,r.duvida);
    if(!r.songs.length)throw Error('Não encontrei essas faixas. Escreva uma por linha no formato título — artista.');
    Object.assign(j,{songs:r.songs,missing:r.missing,done:r.songs.length,total:r.total||plan.count,name:r.name||plan.name,entendi:r.entendi||'',aviso:r.aviso||'',fontes:r.fontes||[]});
    if(session!==d.spotify.session())throw Error('A conta mudou. Repita a pesquisa.');
    j.stage='review';j.auth=session;j.state='revisar';j.msg=j.done<j.total?'Achei '+j.done+' de '+j.total+'. Confira a seleção.':'Confira a seleção.';
    // Ele já pediu a playlist: com a seleção completa começa sozinha em alguns segundos. Qualquer toque na tela segura.
    if(d.sozinha!==false&&d.visual&&d.config?.().operadorSozinha!==false&&j.done>=j.total*.7&&j.done>=3){
      j.auto=Date.now()+14000;
      j.timer=setTimeout(()=>{
        if(j!==job||j.state!=='revisar'||!j.auto||d.locked())return;
        control('save',{id:j.id,name:j.name,mode:j.mode,selected:j.songs.map(t=>t.id)}).catch(e=>{j.auto=0;j.msg=e.message});
      },14000);
      j.timer.unref?.();
    }
  }
  // Na dúvida, pergunta. A resposta volta como correção do mesmo pedido.
  function ask(j,question){hold(j);j.state='duvida';j.msg=question;j.songs=j.missing=undefined;j.done=0;j.total=0;d.attention?.()}
  function hold(j){clearTimeout(j.timer);j.auto=0}
  async function prepareAgenda(j){
    j.engine='Agenda';
    const r=await d.agenda.organizar({texto:j.text+(j.correcao?'\n'+j.correcao:''),tool:d.tool,check:()=>check(j),avisa:msg=>{guard(j);j.msg=msg},
      think:d.think&&(o=>d.think({...o,signal:j.abort.signal,aoMotor:m=>{j.engine=m}}))});
    await check(j);
    if(r.duvida)return ask(j,r.duvida);
    Object.assign(j,{name:r.nome,blocos:r.blocos,entendi:r.entendi,aviso:r.aviso,total:r.blocos.length,done:0,state:'revisar',msg:'Confira os horários. Nada foi gravado ainda.'});
  }
  async function saveAgenda(j){
    await d.agenda.gravar(j.blocos,d.tool,{check:()=>check(j),feito:(n,b,ids)=>{j.done=n;j.criados=ids;j.msg='Marcado · '+b.titulo}});
    guard(j);j.state='fim';j.msg=(j.blocos.length===1?'1 compromisso marcado':j.blocos.length+' compromissos marcados')+' na sua agenda.';
  }
  async function saveMusic(j){
    const auth=await d.spotify.TOOLS.spotify_status();
    if(!auth.pode_criar)throw Error('Reconecte a conta do Spotify.');
    async function ready(){
      await check(j);
      if(d.spotify.session()!==j.auth)throw Error('A conta mudou. Repita a pesquisa.');
    }
    const sleep=ms=>(d.wait||wait)(ms,undefined,{signal:j.abort.signal});
    async function api(...args){
      await ready();
      try{return await d.spotify.api(...args)}
      catch(e){
        // Só um 429 explícito autoriza repetir o pedido rejeitado.
        guard(j);
        if(!j.live||e.code!==429||!(e.retryAfter>0 && e.retryAfter<=120))throw e;
        const msg=j.msg;
        j.msg='Limite do Spotify. Retomando em '+Math.ceil(e.retryAfter)+' s.';
        await sleep(e.retryAfter*1000);
        await ready();
        j.msg=msg;
        return d.spotify.api(...args);
      }
    }
    if(j.mode==='visual'){
      j.engine='Spotify · com o mouse';
      j.url=await playlist.create(j.draft,api,ready);   // já nasce privada; o mouse cuida das músicas
      const r=await require('./spotify-visual').assemble({
        id:j.draft.id,name:j.name,songs:j.songs,ui:d.ui,api,sleep,ready,falhou:d.falhou,
        open:url=>d.spotify.TOOLS.spotify_abrir(url?{url}:{}),
        revision:()=>j.revision,
        report:(stage,done,msg)=>{guard(j);Object.assign(j,{stage,done,msg})},
        paused:async msg=>{
          guard(j);
          const was=j.msg;
          j.paused=true;j.revision++;j.msg=msg;
          d.attention?.();
          await ready();j.msg=was;
        }
      });
      if(r.pelaConexao)j.notice=r.pelaConexao===j.songs.length?'O Spotify não mostrou os controles para o mouse; adicionei as músicas pela conexão.':r.pelaConexao+' música'+(r.pelaConexao>1?'s foram':' foi')+' pela conexão, porque não apareceram na tela do Spotify.';
    }else j.url=await playlist.save(j.draft,api,ready,{
      live:j.live,
      opened:async url=>{
        j.url=url;
        await ready();
        if(!j.live)return;
        j.stage='opening';j.msg='Abrindo a playlist privada no Spotify';
        d.pin?.(true);
        try{await d.spotify.TOOLS.spotify_abrir({url})}
        catch{guard(j);j.notice='Não consegui abrir o aplicativo. Acompanhe a montagem aqui.'}
        await sleep(1000);
      },
      progress:async(stage,n)=>{
        guard(j);
        j.stage=stage;j.done=n;
        if(stage==='verifying')j.msg='Conferindo as faixas e a ordem no Spotify';
        else if(stage==='checking')j.msg='Conferindo se o Spotify recebeu a faixa';
        else if(!j.live)j.msg='Salvando a seleção no Spotify';
        else if(stage==='adding')j.msg='Adicionando “'+j.songs[n].name+'”';
        else{
          j.msg='Adicionada · '+j.songs[n-1].name;
          if(n<j.total)await sleep(950);
        }
      }
    });
    guard(j);
    j.state='fim';j.msg='Playlist privada criada e conferida.';
  }
  async function research(j){
    const req=j.text.replace(/\b(?:e\s+)?(?:(?:salv\w*|coloqu\w*|coloc\w*|mont\w*|cri\w*|ger\w*)\s+)?(?:(?:em|numa?|no)\s+)?(?:uma?\s+)?(?:planilha|excel|xlsx)\b(?: (?:no |do |de )?excel)?(?: ao vivo)?/ig,' ').trim();
    if(req.length>600)throw Error('Resuma a pesquisa em até 600 caracteres.');
    const r=await d.research.pesquisa_lista({pedido:req});
    if(r.ocupado)throw Error(r.aviso);
    if(j.abort.signal.aborted){await d.research.pesquisa_lista_cancelar({id:r.id});return guard(j)}
    j.search=r.id;
    try{
      for(;;){
        await check(j);
        const {atual, historico=[]}=await d.research.pesquisa_lista_status();
        const s=[atual,...historico].find(x=>x?.id===r.id);
        if(!s)throw Error('A pesquisa mudou. Consulte Minhas listas.');
        j.msg=s.etapa;j.engine=s.modelo||s.motor;j.done=s.total;j.total=s.meta||0;
        if(s.fim){
          if(s.cancelada || !s.lista)throw Error(s.erro||'Pesquisa sem resultados.');
          j.partial=!!s.parcial||!s.ok;
          return await d.lists.lista_ver({lista:s.lista});
        }
        await wait(500);
      }
    }catch(e){
      if(d.locked())await d.research.pesquisa_lista_cancelar({id:r.id}).catch(()=>{});
      throw e;
    }finally{j.search=null}
  }
  async function spreadsheet(j){
    const list=j.text.match(/\blista\s+["“]([^"”]+)["”]/i);
    const lookup=/\b(pesquis\w*|busc\w*|busqu\w*|cot(?:ar|e|a)|procur\w*|encontr\w*|compar\w*)\b|\bmont\w* (?:um |o )?(?:pc|computador)\b/i.test(j.text);
    let t;
    if(list)t=sheet.fromList(await d.lists.lista_ver({lista:list[1]}));
    else if(lookup&&!/[;\t]/.test(j.text))t=sheet.fromList(await research(j));
    else t=await d.sheet.plan(j.text,options=>d.think({...options,signal:j.abort.signal,aoMotor:m=>{j.engine=m}}));
    await check(j);
    Object.assign(j,{table:t,total:t.rows.length,done:0,name:t.title,msg:'Preparando o arquivo',engine:'Excel'});
    const result=await d.sheet.write(t,{dir:d.dir(),check:()=>check(j),progress:(n,native)=>{
      j.done=n;j.engine=native?'Microsoft Excel':'NOVA · XLSX';j.msg='Preenchendo a linha '+n;
    }});
    guard(j);j.file=result.file;j.state='fim';j.engine=result.excel?'Microsoft Excel':'NOVA · XLSX';
    j.msg=(t.rows.length?'Planilha salva e conferida.':'Modelo em branco salvo.')+(j.partial?' A pesquisa foi parcial. Confira as fontes.':'');
  }
  async function pc(j){
    const request=j.text.replace(/^(?:nova[, ]+)?(?:modo )?operador\b[,: ]*/i,'').trim();
    if(request.length>600)throw Error('Resuma a tarefa do computador em até 600 caracteres.');
    if(!request)throw Error('Descreva a tarefa no PC.');
    const current=d.auto.resumoTarefa();
    if(current && ['planejando','executando','pausada','aguardando'].includes(current.status)){
      j.text=current.objetivo;j.taskId=current.id;j.msg='Há uma tarefa anterior. Conclua ou cancele antes de iniciar outra.';
    }else{
      const start=d.auto.TOOLS.tarefa_autonoma({objetivo:request},true);
      j.taskId=d.auto.resumoTarefa()?.id;
      const result=await start;
      if(result.iniciada===false && d.auto.resumoTarefa()?.status!=='pausada')throw Error(result.motivo);
    }
    while(true){
      guard(j);
      const t=d.auto.resumoTarefa();
      if(!t||t.id!==j.taskId)throw Error('A tarefa mudou.');
      j.engine=t.motor||'Windows';j.total=t.etapas.length;j.done=t.etapa;
      j.msg=t.pergunta||t.motivo||t.atual||t.ultima||'Montando as etapas';
      j.paused=['pausada','aguardando'].includes(t.status);
      if(['concluida','falhou','cancelada'].includes(t.status)){
        j.state=t.status==='concluida'?'fim':t.status==='falhou'?'erro':'cancelada';return;
      }
      await wait(350);
    }
  }
  async function control(action,arg={}){
    // abrir e desfazer valem também para o que a fila já terminou
    const j=['open','undo'].includes(action)?[job,...feitos].find(x=>x&&x.id===arg.id):job;
    if(!j||arg.id!==j.id)throw Error('O pedido mudou. Atualize o painel.');
    if(action==='open'&&j.url&&!d.locked())return d.spotify.TOOLS.spotify_abrir({url:j.url});
    // Tira da agenda só o que este pedido criou.
    if(action==='undo'&&j.criados?.length&&!d.locked()&&['fim','cancelada','erro'].includes(j.state)){
      const ids=j.criados;j.criados=[];
      for(const id of ids)await d.tool('agenda_apagar',{id,confirmado:true});
      j.state='cancelada';j.msg='Desfeito. Tirei da agenda '+(ids.length===1?'o compromisso que eu tinha marcado.':'os '+ids.length+' compromissos que eu tinha marcado.');return;
    }
    if(action==='open'&&j.file&&!d.locked())return d.open(j.file);
    guard(j);
    if(!active(j))return;
    if(action==='connect' && j.state==='conectar')return d.spotify.TOOLS.spotify_conectar();
    if(action==='retry' && j.state==='conectar')return run(j,()=>prepareMusic(j));
    if(action==='hold')return hold(j);
    if(action==='fix' && ['duvida','revisar'].includes(j.state)){
      const text=String(arg.text||'').trim().slice(0,600);
      if(!text)throw Error('Escreva o que está errado ou o que você quer.');
      hold(j);
      Object.assign(j,{correcao:[j.correcao,text].filter(Boolean).join('. '),songs:undefined,missing:undefined,blocos:undefined,entendi:'',aviso:'',done:0,total:0,msg:'Entendendo a correção'});
      return run(j,()=>j.kind==='agenda'?prepareAgenda(j):prepareMusic(j));
    }
    if(action==='save' && j.state==='revisar' && j.kind==='agenda'){
      const blocos=j.blocos.filter(b=>arg.selected?.includes(b.id));
      if(!blocos.length)throw Error('Marque pelo menos um item.');
      Object.assign(j,{blocos,done:0,total:blocos.length,msg:'Marcando na agenda'});
      return run(j,()=>saveAgenda(j));
    }
    if(action==='save' && j.state==='revisar'){
      hold(j);
      const songs=j.songs.filter(t=>arg.selected?.includes(t.id));
      const name=String(arg.name||'').trim().slice(0,100);
      if(!name||!songs.length)throw Error('Dê um nome e selecione pelo menos uma faixa.');
      const mode=arg.mode??(arg.live?'live':'fast');
      if(!['fast','live','visual'].includes(mode))throw Error('Escolha como montar a playlist.');
      if(mode==='visual'){
        if(!d.ui)throw Error('O modo Visual precisa do Spotify instalado no Windows.');
        if(['planejando','executando'].includes(d.auto?.resumoTarefa()?.status))throw Error('Pause o controle do PC antes de usar o modo Visual.');
        if(/[\x00-\x1f\x7f]/.test(name))throw Error('Escolha um nome sem quebras de linha.');
      }
      Object.assign(j,{name,songs,mode,revision:0,draft:{songs,name},done:0,total:songs.length,missing:[],
        saving:true,live:mode!=='fast',stage:'creating',msg:'Criando a playlist privada'});
      return run(j,async()=>{
        try{await saveMusic(j)}
        finally{
          if(j===job && j.live)d.pin?.(false);
          if(j===job && j.mode==='visual'&&!j.abort.signal.aborted)d.attention?.();
        }
      });
    }
    if(j.saving&&!j.live)return;
    if(!['pause','resume','cancel'].includes(action))return;
    if(j.kind==='pc' && j.taskId===d.auto.resumoTarefa()?.id && j.taskId){
      const fn={cancel:'tarefa_cancelar',pause:'tarefa_pausar',resume:'tarefa_continuar'}[action];
      const pending=d.auto.TOOLS[fn]({resposta:arg.answer});
      if(action==='resume')j.taskId=d.auto.resumoTarefa()?.id;
      await pending;
    }
    if(action==='cancel'){
      hold(j);j.abort.abort();j.state='cancelada';j.msg='Cancelada. O que já foi feito pode continuar no aplicativo.';
      if(j.live){
        d.pin?.(false);
        j.msg='Montagem interrompida. As faixas já enviadas podem permanecer no Spotify.';
      }
      acabou(j);
      if(j.search)await d.research.pesquisa_lista_cancelar({id:j.search});
      return;
    }
    if(j.state!=='rodando')return;
    if(j.mode==='visual'&&j.saving&&action==='pause'&&!j.paused){j.revision++;d.attention?.()}
    j.paused=action==='pause';
    if(j.search)await d.navigate.navegador_pausar({id:j.search,pausado:j.paused});
  }
  async function request({pedido='',tipo}={}){
    const text=String(pedido).trim();
    if(text.length>15000)throw Error('O pedido ultrapassa 15.000 caracteres. Divida os dados em partes menores.');
    const kind=tipo||intent(text);
    if(!['spotify','planilha','agenda','pc','inicio','controle'].includes(kind))throw Error('Peça uma playlist, uma planilha, para organizar a agenda ou diga “Operador” seguido da tarefa.');
    if(d.locked())throw Error('Desbloqueie a NOVA.');
    if(kind==='controle'){
      const tudo=/\b(?:tudo|fila)\b/i.test(text);
      if(tudo&&/cancel|par[ae]/i.test(text))esvaziar();
      if(active(job))await control(/cancel|par[ae]/i.test(text)?'cancel':/paus/i.test(text)?'pause':'resume',{id:job.id});
      else if(/continu|retom/i.test(text))seguir();
      return {resposta:tudo&&!active(job)?'Parei tudo.':'Confira o andamento no Operador.'};
    }
    if(kind==='inicio'){show();return {resposta:'Operador aberto.'}}
    if(!text)throw Error('Descreva seu pedido.');
    // o mesmo pedido chegando duas vezes (voz e texto) não entra duas vezes
    const tem=x=>(active(job)&&job.text===x.text)||fila.some(y=>y.text===x.text);
    const pedidos=(tipo?[{text,kind}]:dividir(text)).map(x=>({...x,kind:x.kind||kind})).filter(x=>!tem(x));
    if(!pedidos.length)return {resposta:'Esse pedido já está no Operador.'};
    if(fila.length+pedidos.length>MAX_FILA)throw Error('Cabem até '+MAX_FILA+' pedidos na fila. Espere algum terminar.');
    const ocupado=active(job)||fila.length>0,nomes=juntar(pedidos.map(x=>NOME[x.kind]));
    fila.push(...pedidos.map(x=>({id:randomUUID(),text:x.text,kind:x.kind})));
    show();
    if(ocupado){if(!active(job)&&!proxima)seguir();return {resposta:'Coloquei na fila: '+nomes+'. Faço assim que terminar a atual.'}}
    parada=false;clearTimeout(relogio);proxima=0;
    const primeiro=fila.shift();iniciar(primeiro);
    if(pedidos.length>1)return {resposta:'Vou fazer uma coisa por vez: '+nomes+'. Acompanhe no Operador.'};
    return {resposta:primeiro.kind==='pc'?'Revise a tarefa no Operador.':'Acompanhe no Operador.'};
  }
  async function handle(action,arg={}){
    if(action==='status'){
      const s=status();
      if(s.id&&s.id===arg.id && s.done===arg.done && s.state===arg.state){delete s.table;delete s.songs;delete s.missing;delete s.blocos}
      return s;
    }
    if(action==='request')return request(arg.tipo||intent(arg.pedido)?arg:{...arg,tipo:'pc'});
    if(!d.locked()){
      if(action==='tirar'){fila=fila.filter(x=>x.id!==arg.item);if(!fila.length)esvaziar();return}
      if(action==='segurar')return segurar();
      if(action==='seguir')return seguir();
      if(action==='parar_tudo'){esvaziar();return active(job)?control('cancel',{id:job.id}):undefined}
    }
    if(action==='start'&&job?.state==='autorizar'&&arg.id===job.id){
      guard(job);const j=job;run(j,()=>pc(j));return;
    }
    return control(action,arg);
  }
  return {handle,request,status,pause:()=>{
    if(proxima&&fila.length){segurar();return true}
    if(job?.state==='revisar'&&job.auto){hold(job);return true}
    if(job?.state!=='rodando'||(job.saving&&!job.live)||job.paused)return false;
    control('pause',{id:job.id}).catch(()=>{});return true;
  }};
}
let instance;
function init({BrowserWindow,ipcMain,screen}){
  let win;
  const file=path.join(__dirname,'../public/operador.html');
  function show(){
    if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.show();return}
    const a=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const width=Math.min(a.width,468),height=Math.min(a.height-24,780);
    win=new BrowserWindow({width,height,x:a.x+a.width-width-10,y:a.y+12,minWidth:360,minHeight:425,
      autoHideMenuBar:true,backgroundColor:'#101113',title:'NOVA · Operador',
      webPreferences:{preload:path.join(__dirname,'operador-preload.js'),sandbox:true,nodeIntegration:false,contextIsolation:true}});
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',e=>e.preventDefault());
    win.on('closed',()=>{win=null;instance.pause()});
    const task=instance.status();
    if(task.live&&task.mode!=='visual'&&task.state==='rodando')win.setAlwaysOnTop(true);
    win.loadFile(file);
  }
  instance=create({...deps(),attention:()=>{
    if(win&&!win.isDestroyed()&&!locked()){win.show();win.focus()}
  },pin:enabled=>{
    if(win&&!win.isDestroyed())win.setAlwaysOnTop(enabled);
  }},show);
  ipcMain.handle('operador',async(e,action,arg)=>{
    if(!win||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Janela inválida.');
    return instance.handle(action,arg);
  });
}
async function operador_iniciar(args){
  if(!instance)throw Error('Abra o aplicativo NOVA para usar o Operador.');
  return instance.request({pedido:args?.pedido});
}
module.exports={init,create,intent,TOOLS:{operador_iniciar},pause:()=>instance?.pause()};

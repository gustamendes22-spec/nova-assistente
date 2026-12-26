'use strict';
const $=s=>document.getElementById(s);
const send=window.operador.send;
function el(tag,text,parent,cls=''){
  const n=document.createElement(tag);n.textContent=text;n.className=cls;parent.append(n);return n;
}
function button(label,fn,primary=false,parent=$('actions')){
  const b=el('button',label,parent,primary?'primary':'');b.type='button';
  b.onclick=async()=>{b.disabled=true;$('error').textContent='';
    try{await fn();await refresh()}catch(e){$('error').textContent=e.message}finally{b.disabled=false}};
  return b;
}
let current='',last='',composition=false,seq=0,previous,previousState,footerKey;
const examples={
  'Playlist':'Monta uma playlist de rock internacional com 20 músicas',
  'Agenda':'Organiza a minha semana',
  'Planilha':'Planilha de orçamento\nProduto;Quantidade;Preço unitário\nMemória;2;149,90\nSSD;1;295,00',
  'Computador':'Operador, abra o Bloco de Notas e escreva uma lista de tarefas para hoje.'
};
for(const [label,example] of Object.entries(examples))
  button(label,()=>{$('pedido').value=example;$('pedido').focus()},false,$('examples'));
$('compose').onsubmit=async e=>{
  e.preventDefault();$('error').textContent='';
  const pedido=$('pedido').value.trim();
  try{
    await send('request',{pedido,tipo:/[;\t]/.test(pedido)&&!intencaoOperador(pedido)?'planilha':undefined});
    composition=false;last='';await refresh();
  }catch(e){$('error').textContent=e.message}
};
function showLive(j,box){
  const song=j.songs[j.done];
  if(song){
    const next=el('div','',box,'now');
    el('small',j.paused?'Em pausa':j.stage==='adding'?'Enviando ao Spotify':j.stage==='checking'?'Verificando':'Próxima faixa',next);
    el('strong',song.name,next);el('span',song.artist,next);
  }
  if(j.done){
    el('h2','Adicionadas recentemente',box);
    for(let i=j.done-1;i>=0;i--){
      const s=j.songs[i],row=el('div','',box,'song added');
      el('small',String(i+1).padStart(2,'0'),row);
      const info=el('span',s.name,row);
      el('small',s.artist,info);el('b','✓',row);
    }
  }
}
function showSongs(j,review){
  const box=$('view');
  if(j.live && j.state==='rodando')return showLive(j,box);
  if(review){
    const name=el('label','Nome da playlist privada',box);
    const field=el('input','',name);field.type='text';field.value=j.name;field.maxLength=100;field.id='title';
    const modes=el('fieldset','',box,'modes');
    el('legend','Como montar',modes);
    const choices=el('div','',modes);
    const hint=el('p','',modes);
    for(const [value,title,desc] of [
      ['visual','Com o mouse','A NOVA abre a playlist no Spotify, pesquisa música por música e clica em Adicionar. Deixe o mouse livre enquanto ela trabalha.'],
      ['live','Ao vivo','Abre o Spotify e adiciona uma música por vez, sem usar o mouse.'],
      ['fast','Rápido','Salva todas as músicas de uma vez, sem abrir o Spotify.']
    ]){
      const label=el('label','',choices);
      const radio=el('input','',label);radio.name='mode';radio.type='radio';radio.value=value;
      radio.checked=value===(j.mode||'live');
      el('span',title,label);
      radio.onchange=()=>{hint.textContent=desc};
      if(radio.checked)radio.onchange();
    }
  }
  if(j.missing?.length){
    const det=el('details','',box);
    el('summary','Ficaram de fora · '+j.missing.length,det);
    el('p',j.missing.join('\n'),det);
  }
  let songs=j.songs||[];
  if(j.saving && (j.state==='cancelada'||j.state==='erro')){
    el('h2','Envios aceitos antes da interrupção',box);
    songs=songs.slice(0,j.done);
  }
  if(j.state==='rodando'&&!j.saving){
    el('h2','Últimas encontradas',box);
    songs=songs.slice().reverse();
  }
  for(const s of songs){
    const row=el('label','',box,'song');
    if(review){
      const c=el('input','',row);c.type='checkbox';c.checked=true;c.value=s.id;
      c.onchange=()=>{$('amount').textContent=document.querySelectorAll('.song :checked').length+' selecionadas'};
    }
    const info=el('span',s.name,row);el('small',[s.artist,s.year].filter(Boolean).join(' · '),info);
  }
}
// O que ela entendeu, de onde tirou, e o campo para corrigir sem começar de novo.
function showUnderstood(j,fixable){
  const box=$('view');
  if(j.entendi)el('p',j.entendi,box,'entendi');
  if(j.aviso)el('p',j.aviso,box,'aviso');
  if(j.fontes?.length){
    const det=el('details','',box);el('summary','De onde tirei',det);
    for(const f of j.fontes)el('p',f.titulo+'\n'+f.url,det);
  }
  if(!fixable)return;
  const form=el('form','',box,'fix'),label=el('label',j.state==='duvida'?'Sua resposta':'Não era isso? Diga o que mudar',form),line=el('div','',form,'actions');
  const field=el('input','',line);field.type='text';field.id='fix';field.maxLength=600;label.htmlFor='fix';
  field.placeholder=j.state==='duvida'?'':j.kind==='agenda'?'Ex.: deixa a sexta livre':'Ex.: quero 20 músicas, ou só bandas dos anos 90';
  const ok=el('button',j.state==='duvida'?'Responder':'Corrigir',line,j.state==='duvida'?'primary':'');ok.type='submit';
  form.onsubmit=async e=>{e.preventDefault();$('error').textContent='';try{await send('fix',{id:j.id,text:field.value});await refresh()}catch(x){$('error').textContent=x.message}};
  if(j.state==='duvida')field.focus();
}
function showBlocks(j){
  const box=$('view'),review=j.state==='revisar';let day='';
  for(const [i,b] of (j.blocos||[]).entries()){
    if(b.data!==day){day=b.data;el('h2',b.dia+', '+b.data.split('-').reverse().slice(0,2).join('/'),box)}
    const row=el('label','',box,'song block');
    if(review){const c=el('input','',row);c.type='checkbox';c.checked=true;c.value=b.id;
      c.onchange=()=>{$('amount').textContent=document.querySelectorAll('.song :checked').length+' marcados'}}
    el('time',b.hora+'–'+b.hora_fim,row);
    const info=el('span',b.titulo,row);
    const note=b.conflito?'Bate com '+b.conflito:b.limite?'Prazo: '+b.limite.split('-').reverse().join('/'):b.fixo?'Horário que você disse':'';
    if(note)el('small',note,info);
    if(!review&&i<j.done)el('b','✓',row);
  }
}
function showTable(j){
  const box=$('view'),t=j.table;
  const grid=el('div','',box,'grid'), table=el('table','',grid);
  const head=el('tr','',table);
  for(const col of t.cols)el('th',col,head);
  for(const row of t.rows.slice(0,j.done)){
    const tr=el('tr','',table);
    row.forEach((v,i)=>el('td',typeof v==='number'?v.toLocaleString('pt-BR',t.moneyCols[i]?{style:'currency',currency:'BRL'}:{maximumFractionDigits:2}):v,tr));
  }
  grid.scrollTop=grid.scrollHeight;
  if(j.state==='fim'){
    for(const {i,value} of t.totals)el('p',t.cols[i]+' · '+value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),box);
    el('p',j.file,box);
  }
}
// O que vem depois e o que já terminou. Fica fora do #view para não apagar o que ele está digitando.
const COISA={spotify:'Playlist',planilha:'Planilha',agenda:'Agenda',pc:'Computador',aprender:'Aprender',repetir:'Tarefa ensinada'};
let filaKey='';
function showQueue(j,input){
  const fila=j.fila||[],feitos=j.feitos||[],ativa=!!j.id&&!['fim','erro','cancelada'].includes(j.state);
  $('mais').hidden=input||!ativa;
  $('fila').hidden=!(fila.length||feitos.length||!$('mais').hidden);
  $('proximo').hidden=!j.proximo;
  if(j.proximo)$('proximo').textContent='Próximo pedido em '+j.proximo+' s';
  const key=JSON.stringify([fila,feitos,j.parada,!!j.proximo,ativa]);
  if(key===filaKey)return;filaKey=key;
  const box=$('espera'),out=$('feitos');box.replaceChildren();out.replaceChildren();
  if(fila.length){
    const topo=el('div','',box,'line');el('h2','Depois desta',topo);
    if(j.parada)button('Continuar a fila',()=>send('seguir'),true,topo);
    else if(j.proximo)button('Esperar',()=>send('segurar'),false,topo);
    for(const x of fila){
      const row=el('div','',box,'song pedido'),info=el('span',x.text,row);
      el('small',COISA[x.kind]||'',info);
      button('✕',()=>send('tirar',{item:x.id}),false,row).setAttribute('aria-label','Tirar da fila: '+x.text);
    }
    if(ativa)button('Parar tudo',()=>send('parar_tudo'),false,box);
  }
  if(feitos.length){
    el('h2','Já terminaram',out);
    for(const x of feitos){
      const row=el('div','',out,'song pedido'),info=el('span',x.name,row);
      el('small',(x.state==='erro'?'Interrompida · ':'')+x.msg,info);
      if(x.abrir)button('Abrir',async()=>{const r=await send('open',{id:x.id});if(typeof r==='string'&&r)throw Error(r)},false,row);
      if(x.desfazer)button('Desfazer',()=>send('undo',{id:x.id}),false,row);
    }
  }
}
$('mais').onsubmit=async e=>{
  e.preventDefault();$('error').textContent='';
  const pedido=$('outro').value.trim();if(!pedido)return;
  try{await send('request',{pedido});$('outro').value='';await refresh()}catch(x){$('error').textContent=x.message}
};
// "Aprende isso": enquanto ele mostra, a revisão dos passos, e a repetição.
let lista;
async function showTaught(){
  const l=lista=await send('aprendidas'),box=$('lista');box.replaceChildren();
  for(const t of l){
    const row=el('div','',box,'song pedido'),info=el('span',t.nome,row);
    el('small',t.passos+(t.passos===1?' passo':' passos')+(t.usos?' · repetida '+t.usos+(t.usos===1?' vez':' vezes'):''),info);
    button('Fazer',async()=>{await send('request',{pedido:t.nome,tipo:'repetir'});composition=false;last=''},false,row);
    const f=button('Esquecer',async()=>{if(f.textContent==='Esquecer'){f.textContent='Esquecer mesmo?';return}await send('esquecer',{item:t.id});await showTaught()},false,row);
  }
}
button('Ensinar uma tarefa',async()=>{await send('request',{pedido:'aprende isso',tipo:'aprender'});composition=false;last=''},false,$('ensinar'));
function showSteps(j){
  const box=$('view');
  if(j.gravando){
    // o cartão é pequeno: o último passo entra no lugar da instrução
    if(j.passos?.length)$('msg').textContent=j.passos.at(-1).texto;
    if(j.aviso)$('msg').textContent=j.aviso;
    return;
  }
  if(j.kind==='aprender'&&j.state==='revisar'){
    if(j.aviso)el('p',j.aviso,box,'aviso');
    const name=el('label','Nome da tarefa',box),field=el('input','',name);
    field.type='text';field.id='title';field.maxLength=60;field.value=j.name||'';field.placeholder='Ex.: cadastrar cliente';
    el('h2','Passos',box);
    j.passos.forEach((p,i)=>{
      const row=el('div','',box,'song passo');row.dataset.i=i;
      el('small',String(i+1),row);const info=el('span',p.texto,row);
      if(p.tipo==='digitar'){
        const label=el('label','',info,'muda'),c=el('input','',label);c.type='checkbox';c.name='muda';label.append('Muda a cada vez: perguntar na hora');
      }
      const x=button('✕',()=>{row.remove()},false,row);x.setAttribute('aria-label','Tirar o passo '+(i+1));
    });
    return;
  }
  if(j.state==='dados'){
    for(const q of j.perguntas){
      const label=el('label',q.campo,box),f=el('input','',label);f.type='text';f.name='dado';f.dataset.i=q.i;f.maxLength=2000;f.placeholder='Da última vez: '+q.exemplo;
    }
    el('p','O que ficar em branco eu não escrevo.',box);box.querySelector('input')?.focus();return;
  }
  const steps=el('ol','',box),fim=j.state==='fim';
  (j.passos||[]).forEach((p,i)=>el('li',(j.kind==='repetir'&&(fim||i<j.done)?'✓ ':'')+p.texto,steps,j.state==='rodando'&&i===j.done?'active':''));
  steps.querySelector('.active')?.scrollIntoView({block:'nearest'});
}
function draw(j){
  if(j.state==='bloqueada'){
    $('fila').hidden=true;filaKey='';$('espera').replaceChildren();$('feitos').replaceChildren();$('outro').value='';
    current='';$('pedido').value='';
    $('job').hidden=$('compose').hidden=true;
    $('view').replaceChildren();$('actions').replaceChildren();$('error').textContent='Desbloqueie a NOVA.';last='';return;
  }
  if(current!==j.id){$('original').parentNode.open=false;current=j.id;composition=false;$('error').textContent='';document.querySelector('main').scrollTop=0}
  const input=!j.id||composition;
  countdown(j);showQueue(j,input);
  $('job').hidden=input;$('compose').hidden=!input;
  document.body.classList.toggle('gravando',!!j.gravando);
  if(input){$('engine').textContent='';$('actions').replaceChildren();if(!lista){lista=[];showTaught().catch(()=>{lista=undefined})}return}
  lista=undefined;
  const key=[j.id,j.state,j.done,j.paused,j.msg,j.task?.status,j.task?.etapa,j.task?.acoes,j.saving,j.stage,j.url,j.notice,j.gravando&&j.passos?.at(-1)?.texto,j.gravando&&j.aviso,j.travou].join('|');
  if(last===key)return;
  if(j.kind==='spotify' && j.state!==previousState){
    document.querySelector('main').scrollTop=0;
    previousState=j.state;
  }
  last=key;
  const act=(cmd,args)=>send(cmd,{id:j.id,...args});
  const box=$('view'),done=['fim','erro','cancelada'].includes(j.state);
  const answer=$('answer')?.value||'';
  if(j.state!=='revisar')held='';
  // Mantenha o botão pressionável enquanto uma nova faixa chega.
  const footer=j.live && !done ? [j.id,!!j.paused,!!j.url].join('|') : '';
  const keepFooter=footer && footerKey===footer && $('actions').childElementCount;
  footerKey=footer;
  box.replaceChildren();
  if(!keepFooter)$('actions').replaceChildren();
  $('engine').textContent=j.engine||'';
  $('kind').textContent={spotify:'Spotify',pc:'Computador',planilha:'Planilha ao vivo',agenda:'Agenda',aprender:'Aprender',repetir:'Tarefa ensinada'}[j.kind];
  $('original').textContent=j.text;
  $('name').textContent=j.name||({pc:'Controle do computador',spotify:'Montar playlist',planilha:'Montar planilha',agenda:'Organizar a agenda',aprender:j.gravando?'Estou olhando':'O que eu vi',repetir:'Repetir a tarefa'})[j.kind];
  $('state').textContent=({autorizar:'Revisão',conectar:'Conectar sua conta',erro:'Interrompida',fim:'Concluída',cancelada:'Cancelada',revisar:'Confira',duvida:'Preciso de você',dados:'Preciso de você'})[j.state]||(j.gravando?'Gravando':j.travou?'Preciso de você':j.paused?'Pausada':'Em andamento');
  if(j.kind==='spotify' && j.state==='rodando' && !j.paused){
    $('state').textContent=j.saving?(j.stage==='verifying'?'Conferindo':j.mode==='visual'?'Controlando o Spotify':j.live?'Montando ao vivo':'Salvando'):'Procurando faixas';
  }
  $('amount').textContent=j.gravando?j.done+(j.done===1?' passo':' passos'):j.kind==='aprender'?'':j.total?j.done+' / '+j.total:'';
  $('msg').textContent=j.live&&j.paused&&j.state==='rodando'&&j.mode!=='visual'?'Montagem pausada. Continue quando quiser.':j.msg;
  $('meter').classList.toggle('stream',j.live&&j.state==='rodando');
  const meter=document.querySelector('progress');
  meter.max=Math.max(1,j.total||0);
  if(done||j.total)meter.value=j.state==='fim'?meter.max:j.done;else meter.removeAttribute('value');
  if(!keepFooter)$('hint').textContent='';
  if(j.state==='autorizar'){
    $('original').parentNode.open=true;
    el('p','Vou controlar janelas, mouse e teclado. O modelo configurado recebe o pedido, nomes das janelas e elementos visíveis. Se necessário, o Gemini pode receber uma imagem da janela. Feche dados privados antes de iniciar.',box);
    el('p','Movimente o mouse ou pressione Ctrl + Alt + P para pausar. Confira no robô as ações que exigem autorização.',box);
    button('Iniciar no PC',()=>act('start'),true);
  }
  if(j.state==='conectar'){
    button('Conectar Spotify',async()=>{const r=await act('connect');$('error').textContent=r.instrucoes||r.aviso},true);
    button('Já conectei',()=>act('retry'));
  }
  if(j.state==='duvida')showUnderstood(j,true);
  if(j.kind==='agenda'&&j.blocos){
    showUnderstood(j,j.state==='revisar');showBlocks(j);
    if(j.state==='revisar')button('Colocar na agenda',()=>act('save',{selected:Array.from(document.querySelectorAll('.song :checked'),n=>n.value)}),true);
    if(done&&j.desfazer)button('Desfazer',()=>act('undo'));
  }
  if(j.kind==='spotify'&&j.songs){
    if(!j.saving)showUnderstood(j,j.state==='revisar');
    if(j.notice)el('p',j.notice,box);
    showSongs(j,j.state==='revisar');
    if(j.state==='revisar'){
      button('Montar playlist',()=>act('save',{mode:document.querySelector('[name=mode]:checked').value,name:$('title').value,selected:Array.from(document.querySelectorAll('.song :checked'),n=>n.value)}),true);
    }
  }
  if(j.table)showTable(j);
  if(['aprender','repetir'].includes(j.kind)&&!(j.state==='erro'&&j.kind==='aprender'))showSteps(j);
  if(j.kind==='aprender'&&j.state==='revisar')button('Guardar',()=>act('save',{name:$('title').value,passos:Array.from(document.querySelectorAll('.passo'),n=>({i:+n.dataset.i,perguntar:!!n.querySelector('[name=muda]')?.checked}))}),true);
  if(j.state==='dados')button('Começar',()=>act('dados',{respostas:Object.fromEntries(Array.from(document.querySelectorAll('[name=dado]'),n=>[n.dataset.i,n.value.trim()]))}),true);
  if(j.state==='fim'&&(j.kind==='aprender'||j.kind==='repetir'))button(j.kind==='aprender'?'Fazer agora':'Fazer de novo',()=>send('request',{pedido:j.name,tipo:'repetir'}),j.kind==='aprender');
  if(j.task){
    const t=j.task;
    if(t.janela)el('small',t.janela,box);
    const steps=el('ol','',box);
    for(const e of t.etapas)el('li',(e.estado==='feita'?'✓ ':'')+e.texto,steps,e.estado==='fazendo'?'active':'');
    if(j.paused){
      const label=el('label','Resposta ou orientação adicional',box);
      const a=el('input','',label);a.type='text';a.id='answer';a.value=answer;a.maxLength=300;
    }
  }
  if(done){
    if(j.file||j.url)button(j.file?'Abrir planilha':'Abrir no Spotify',async()=>{const r=await act('open');if(typeof r==='string'&&r)throw Error(r)},true);
    button('Novo pedido',()=>{composition=true;$('pedido').value='';$('error').textContent=''});
    if(j.state!=='fim'&&!['aprender','repetir'].includes(j.kind))button('Editar pedido',()=>{composition=true;$('pedido').value=j.text});
    return;
  }
  if(keepFooter||j.saving&&!j.live)return;
  if(j.gravando){
    button('Pronto',()=>act('pronto'),true);button('Cancelar',()=>act('cancel'));
    $('hint').textContent='';return;
  }
  if(j.state==='rodando'){
    if(j.travou)button('Pular este passo',()=>act('pular'));
    button(j.paused?'Continuar':'Pausar',()=>act(j.paused?'resume':'pause',{answer:$('answer')?.value}),true);
    $('hint').textContent='Ctrl + Alt + P pausa a tarefa. Fechar a janela também pausa.';
  }
  if(j.live){
    if(j.url&&j.mode!=='visual')button('Ver no Spotify',()=>act('open'));
    $('hint').textContent='Ctrl + Alt + P para pausar. Parar mantém a playlist e as faixas já enviadas.';
  }
  if(j.mode==='visual'&&j.saving)$('hint').textContent='Mova o mouse ou use Ctrl + Alt + P para pausar. Parar mantém a lista e as músicas já adicionadas.';
  button(j.live?'Parar':'Cancelar',()=>act('cancel'));
}
// A montagem começa sozinha; qualquer clique, rolagem ou tecla aqui segura.
let held='';
function countdown(j){
  const n=j.state==='revisar'&&held!==j.id?j.auto:0;
  $('auto').hidden=!n;
  if(n)$('auto').textContent='Começo em '+n+' s. Toque na tela para segurar.';
}
for(const type of ['pointerdown','keydown','wheel'])addEventListener(type,e=>{
  if(!previous?.auto||held===previous.id||previous.state!=='revisar')return;
  held=previous.id;countdown(previous);
  send('hold',{id:previous.id}).catch(()=>{});
},{passive:true,capture:true});
async function refresh(){
  const ticket=++seq;
  const state=await send('status',previous?{id:previous.id,done:previous.done,state:previous.state}:{});
  if(ticket!==seq)return;
  if(state.id && state.id===previous?.id){
    for(const field of ['table','songs','missing','blocos'])if(!(field in state))state[field]=previous[field];
  }
  previous=state;draw(state);
}
async function tick(){
  try{await refresh()}catch(e){$('error').textContent=e.message}
  setTimeout(tick,document.hidden?1400:350);
}
tick();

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
}
let current='',last='',composition=false,seq=0,previous;
const examples={
  'Spotify':'Crie uma playlist com 20 músicas de rock dos anos 2000 sem versões ao vivo',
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
function showSongs(j,review){
  const box=$('view');
  if(review){
    const name=el('label','Nome da playlist privada',box);
    const field=el('input','',name);field.type='text';field.value=j.name;field.maxLength=100;field.id='title';
  }
  if(j.missing?.length){
    const det=el('details','',box);
    el('summary','Não incluídas ou repetidas · '+j.missing.length,det);
    el('p',j.missing.join('\n'),det);
  }
  for(const s of j.songs||[]){
    const row=el('label','',box,'song');
    if(review){
      const c=el('input','',row);c.type='checkbox';c.checked=true;c.value=s.id;
      c.onchange=()=>{$('amount').textContent=document.querySelectorAll('.song :checked').length+' selecionadas'};
    }
    const info=el('span',s.name,row);el('small',[s.artist,s.year].filter(Boolean).join(' · '),info);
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
function draw(j){
  if(j.state==='bloqueada'){
    current='';$('pedido').value='';
    $('job').hidden=$('compose').hidden=true;
    $('view').replaceChildren();$('actions').replaceChildren();$('error').textContent='Desbloqueie a NOVA.';last='';return;
  }
  if(current!==j.id){$('original').parentNode.open=false;current=j.id;composition=false;$('error').textContent='';document.querySelector('main').scrollTop=0}
  const input=!j.id||composition;
  $('job').hidden=input;$('compose').hidden=!input;
  if(input){$('engine').textContent='';$('actions').replaceChildren();return}
  const key=[j.id,j.state,j.done,j.paused,j.msg,j.task?.status,j.task?.etapa,j.task?.acoes,j.saving].join('|');
  if(last===key)return;
  last=key;
  const act=(cmd,args)=>send(cmd,{id:j.id,...args});
  const box=$('view'),done=['fim','erro','cancelada'].includes(j.state);
  const answer=$('answer')?.value||'';
  box.replaceChildren();$('actions').replaceChildren();
  $('engine').textContent=j.engine||'';
  $('kind').textContent={spotify:'Spotify',pc:'Computador',planilha:'Planilha ao vivo'}[j.kind];
  $('original').textContent=j.text;
  $('name').textContent=j.name||({pc:'Controle do computador',spotify:'Montar playlist',planilha:'Montar planilha'})[j.kind];
  $('state').textContent=({autorizar:'Revisão',conectar:'Conectar sua conta',erro:'Interrompida',fim:'Concluída',cancelada:'Cancelada',revisar:'Revisar seleção'})[j.state]||(j.paused?'Pausada':'Em andamento');
  $('amount').textContent=j.total?j.done+' / '+j.total:'';
  $('msg').textContent=j.msg;
  const meter=document.querySelector('progress');
  meter.max=Math.max(1,j.total||0);
  if(done||j.total)meter.value=j.state==='fim'?meter.max:j.done;else meter.removeAttribute('value');
  $('hint').textContent='';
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
  if(j.kind==='spotify'&&j.songs){
    showSongs(j,j.state==='revisar');
    if(j.state==='revisar'){
      button('Criar playlist privada',()=>act('save',{name:$('title').value,selected:Array.from(document.querySelectorAll('.song :checked'),n=>n.value)}),true);
    }
  }
  if(j.table)showTable(j);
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
    if(j.state!=='fim')button('Editar pedido',()=>{composition=true;$('pedido').value=j.text});
    return;
  }
  if(j.saving)return;
  if(j.state==='rodando'){
    button(j.paused?'Continuar':'Pausar',()=>act(j.paused?'resume':'pause',{answer:$('answer')?.value}),true);
    $('hint').textContent='Ctrl + Alt + P pausa a tarefa. Fechar a janela também pausa.';
  }
  button('Cancelar',()=>act('cancel'));
}
async function refresh(){
  const ticket=++seq;
  const state=await send('status',previous?{id:previous.id,done:previous.done,state:previous.state}:{});
  if(ticket!==seq)return;
  if(state.id && state.id===previous?.id){
    for(const field of ['table','songs','missing'])if(!(field in state))state[field]=previous[field];
  }
  previous=state;draw(state);
}
async function tick(){
  try{await refresh()}catch(e){$('error').textContent=e.message}
  setTimeout(tick,document.hidden?1400:350);
}
tick();

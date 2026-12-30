(() => {
'use strict';
const $=s=>document.querySelector(s), by=id=>document.getElementById(id);
const defaultEdge=40;
const demo=!window.NOVA_TOKEN, photos=[];
let current=0, ready=false, busy=false, origin='', timer;
let artReady=false, fichaCodex=null;
const cfgFotos=[]; let cfgItens=[], cfgTipo='', cfgLendo=0;
VitrineArte.ready.then(()=>{artReady=true;if(photos.length)render()});
const note=s=>by('msg').textContent=s;
function showEditor(edit){
  by('inputs').hidden=edit;by('fields').hidden=!edit;
  by('source').setAttribute('aria-pressed',!edit);by('edit').setAttribute('aria-pressed',edit);
  by('editor').scrollTop=0;
}
function lock(v){
  busy=v;
  for(const id of ['inputs','fields','reset','source','edit','pack','post','phone','cover','align','mask','screen','back','next']) by(id).disabled=v;
}
function fill(d){
  for(const k of ['nome','tipo','estado','descricao','pagamento','garantia','preco']) by(k).value=d[k]??'';
  by('specs').value=(d.destaques||[]).join('\n');
  by('review').textContent=d.revisar||'';
  fichaCodex=d.especificacoes||null;
  origin=d.parcial?'Revisão necessária':d.modelo||'Manual';
  ready=!!d.nome;
}
function record(){
  const value=id=>by(id).value.trim();
  return {nome:value('nome'),tipo:value('tipo'),estado:value('estado'),preco:Number(value('preco'))||null,
    pagamento:value('pagamento'),garantia:value('garantia'),descricao:value('descricao'),
    destaques:value('specs').split('\n').map(x=>x.trim()).filter(Boolean)};
}
function price(d){return d.preco?d.preco.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Sob consulta'}
function caption(d){
  const pay=VitrineFicha.payment(d.preco,d.pagamento);
  const amount=price(d)+(pay.cash?' à vista':'');
  return [[d.nome,d.estado].filter(Boolean).join(' · '),d.descricao,d.destaques.map(x=>'• '+x).join('\n'),
    [[amount,pay.line].filter(Boolean).join(pay.cash?' ':'\n'),pay.total,d.garantia&&'Garantia de '+d.garantia].filter(Boolean).join('\n'),
    'GSM Assistência Técnica\nCentro de São Roque · SP'].filter(Boolean).join('\n\n');
}
function showZoom(img,text){
  const el=$('#zoom img');el.hidden=!img;if(img)el.src=img.toDataURL('image/jpeg',.96);
  $('#zoom pre').textContent=text||'';by('zoom').showModal();
}
function cleanCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
async function load(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>20000000) throw Error('Use JPG, PNG ou WebP de até 20 MB.');
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  const ratio=Math.min(1,2000/Math.max(bitmap.width,bitmap.height));
  const image=cleanCanvas(Math.max(1,Math.round(bitmap.width*ratio)),Math.max(1,Math.round(bitmap.height*ratio)));
  image.getContext('2d').drawImage(bitmap,0,0,image.width,image.height);bitmap.close();
  const t=cleanCanvas(120,90);t.getContext('2d').drawImage(image,0,0,120,90);
  return {image,points:[],screen:[],thumb:t.toDataURL(),original:false,auto:true,angle:0,edge:defaultEdge};
}
/* ---------- foto da configuração: lida duas vezes, comparada pelo código ---------- */
// a foto inteira e, se for grande, dois recortes que se cobrem: a letra pequena da etiqueta chega legível
async function loadCfg(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>20000000) throw Error('Use JPG, PNG ou WebP de até 20 MB.');
  const b=await createImageBitmap(file,{imageOrientation:'from-image'}), W=b.width, H=b.height;
  const corte=(x,y,w,h)=>{const s=Math.min(1,1600/Math.max(w,h)),c=cleanCanvas(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s))),g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(b,x,y,w,h,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.93)};
  const partes=[corte(0,0,W,H)];
  if(Math.max(W,H)>1800){const t=.56;if(W>=H)partes.push(corte(0,0,W*t,H),corte(W*(1-t),0,W*t,H));else partes.push(corte(0,0,W,H*t),corte(0,H*(1-t),W,H*t))}
  b.close();return partes;
}
async function addCfg(files){
  if(busy||demo||!files.length)return;
  if(cfgFotos.length+files.length>3)return note('Use até três fotos da configuração.');
  try{for(const f of files)cfgFotos.push(await loadCfg(f));note('')}catch(e){return note(e.message)}
  pintaCfg();lerCfg();
}
async function lerCfg(){
  const vez=++cfgLendo;cfgItens=[];
  if(!cfgFotos.length){cfgLendo=0;pintaCfg();return}
  pintaCfg('Lendo a foto duas vezes para comparar…');
  try{
    let r;for(let k=0;;k++){try{r=await ferramenta('vitrine_config_ler',{modelo:by('model').value,fotos:cfgFotos.flat()});break}catch(e){if(vez!==cfgLendo||k>90||!/foto anterior/.test(e.message))throw e;await new Promise(z=>setTimeout(z,2000));if(vez!==cfgLendo)return}}
    if(vez!==cfgLendo)return;
    cfgItens=r.itens;cfgTipo=r.tipo;ready=false;cfgLendo=0;pintaCfg('',r.aviso);
  }catch(e){if(vez===cfgLendo){cfgLendo=0;pintaCfg('',e.message)}}
}
const configLida=()=>Object.fromEntries(cfgItens.filter(i=>i.valor.trim()).map(i=>[i.campo,i.valor.trim()]));
const nomeLido=()=>{const c=configLida(),m=c.Modelo||'',a=c.Marca||'';return m&&a&&!m.toLowerCase().startsWith(a.toLowerCase())?a+' '+m:m};
function pintaCfg(lendo='',aviso=''){
  by('cfgFotos').replaceChildren(...cfgFotos.map((p,i)=>{const w=document.createElement('div'),im=new Image(),x=document.createElement('button');im.src=p[0];im.alt='Foto da configuração '+(i+1);x.type='button';x.textContent='×';x.title='Retirar foto';x.setAttribute('aria-label','Retirar foto da configuração '+(i+1));x.onclick=()=>{cfgFotos.splice(i,1);lerCfg()};w.append(im,x);return w}));
  by('cfg').hidden=!cfgFotos.length;by('cfgLer').hidden=!!lendo;
  const falta=cfgItens.filter(i=>i.estado==='escolher'&&!i.valor).length,ver=cfgItens.filter(i=>i.estado==='conferir').length;
  by('cfgTitulo').textContent=lendo||(!cfgItens.length?'Não consegui ler':falta?(falta===1?'Escolha 1 campo':'Escolha '+falta+' campos'):ver?(ver===1?'Confira 1 campo':'Confira '+ver+' campos'):'Configuração lida e conferida');
  by('cfgAviso').textContent=aviso;
  by('cfgItens').replaceChildren(...cfgItens.map(i=>{
    const l=document.createElement('label'),c=document.createElement('input'),t=document.createElement('small'),s=document.createElement('small');
    l.className=i.estado==='escolher'&&!i.valor?'falta':i.estado==='conferir'?'confira':'';
    c.value=i.valor;c.maxLength=140;c.oninput=()=>{i.valor=c.value;i.estado='seu';ready=false};c.onchange=()=>pintaCfg('',by('cfgAviso').textContent);
    s.textContent=i.estado==='seu'?'Você confirmou':i.motivo;t.textContent=i.trecho&&i.estado!=='certo'&&i.estado!=='seu'?'Na foto: “'+i.trecho+'”':'';
    if(i.trecho)c.title='Na foto: '+i.trecho;l.append(i.campo,c);
    if(i.opcoes&&i.estado==='escolher'){const o=document.createElement('div');o.className='ops';o.append(...i.opcoes.map(v=>{const b=document.createElement('button');b.type='button';b.textContent=v;b.onclick=e=>{e.preventDefault();i.valor=v;i.estado='seu';ready=false;note('');pintaCfg('',by('cfgAviso').textContent)};return b}));const q=document.createElement('b');q.textContent=i.motivo+'. Qual é o certo?';l.append(q,o)}else l.append(s);
    if(t.textContent)l.append(t);return l;
  }));
}
// o que vai para o Codex: o nome e a configuração já conferidos, junto com o que você escreveu
function descricaoCompleta(){
  const b=by('brief').value.trim(),c=configLida(),n=nomeLido();if(!Object.keys(c).length)return b;
  const linhas=Object.entries(c).filter(([k])=>k!=='Marca'&&k!=='Modelo').map(([k,v])=>k+': '+v);
  return [n,b,linhas.length?'Configuração conferida na foto (vale mais que o texto acima):\n'+linhas.join('\n'):''].filter(Boolean).join('\n').slice(0,3000);
}
async function add(files){
  if(busy||!files.length)return;
  if(photos.length+files.length>6)return note('A vitrine aceita até seis fotos por produto.');
  lock(true);note('Preparando fotos…');
  try{
    const items=[];for(const f of files)items.push(await load(f));
    photos.push(...items);ready=false;note('Confira a descrição e escolha o modelo antes de gerar.');
  }catch(e){note(e.message)}finally{lock(false);render()}
}
function thumbs(){
  by('photos').replaceChildren();
  photos.forEach((p,i)=>{
    const wrap=document.createElement('div'),btn=document.createElement('button'),del=document.createElement('button'),img=new Image();
    img.src=p.thumb;img.alt='Foto '+(i+1);btn.append(img);btn.onclick=()=>{current=i;render()};
    btn.className=current===i?'active':'';del.textContent='×';del.title='Retirar foto';
    del.onclick=()=>{adjustments.delete(p.points);photos.splice(i,1);current=0;ready=false;render()};
    wrap.append(btn,del);by('photos').append(wrap);
  });
}
function toJpeg(p){
  const scale=Math.min(1,1280/Math.max(p.image.width,p.image.height));
  const c=cleanCanvas(Math.max(1,p.image.width*scale),Math.max(1,p.image.height*scale)),x=c.getContext('2d');
  x.drawImage(p.image,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.92);
}
async function generate(){
  if(busy||demo)return;
  if(cfgLendo)return note('Ainda estou lendo a foto da configuração. Espere só um pouco.');
  if(cfgItens.some(i=>i.estado==='escolher'&&!i.valor.trim()))return note('Falta escolher um campo da configuração, aqui em cima.');
  const cfg=configLida(),descricao=descricaoCompleta(),modelo=by('model').value;
  if(!photos.length||!descricao)return note('Adicione pelo menos uma foto do aparelho e descreva o produto ou coloque a foto da configuração.');
  lock(true);note('O Codex está preparando a legenda e os recortes. Aguarde…');
  try{
    const res=await fetch('/api/tool',{method:'POST',headers:{'Content-Type':'application/json','x-nova-token':window.NOVA_TOKEN},
      body:JSON.stringify({name:'vitrine_gsm_gerar',args:{modelo,descricao,fotos:photos.map(toJpeg)}})});
    const {result,error}=await res.json();if(!res.ok||!result)throw Error(error||'Falha na resposta do Codex.');
    if(Object.keys(cfg).length){
      const briga=VitrineFicha.conflitos(by('brief').value,cfg);
      result.nome=nomeLido().slice(0,80)||result.nome;if(cfgTipo)result.tipo=cfgTipo;
      result.destaques=VitrineFicha.comConfig(result.destaques,cfg);
      result.especificacoes={...result.especificacoes,...Object.fromEntries(Object.entries(cfg).filter(([k])=>VitrineFicha.CAMPOS.includes(k)))};
      if(briga.length)result.revisar=[briga.join('. ')+'. Usei a foto.',result.revisar].filter(Boolean).join(' ');
    }
    fill(result);
    photos.forEach((p,i)=>{
      // Uma nova tentativa sem contorno não deve apagar um recorte já conferido.
      if(result.contornos[i]?.length){
        p.points=result.contornos[i];p.original=false;
        if(!p.manualScreen)p.screen=result.telas?.[i]||[];
      }
    });
    const missing=photos.findIndex(p=>!p.points.length&&!p.original);
    current=Math.max(0,missing);showEditor(true);
    note(missing>=0?'Clique em Recorte para marcar o produto ou manter a foto original.':'Revise o contorno de cada foto, os dados e as duas artes.');
  }catch(e){note(e.message+' Seus arquivos continuam aqui.')}
  finally{lock(false);render()}
}
function background(x,w,h){
  const kind=by('style').value;
  if(kind==='gold')return VitrineArte.studio(x,w,h);
  const palette={coal:['#0e1014','#323942','#808895','#1b1d21'],cream:['#dec6a7','#fff8e7','#fff','#ede2d4']}[kind];
  const g=x.createRadialGradient(w*.55,h*.4,0,w*.5,h*.48,w*.7);
  g.addColorStop(0,palette[1]);g.addColorStop(1,palette[0]);
  x.fillStyle=g;x.fillRect(0,0,w,h);
  x.save();x.scale(1,.33);
  const floor=x.createRadialGradient(w*.51,h*2.45,0,w*.51,h*2.45,w*.75);
  floor.addColorStop(0,palette[2]);floor.addColorStop(1,palette[3]+'00');
  x.fillStyle=floor;x.fillRect(0,0,w,h*3.1);x.restore();
  const beam=x.createLinearGradient(0,0,w,h*.5);
  [0,.22,.36,.65,.8,1].forEach((v,i)=>beam.addColorStop(v,'#fff0cc'+['00','12','00','00','09','00'][i]));
  x.fillStyle=beam;x.fillRect(0,0,w,h);
}
// Corrige somente a área ocupada pelo produto. A transformação inversa evita
// lacunas entre pixels e usa a foto original em cada mudança de recorte.
function rectify(image, plan) {
  const {box,cos,sin,perspective,shear,offset,mapped}=plan;
  const area=VitrineAlinhamento.bounds(mapped);
  const left=Math.floor(area.left)-1, top=Math.floor(area.top)-1;
  const w=Math.ceil(area.width)+3, h=Math.ceil(area.height)+3;
  const canvas=cleanCanvas(w,h),ctx=canvas.getContext('2d');
  const source=image.getContext('2d').getImageData(0,0,image.width,image.height).data;
  const out=ctx.createImageData(w,h),pixels=out.data;
  const stride=image.width*4;
  for(let row=0;row<h;row++){
    const y=top+row+0.5;
    for(let col=0;col<w;col++){
      const x=left+col+0.5+shear*y;
      const factor=1/(1-perspective*x);
      const u=x*factor, v=y*factor+offset;
      const sx=box.cx+cos*u+sin*v-0.5, sy=box.cy-sin*u+cos*v-0.5;
      const ix=Math.floor(sx),iy=Math.floor(sy);
      if(ix<0||iy<0||ix>=image.width-1||iy>=image.height-1)continue;
      const fx=sx-ix,fy=sy-iy;
      const src=iy*stride+ix*4, dest=(row*w+col)*4;
      for(let ch=0;ch<4;ch++){
        const a=src+ch, b=a+stride;
        pixels[dest+ch]=(source[a]*(1-fx)+source[a+4]*fx)*(1-fy)
                       +(source[b]*(1-fx)+source[b+4]*fx)*fy;
      }
    }
  }
  ctx.putImageData(out,0,0);
  return {canvas,left,top};
}

// Apenas a capa e a foto em revisão precisam ficar prontas para redesenho.
const adjustments=new Map();
function alignment(p,auto) {
  const cached=adjustments.get(p.points);
  if(cached && cached.auto===auto)return cached;
  const {width,height}=p.image;
  const mask=p.points.length>=3;
  const points=mask?p.points.map(([x,y])=>[x*width/1000,y*height/1000]):
    [[0,0],[width,0],[width,height],[0,height]];
  const plan=VitrineAlinhamento.plan(points,auto && mask);
  const corrected=plan.perspective?rectify(p.image,plan):null;
  const entry={auto,plan,corrected,mask,points};
  if(adjustments.size>=2)adjustments.delete(adjustments.keys().next().value);
  adjustments.set(p.points,entry);
  return entry;
}
// Retira a margem do fundo antes da redução. O contorno e a foto ficam intactos.
function cleanBorder(image,entry,strength){
  if(entry.cleaned?.strength===strength)return entry.cleaned;
  const {corrected,points,plan}=entry;
  const outline=corrected?plan.mapped:points;
  const area=VitrineAlinhamento.bounds(outline);
  const left=Math.floor(area.left)-1,top=Math.floor(area.top)-1;
  const canvas=entry.cleaned?.canvas || cleanCanvas(Math.ceil(area.width)+3,Math.ceil(area.height)+3);
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();
  ctx.translate(-left,-top);
  ctx.beginPath();
  for(const [x,y] of outline)ctx.lineTo(x,y);
  ctx.closePath();
  ctx.clip();
  if(corrected)ctx.drawImage(corrected.canvas,corrected.left,corrected.top);
  else ctx.drawImage(image,0,0);
  const inset=VitrineAlinhamento.edgeWidth(outline,strength);
  ctx.globalCompositeOperation='destination-out';
  ctx.lineJoin='round';
  // Transição curta de transparência, sem desfocar a superfície do produto.
  for(const [width,opacity] of [[1.22,0.25],[1,0.65],[0.8,1]]){
    ctx.lineWidth=2*inset*width;
    ctx.globalAlpha=opacity;
    ctx.stroke();
  }
  ctx.restore();
  entry.cleaned={canvas,left,top,strength};
  return entry.cleaned;
}
function hasScreen(p){
  return by('tipo').value==='notebook' && VitrineAlinhamento.validScreen(p.screen,p.points);
}
function product(x,p,w,h,auto=p.auto,angle=p.angle,edge=p.edge){
  const entry=alignment(p,auto);
  const {plan,corrected,mask}=entry;
  const fit=VitrineAlinhamento.fit(plan.mapped,w,h,angle,by('style').value==='gold' ? .90 : .78);
  const tw=fit.box.width*fit.scale,th=fit.box.height*fit.scale;
  x.save();x.translate(w/2,(h+th)/2);
  x.scale(1,.077);const shadow=x.createRadialGradient(0,0,0,0,0,tw*.59);
  shadow.addColorStop(0,'#000e');shadow.addColorStop(.65,'#0009');shadow.addColorStop(1,'#0000');
  x.fillStyle=shadow;x.fillRect(-tw,-tw,tw*2,tw*2);x.restore();
  x.save();
  x.translate(w/2,h/2);
  x.scale(fit.scale,fit.scale);
  x.translate(-fit.box.cx,-fit.box.cy);
  x.rotate(fit.angle);
  const cleaned=mask && edge>0 ? cleanBorder(p.image,entry,edge) : null;
  if(mask && !cleaned){
    x.beginPath();
    plan.mapped.forEach(([a,b])=>x.lineTo(a,b));
    x.closePath();
    x.clip();
  }
  x.imageSmoothingQuality='high';
  x.save();
  if(cleaned){
    if(!corrected)x.transform(...plan.matrix);
    x.drawImage(cleaned.canvas,cleaned.left,cleaned.top);
  }else if(corrected)x.drawImage(corrected.canvas,corrected.left,corrected.top);
  else {
    x.transform(...plan.matrix);
    x.drawImage(p.image,0,0);
  }
  x.restore();
  if(hasScreen(p)){
    const quad=p.screen.map(([a,b])=>plan.project([a*p.image.width/1000,b*p.image.height/1000]));
    VitrineArte.wallpaper(x,quad);
  }
  x.restore();
  return plan.detected;
}
function siteImage(p,c){
  const x=c.getContext('2d');background(x,c.width,c.height);product(x,p,c.width,c.height);
}
function storyImage(d){
  return VitrineArte.story(by('story').getContext('2d'),d,(ctx,w,h)=>{
    background(ctx,w,h);
    product(ctx,photos[0],w,h);
  });
}
function render(){
  clearTimeout(timer);
  thumbs();const d=record(),p=photos[current];
  by('mode').textContent=demo?'Demonstração · sem envio':ready?origin+' · rascunho':'Rascunho local';
  $('.previews').hidden=by('export').hidden=!p;by('empty').hidden=!!p;
  if(!p)return;
  by('counter').textContent=(current+1)+' / '+photos.length;
  by('cover').disabled=!current||busy;by('cover').textContent=current?'Usar como capa':'Capa do Status';
  by('screen').hidden=d.tipo!=='notebook';
  by('screen').setAttribute('aria-pressed',hasScreen(p));
  by('screen').textContent=hasScreen(p)?'Tela · G':'Tela';
  by('tag').textContent=[d.tipo==='pc'?'PC':'Notebook',d.estado].filter(Boolean).join(' · ').toUpperCase();
  by('name').textContent=d.nome||'Seu produto';
  by('summary').textContent=d.destaques.slice(0,3).map(s=>s.replace(/^[^:]+:\s*/,'')).join(' · ');
  by('cost').textContent=price(d);
  siteImage(p,by('site'));const exceeds=storyImage(d);
  const missing=photos.findIndex(f=>!f.original&&!f.points.length);
  const warning=!ready||!d.nome||!d.descricao?'Gere ou preencha o nome e a descrição para revisar.':
    !by('preco').validity.valid?'Confira o preço.':exceeds?'Encurte os textos para caberem no Status.':
    missing>=0?'Foto '+(missing+1)+' sem recorte. Selecione Recorte para ajustar ou manter a foto original.':'';
  by('hint').textContent=warning||(d.tipo==='notebook'?
    (hasScreen(p)?'Confira os cantos da tela. Em Tela, você pode ajustar o G ou voltar à tela original.':
    'Tela original. Para aplicar o G, clique em Tela e marque os quatro cantos internos.'):'Revise fotos e valores. O download não publica o anúncio.');
  by('pack').disabled=by('post').disabled=by('phone').disabled=busy||!artReady||!!warning;
}
const blob=(c,q)=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Falha ao converter JPEG.')),'image/jpeg',q));
async function fotosProntas(){
  const prontas=[];
  for(const [i,p] of photos.entries()){
    const c=cleanCanvas(1440,1080);siteImage(p,c);
    let photo;for(const q of [.95,.89,.82,.74,.65,.52,.4,.3]){photo=await blob(c,q);if(photo.size<=450000)break}
    if(photo.size>450000)throw Error('A foto '+(i+1)+' excedeu 450 KB. Tente outro recorte.');
    prontas.push(photo);
  }
  return prontas;
}
async function pack(){
  if(busy||by('pack').disabled)return;
  lock(true);note('Preparando os arquivos…');
  try{
    const zip=new JSZip(),d=record(),fotos=[];
    for(const [i,photo] of (await fotosProntas()).entries()){
      const arquivo='vitrine-'+(i+1)+'.jpg';zip.file(arquivo,photo);fotos.push({arquivo,alt:d.nome+' · foto '+(i+1)});
    }
    zip.file('status.jpg',await blob(by('story'),.95));
    zip.file('legenda.txt',caption(d));
    const especificacoes=Object.fromEntries(d.destaques.map((s,i)=>{const at=s.indexOf(':');return at>0?[s.slice(0,at).trim(),s.slice(at+1).trim()]:['Item '+(i+1),s]}));
    if(d.garantia)especificacoes.Garantia=d.garantia;
    zip.file('ficha.json',JSON.stringify({...d,especificacoes,fotos},null,2));
    const url=URL.createObjectURL(await zip.generateAsync({type:'blob'}));
    const a=document.createElement('a');a.href=url;a.download='GSM-'+d.nome.replace(/[^a-z0-9-]+/gi,'-')+'.zip';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);note('Pacote preparado. Nenhuma postagem realizada.');
  }catch(e){note(e.message)}finally{lock(false);render()}
}
// Correção manual em coordenadas relativas à foto, sem alterar a imagem de origem.
const edgeControl=by('edge');
const alignDialog=by('alignment'), angleControl=by('angle'), autoControl=by('autoAlign');
function previewAlignment(){
  const canvas=by('alignedPreview'),ctx=canvas.getContext('2d');
  const angle=angleControl.valueAsNumber;
  by('degrees').value=angle.toLocaleString('pt-BR',{minimumFractionDigits:1})+'°';
  background(ctx,canvas.width,canvas.height);
  by('edgeValue').value=edgeControl.disabled?'—':edgeControl.value;
  const detected=product(ctx,photos[current],canvas.width,canvas.height,autoControl.checked,angle,edgeControl.valueAsNumber);
  by('alignmentInfo').textContent=autoControl.disabled?'Use Recorte para detectar as bordas do produto.':
    autoControl.checked&&!detected?'Bordas incertas. Ajuste a inclinação pela grade.':'';
}
by('align').onclick=()=>{
  const p=photos[current];
  angleControl.value=p.angle;
  edgeControl.value=p.edge;
  edgeControl.disabled=!p.points.length;
  autoControl.disabled=!p.points.length;
  autoControl.checked=p.auto&&!autoControl.disabled;
  previewAlignment();
  alignDialog.showModal();
};
autoControl.onchange=angleControl.oninput=edgeControl.oninput=previewAlignment;
by('resetAngle').onclick=()=>{
  autoControl.checked=!autoControl.disabled;
  angleControl.value=0;
  edgeControl.value=defaultEdge;
  previewAlignment();
};
by('applyAngle').onclick=()=>{
  const p=photos[current];
  if(!autoControl.disabled)p.auto=autoControl.checked;
  p.angle=angleControl.valueAsNumber;
  p.edge=edgeControl.valueAsNumber;
  alignDialog.close();
  render();
};
const cut=$('#cut canvas');
const cutHelp=by('cutHelp').textContent;
let points=[],history=[],drag=-1,drawing=false,editingScreen=false;
function draw(){
  const x=cut.getContext('2d'),w=cut.width,h=cut.height;
  x.drawImage(photos[current].image,0,0,w,h);
  const xy=([a,b])=>[a*w/1000,b*h/1000];
  x.lineWidth=2;x.strokeStyle='#fff';x.beginPath();
  points.forEach(p=>x.lineTo(...xy(p)));if(points.length>=3)x.closePath();x.stroke();
  if(points.length>2){x.rect(0,0,w,h);x.fillStyle='#0008';x.fill('evenodd')}
  for(const p of points){x.beginPath();x.arc(...xy(p),5,0,2*Math.PI);x.fillStyle='#fff';x.fill();x.strokeStyle='#000';x.stroke()}
}
function point(e){
  const r=cut.getBoundingClientRect(),norm=t=>Math.round(Math.min(1,Math.max(0,t))*1000);
  return [norm((e.clientX-r.left)/r.width),norm((e.clientY-r.top)/r.height)];
}
function dist(a,b){return Math.hypot((a[0]-b[0])*cut.clientWidth/1000,(a[1]-b[1])*cut.clientHeight/1000)}
function nearest(p){return points.findIndex(q=>dist(p,q)<11)}
function save(){history.push(points.slice());if(history.length>80)history.shift()}
cut.onpointerdown=e=>{
  cut.setPointerCapture(e.pointerId);save();const p=point(e);drag=nearest(p);
  if(drag<0){
    if(editingScreen && points.length>=4)return;
    drag=points.length;
    if(!drawing&&points.length>=3){
      let best=Infinity;
      points.forEach((a,i)=>{const b=points[(i+1)%points.length],s=dist(a,p)+dist(b,p)-dist(a,b);if(s<best){best=s;drag=i+1}});
    }
    points.splice(drag,0,p);
  }
  draw();
};
cut.onpointermove=e=>{if(drag>=0){points[drag]=point(e);draw()}};
cut.onlostpointercapture=()=>{drag=-1};
cut.ondblclick=e=>{if(editingScreen)return;const i=nearest(point(e));if(i>=0){save();points.splice(i,1);draw()}};
function openCut(screen){
  editingScreen=screen;
  by('cutTitle').textContent=screen?'Tela do notebook':'Recorte da foto';
  by('cutHelp').textContent=screen?'Marque os quatro cantos internos da tela, começando pelo superior esquerdo e seguindo em sentido horário. Arraste para ajustar.':cutHelp;
  by('original').textContent=screen?'Tela original':'Manter original';
  const p=photos[current],im=p.image;
  const scale=Math.min(760/im.width,innerHeight*.59/im.height);
  cut.width=im.width*scale;cut.height=im.height*scale;cut.style.width=cut.width+'px';
  points=(screen?p.screen:p.points).slice();history=[];drag=-1;drawing=!points.length;
  draw();by('cut').showModal();
}
by('mask').onclick=()=>openCut(false);
by('screen').onclick=()=>openCut(true);
by('clear').onclick=()=>{save();points=[];drawing=true;draw()};
by('undo').onclick=()=>{if(history.length){points=history.pop();draw()}};
by('apply').onclick=()=>{
  if(editingScreen){
    const p=photos[current];
    if(!VitrineAlinhamento.validScreen(points,p.points))return alert('Marque quatro cantos dentro do recorte, na ordem indicada.');
    p.screen=points;p.manualScreen=true;by('cut').close();render();return;
  }
  const area=points.reduce((s,[a,b],i)=>{const [u,v]=points[(i+1)%points.length];return s+a*v-b*u},0);
  if(Math.abs(area)<2000)return alert('Marque pelo menos três pontos ao redor do produto.');
  photos[current].points=points;photos[current].original=false;by('cut').close();render()
};
by('original').onclick=()=>{
  const p=photos[current];
  p.screen=[];p.manualScreen=true;
  if(!editingScreen){p.points=[];p.original=true}
  by('cut').close();render();
};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
by('back').onclick=()=>{current=(current+photos.length-1)%photos.length;render()};
by('next').onclick=()=>{current=(current+1)%photos.length;render()};
by('cover').onclick=()=>{photos.unshift(...photos.splice(current,1));current=0;render()};
by('source').onclick=()=>showEditor(false);
by('edit').onclick=by('manual').onclick=()=>{
  if(!by('descricao').value)by('descricao').value=by('brief').value.slice(0,700);
  if(cfgItens.length&&!by('nome').value){const c=configLida();by('nome').value=nomeLido().slice(0,80);if(cfgTipo)by('tipo').value=cfgTipo;by('specs').value=VitrineFicha.comConfig([],c).join('\n');fichaCodex=c}
  ready=true;showEditor(true);render();
};
by('brief').oninput=()=>{ready=false;render()};
by('fields').oninput=()=>{clearTimeout(timer);by('pack').disabled=by('post').disabled=by('phone').disabled=true;timer=setTimeout(render,100)};
by('generate').onclick=generate;
by('pack').onclick=pack;
by('site').onclick=()=>showZoom(by('site'));
by('story').onclick=()=>showZoom(by('story'));
by('details').onclick=()=>showZoom(null,caption(record()));
by('copy').onclick=async()=>{try{await navigator.clipboard.writeText(caption(record()));note('Legenda copiada.')}catch{showZoom(null,caption(record()))}};
by('file').onchange=async e=>{await add(Array.from(e.target.files));e.target.value=''};
by('fileCfg').onchange=async e=>{await addCfg(Array.from(e.target.files));e.target.value=''};
by('cfgLer').onclick=()=>lerCfg();
// o mouse em cima do campo diz para onde vai o que você colar
let colaCfg=false;by('dropCfg').onpointerenter=()=>{colaCfg=true};by('dropCfg').onpointerleave=()=>{colaCfg=false};
for(const [id,poe] of [['drop',add],['dropCfg',addCfg]]){
  const z=by(id);z.ondragover=e=>{e.preventDefault();z.classList.add('sobre')};z.ondragleave=()=>z.classList.remove('sobre');
  z.ondrop=e=>{e.preventDefault();z.classList.remove('sobre');poe(Array.from(e.dataTransfer.files))};
}
by('dropCfg').hidden=demo;
document.addEventListener('paste',e=>{if(e.clipboardData.files.length&&!by('inputs').hidden){e.preventDefault();(colaCfg?addCfg:add)(Array.from(e.clipboardData.files))}});
by('reset').onclick=()=>{
  if((photos.length||cfgFotos.length||by('brief').value)&&!confirm('Descartar este rascunho e iniciar outro anúncio?'))return;
  adjustments.clear();photos.length=current=0;cfgFotos.length=0;cfgItens=[];cfgTipo='';cfgLendo=0;pintaCfg();fill({tipo:'notebook'});by('brief').value='';by('style').value='gold';note('');showEditor(false);render()
};
by('close').hidden=parent===window;
by('close').onclick=()=>parent.postMessage('fechar-vitrine',location.origin);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))by('close').click()});
if(demo){
  by('generate').hidden=true;by('model').disabled=true;
  by('notice').textContent='Prévia local com edição manual. A geração pelo Codex funciona dentro da NOVA.';
  if(window.exemploGSM){
    const {foto,...d}=window.exemploGSM;
    lock(true);
    fetch(foto).then(r=>r.blob()).then(load).then(p=>{
      p.points=d.contornos[0];photos.push(p);fill(d);
      by('brief').value=caption(d);showEditor(true);
    }).catch(()=>note('Não foi possível carregar a foto de exemplo.')).finally(()=>{lock(false);render()});
  }
}
/* ---------- postar no site: a NOVA abre o painel no Chrome e preenche; você decide ---------- */
const ferramenta=async(name,args={})=>{
  const res=await fetch('/api/tool',{method:'POST',headers:{'Content-Type':'application/json','x-nova-token':window.NOVA_TOKEN},body:JSON.stringify({name,args})});
  const {result,error}=await res.json();if(!res.ok)throw Error(error||'A NOVA não respondeu.');return result;
};
const janela=by('postar'), partes=['conectar','ficha','andamento'];
const parte=id=>partes.forEach(p=>by(p).hidden=p!==id);
let olho;
by('condicao').append(new Option('Escolha',''),...VitrineFicha.CONDICOES.map(c=>new Option(c,c)));
VitrineFicha.CAMPOS.forEach((k,i)=>{
  const l=document.createElement('label'),campo=document.createElement('input');
  campo.id='ficha'+i;campo.maxLength=140;l.append(k,campo);by('fichaCampos').append(l);
});
function abrirFicha(){
  const d=record(),r=VitrineFicha.site({...d,especificacoes:fichaCodex},by('brief').value);
  by('resumo').textContent=[d.nome,price(d),photos.length+(photos.length>1?' fotos':' foto')].join(' · ')+'. Confira a ficha técnica. O que ficar vazio não aparece no site.';
  by('condicao').value=r.condicao;
  VitrineFicha.CAMPOS.forEach((k,i)=>by('ficha'+i).value=r.ficha[k]);
  by('sobras').textContent=r.sobras.length?'Não achei um campo para: '+r.sobras.join('; ')+'.':'';
  parte('ficha');
  // Sem Telegram conectado não há para onde mandar: a opção aparece, mas explica o que falta.
  const opcao=by('statusAuto');opcao.disabled=true;opcao.checked=false;
  ferramenta('telegram_status').then(t=>{
    opcao.disabled=!t.conectado;opcao.checked=t.conectado&&lembrar()!=='nao';
    by('statusAutoTexto').textContent=t.conectado?'Quando publicar, mandar o Status para o meu Telegram':'Para mandar o Status ao celular, ligue o Telegram em Configurar';
  }).catch(()=>{});
}
const dataURL=b=>new Promise((ok,falha)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>falha(Error('Falha ao ler a imagem.'));r.readAsDataURL(b)});
const arteStatus=async()=>dataURL(await blob(by('story'),.95));
const lembrar=v=>{try{if(v)localStorage.setItem('vitrine.statusCelular',v);return localStorage.getItem('vitrine.statusCelular')}catch{return null}};
by('statusAuto').onchange=e=>lembrar(e.target.checked?'sim':'nao');
by('phone').hidden=demo;
by('phone').onclick=async()=>{
  if(busy||by('phone').disabled)return;
  const nome=record().nome;lock(true);
  // o aviso aparece ao lado do botão, que é para onde você está olhando
  const dizer=s=>{note(s);by('hint').textContent=s};dizer('Mandando o Status para o seu Telegram…');
  let fim;try{await ferramenta('vitrine_status_celular',{nome,imagem:await arteStatus()});fim='Status enviado. Está no seu Telegram.'}
  catch(e){fim=e.message}finally{lock(false);render();dizer(fim)}
};
by('post').hidden=demo;
by('post').onclick=async()=>{
  if(busy||by('post').disabled)return;
  try{
    const [cfg,e]=[await ferramenta('vitrine_site_config'),await ferramenta('vitrine_site_estado')];
    if(cfg.configurado&&e.estado!=='nenhum'&&!FIM.includes(e.estado)){parte('andamento');acompanhar();}
    else if(cfg.configurado)abrirFicha();
    else{by('conectarMsg').textContent='';parte('conectar');}
    janela.showModal();
  }catch(e){note(e.message)}
};
by('guardar').onclick=async()=>{
  try{await ferramenta('vitrine_site_config',{endereco:by('endereco').value});by('endereco').value='';abrirFicha();}
  catch(e){by('conectarMsg').textContent=e.message}
};
by('ficha').onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const d=record();by('enviar').disabled=true;by('enviar').textContent='Preparando as fotos…';
  try{
    const fotos=await Promise.all((await fotosProntas()).map(dataURL));
    const status=by('statusAuto').checked?await arteStatus():undefined;
    const especificacoes=Object.fromEntries(VitrineFicha.CAMPOS.map((k,i)=>[k,by('ficha'+i).value.trim()]));
    await ferramenta('vitrine_site_postar',{fotos,status,item:{nome:d.nome,tipo:d.tipo,estado:by('condicao').value,codigo:by('codigo').value,preco:d.preco,pagamento:d.pagamento,descricao:d.descricao,destaque:by('destacar').checked,especificacoes}});
    parte('andamento');acompanhar();
  }catch(err){by('sobras').textContent=err.message}
  finally{by('enviar').disabled=false;by('enviar').textContent='Abrir e preencher'}
};
const FIM=['publicado','rascunho','cancelado','erro'];
const FASES={abrindo:['Abrindo o Chrome',e=>e.ha>12?'Se o Chrome pediu o PIN, digite. Se pediu acesso a este dispositivo, clique em Permitir.':'Abrindo o seu painel'],
  preenchendo:['Preenchendo',e=>e.etapa||'Começando'],pausado:['Pausado',()=>'Você assumiu o controle no Chrome'],
  pronto:['Pronto para conferir',e=>'Publicar “'+e.nome+'” por '+price(e)+'?'],publicando:['Enviando',e=>e.nome],
  publicado:['Publicado',e=>e.conferido===true?'“'+e.nome+'” está na sua vitrine':e.conferido===false?e.mensagem:'Conferindo na vitrine pública'],
  rascunho:['Rascunho salvo',()=>'Só você vê. Publique pelo painel quando quiser'],cancelado:['Cancelado',e=>e.mensagem||'Nada foi enviado'],erro:['Não deu certo',e=>e.mensagem||'Nada foi enviado']};
function mostrarFase(e){
  const [nome,frase]=FASES[e.estado]||FASES.erro;
  by('faseNome').textContent=nome;
  by('faseTexto').textContent=e.sem_resposta?'O painel não responde. Veja se a aba do Chrome continua aberta':frase(e);
  $('#andamento .barra i').style.width=(['pronto','publicando','publicado','rascunho'].includes(e.estado)?100:e.total?e.feito/e.total*100:0)+'%';
  const cel=e.estado==='publicado'?({esperando:'O Status vai para o seu Telegram em seguida.',enviando:'Mandando o Status para o seu Telegram…',enviado:'O Status já está no seu Telegram.'}[e.celular]||e.celularMsg||''):'';
  by('faseCelular').hidden=!cel;by('faseCelular').textContent=cel;
  const botoes=e.estado==='pronto'?[['Publicar','publicar','primary'],['Salvar rascunho','rascunho'],['Cancelar','cancelar']]:
    FIM.includes(e.estado)?[]:e.estado==='publicando'?[]:e.estado==='pausado'?[['Continuar','continuar','primary'],['Cancelar','cancelar']]:[['Cancelar','cancelar']];
  const chave=botoes.map(b=>b[1]).join();
  if(by('faseBotoes').dataset.chave===chave)return;
  by('faseBotoes').dataset.chave=chave;
  by('faseBotoes').replaceChildren(...botoes.map(([t,acao,cls])=>{const b=document.createElement('button');b.textContent=t;b.className=cls||'';
    b.onclick=async()=>{b.disabled=true;try{await ferramenta('vitrine_site_decidir',{acao})}catch(err){by('faseTexto').textContent=err.message}};return b}));
}
async function acompanhar(){
  clearTimeout(olho);
  try{
    const e=await ferramenta('vitrine_site_estado');mostrarFase(e);
    if(FIM.includes(e.estado)&&!(e.estado==='publicado'&&(e.conferido===undefined||['esperando','enviando'].includes(e.celular))))return;
  }catch{}
  olho=setTimeout(acompanhar,700);
}
janela.addEventListener('close',()=>clearTimeout(olho));
showEditor(false);render();
})();

// A interface Windows executa as alterações. A Web API só lê a conta e
// confirma o resultado. Nunca repetir um clique de criação ou de inclusão.
const clean=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const same=(a,b)=>clean(a)===clean(b)&&!!clean(a);
const includes=(s,v)=>!!clean(v)&&(' '+clean(s)+' ').includes(' '+clean(v)+' ');
const button=e=>['Button','MenuItem','SplitButton','ListItem'].includes(e.tipo);
const edit=e=>['Edit','ComboBox'].includes(e.tipo);
const cx=e=>e.ret.x+e.ret.w/2,cy=e=>e.ret.y+e.ret.h/2;
const one=a=>a.length===1?a[0]:null;
const named=(items,re,filter=button)=>one(items.filter(e=>filter(e)&&re.test(clean(e.nome))));
const localSearch=/^(?:busc|pesquis|procur|encontr|search|find).*\b(?:musicas?|faixas?|episodios?|songs?|tracks?|episodes?)\b/;
function matchRow(items,track,field){
  if(!field)return null;
  const actions=items.filter(e=>button(e)&&cy(e)>cy(field)&&
    /^(?:adicionar|add)(?: (?:a|na|to|esta|this|the|playlist)\b.*)?$/.test(clean(e.nome))&&
    !/curtid|liked|biblioteca|library|fila|queue/.test(clean(e.nome)));
  const matches=actions.filter(add=>{
    const row=items.filter(e=>e!==add&&cx(e)<cx(add)&&cy(e)>cy(field)&&Math.abs(cy(e)-cy(add))<=22);
    const links=row.filter(e=>/\/track\/|spotify:track:/.test(e.valor||''));
    if(links.length)return links.some(e=>e.valor.includes(track.id));
    const artist=track.artist.split(', ')[0];
    return row.some(e=>same(e.nome,track.name))&&row.some(e=>same(e.nome,artist)||
      String(e.nome).split(/,\s*/).some(part=>same(part,artist)));
  });
  if(matches.length>1){
    return one(matches.filter(a=>items.some(e=>Math.abs(cy(e)-cy(a))<21&&same(e.nome,track.album))));
  }
  return one(matches);
}
function heading(items,name){
  return items.filter(e=>['Button','Text','Header'].includes(e.tipo)&&
    (same(e.nome,name)||e.nome===name)).sort((a,b)=>b.ret.h-a.ret.h||b.ret.x-a.ret.x)[0];
}
const more=(items,name)=>named(items,/^(?:mais opcoes|more options|outras opcoes)(?: para| for| de| da)? .*$/,e=>
  button(e)&&includes(e.nome,name)&&!/(?:toca|playing|artista|artist|faixa|track)/.test(clean(e.nome)))||
  named(items,/^(?:mais opcoes|more options|outras opcoes)(?: para esta playlist| for this playlist)?$/);
const pauseError=message=>Object.assign(Error(message),{pause:true});
async function assemble({name,songs,api,open,ui,ready,sleep,report,created,paused,revision}){
  let hwnd,mouse,epoch=revision(),resumePlaylist;
  const get=path=>api('GET',path);
  const check=async()=>{
    await ready();
    if(epoch!==revision())throw pauseError('Confira a janela antes de continuar.');
  };
  async function focus(){
    if(resumePlaylist && epoch!==revision()){
      await ready();await open(resumePlaylist);await sleep(600);
    }
    for(let i=0;i<25;i++){
      await ready();
      const windows=(await ui.windows()).filter(w=>/^spotify$/i.test(w.programa));
      const window=hwnd?windows.find(w=>w.hwnd===hwnd):windows.sort((a,b)=>(b.area||0)-(a.area||0))[0];
      if(window){
        hwnd=window.hwnd;
        await ready();
        await ui.focus(window);
        mouse=await ui.cursor();epoch=revision();
        return;
      }
      await sleep(420);
    }
    throw Error('Abra o aplicativo Spotify no Windows, entre na conta conectada à NOVA e tente novamente.');
  }
  async function screen(){
    await check();
    const page=await ui.read(hwnd);
    if(Math.abs(page.mouse.x-mouse.x)+Math.abs(page.mouse.y-mouse.y)>12)
      throw pauseError('Você moveu o mouse. Continue quando quiser.');
    return page.items;
  }
  // Voltar de uma pausa invalida a leitura anterior, inclusive o ponto de clique.
  async function locate(label,find,action='click',text='',attempts=12,restart=false){
    for(;;){
      try{
        if(revision()!==epoch){await focus();if(restart)return false}
        for(let k=0;k<attempts;k++){
          const items=await screen();
          const target=find(items);
          if(target){
            if(action==='read')return target;
            await check();
            const at=await ui.move(hwnd,target,mouse);
            mouse=at;
            await check();
            await ui.click(hwnd,target,at);
            if(action==='type'){
              await sleep(140);await check();
              await ui.type(hwnd,target,at,text);
            }
            await sleep(260);
            return true;
          }
          await sleep(330);
        }
        if(!label)return false;
        throw pauseError('Não encontrei '+label+'. Deixe a playlist aberta e o controle visível no Spotify.');
      }catch(e){
        if(!e.pause && !/janela|mouse|alvo|campo|Spotify fora|elemento|cursor/i.test(e.message))throw e;
        if(epoch===revision())await paused(e.message);
        await focus();
        if(restart)return false;
      }
    }
  }
  async function poll(read,ok,message,tries=8){
    for(let i=0;i<tries;i++){
      const value=await read();
      if(ok(value))return value;
      await sleep(600+i*100);
    }
    throw Error(message);
  }
  report('opening',0,'Abrindo o Spotify no Windows');
  await ready();await open();await focus();
  const me=await get('/me');
  if(!me?.id)throw Error('Não consegui identificar a conta conectada.');
  const recent=async()=> (await get('/me/playlists?limit=50')).items||[];
  const before=new Set((await recent()).map(p=>p?.id));
  report('creating',0,'Criando uma playlist pelo aplicativo');
  const create=/^(?:criar|criar nova|create|create new)(?: uma| a)?(?: nova| new)?(?: playlist)?(?: ou pasta| or folder)?$/;
  const createButton=items=>named(items,create)||named(items,/^(criar|create)$/)||
    named(items,/^(criar|create) (uma |a )?(nova |new )?playlist (ou|or) (uma |a )?(nova |new )?(pasta|folder)$/);
  const initial=await locate('o botão Criar',createButton,'read');
  await locate('o botão Criar',createButton);
  const menu=items=>named(items.filter(e=>!(e.nome===initial.nome&&Math.abs(cx(e)-cx(initial))<5&&Math.abs(cy(e)-cy(initial))<5)),/^(?:playlist|criar (?:uma )?(?:nova )?playlist|create (?:a )?(?:new )?playlist)(?: (?:crie|monte|adicione|criar|build|create|make|add) .*)?$/);
  await locate('',menu,'click','',4);
  const fresh=await poll(recent,rows=>rows.some(p=>p&&!before.has(p.id)&&p.owner?.id===me.id),
    'Não identifiquei a nova playlist na conta conectada. Confira o Spotify antes de tentar de novo.');
  const target=one(fresh.filter(p=>p&&!before.has(p.id)&&p.owner?.id===me.id));
  if(!target||!/^[a-zA-Z0-9]{22}$/.test(target.id)||!target.name||!/^((minha|my) (nova |new )?playlist|playlist|nova playlist|new playlist)( (?:n[oº]? )?\d+)?$/.test(clean(target.name)))
    throw Error('Não consegui distinguir a nova playlist. Confira a lista vazia no Spotify.');
  const base='/playlists/'+target.id,url='https://open.spotify.com/playlist/'+target.id;
  created(url,target.id);
  const details=async()=>{
    const p=await get(base+'?fields=id,name,public,owner(id)');
    if(p?.id!==target.id||p.owner?.id!==me.id)throw Error('O proprietário da playlist mudou.');
    return p;
  };
  const read=async(offset=0)=> {
    const r=await get(base+'/items?limit=50&offset='+offset);
    if(!Array.isArray(r.items))throw Error('Não consegui conferir as faixas no Spotify.');
    return {...r,ids:r.items.map(x=>{const t=x?.item||x?.track;return t?.linked_from?.id||t?.id})};
  };
  if((await read()).ids.length)throw Error('A playlist não está vazia. Nenhuma música será adicionada.');
  await ready();await open(url);await sleep(650);
  const emptyName=target.name;
  if((await details()).public!==false){
    report('privacy',0,'Tornando a playlist vazia privada');
    await locate('o menu da playlist',items=>heading(items,emptyName)&&more(items,emptyName));
    const privateAction=items=>named(items,/^(tornar (?:a )?(?:playlist )?(?:privada|particular)|deixar privada|make private|make playlist private)$/);
    await locate('a opção Tornar privada',privateAction);
    await locate('',items=>named(items,/^(?:tornar privada|tornar particular|make private)$/,e=>e.tipo==='Button'),'click','',3);
    await poll(details,p=>p.public===false,'Não consegui confirmar que a playlist está privada. Deixei a lista vazia.');
  }
  report('naming',0,'Escrevendo o nome da playlist');
  const titleField=items=>named(items,/^(?:nome|nome da playlist|titulo|name|playlist name|title|add a name|adicione um nome|adicionar um nome)$/,edit)||
    one(items.filter(e=>edit(e)&&(e.valor===emptyName||e.valor===name)));
  await locate('o título da nova playlist',items=>named(items,/^(?:editar detalhes|edit details|editar nome da playlist|edit playlist name)$/)||heading(items,emptyName));
  await locate('o campo de nome da playlist',titleField,'type',name);
  await locate('o botão Salvar',items=>titleField(items)?.valor===name&&named(items,/^(salvar|save)$/));
  await poll(details,p=>p.public===false&&p.name===name,'O Spotify não confirmou o nome e a privacidade da playlist.');
  resumePlaylist=url;
  const field=items=>named(items,localSearch,edit);
  const scroll=async()=>{
    if(!ui.end)return;
    await check();
    await ui.end(hwnd,mouse);
    await sleep(380);
  };
  for(let i=0;i<songs.length;i++){
    const song=songs[i];
    if(epoch!==revision())await focus();
    report('finding',i,'Pesquisando “'+song.name+'”');
    if(!await locate('',field,'read','',2)){
      const reveal=items=>named(items,/^(?:encontrar mais|buscar mais|find more|adicionar musicas|add songs|adicionar a esta playlist|add to this playlist)$/);
      if(!await locate('',reveal,'click','',2)){
        if(await locate('',items=>heading(items,name),'read','',1)){
          try{await scroll()}catch(e){await paused(e.message);await focus()}
          await locate('',reveal,'click','',2);
        }
      }
    }
    const query=(song.name+' '+song.artist.split(', ')[0]).replace(/\s+/g,' ').trim().slice(0,95);
    await locate('a busca de músicas dentro da playlist',field,'type',query);
    report('adding',i,'Localizando “'+song.name+'” de '+song.artist);
    const clicked=await locate('Adicionar ao lado de “'+song.name+'”',items=>{
      const f=field(items);
      if(!f||!same(f.valor,query))return null;
      return matchRow(items,song,f);
    },'click','',12,true);
    // Depois de uma pausa anterior ao clique, a página e a pesquisa são refeitas.
    if(!clicked){i--;continue}
    // Leitura de uma página por vez, sem clicar novamente por atraso da API.
    report('checking',i,'Conferindo “'+song.name+'” no Spotify');
    const offset=Math.floor(i/50)*50;
    await poll(()=>read(offset),r=>{
      if(r.ids.length>i-offset+1||r.ids.some((id,k)=>id!==songs[offset+k]?.id))
        throw Error('A seleção no Spotify mudou. Confira a playlist antes de continuar.');
      return r.ids[i-offset]===song.id;
    },'O Spotify não confirmou a inclusão. Confira a lista antes de repetir o pedido.');
    report('added',i+1,'Adicionada · '+song.name);
  }
  report('verifying',songs.length,'Conferindo nome, privacidade e ordem das faixas');
  const final=await details();
  const ids=[];
  for(let offset=0;offset<songs.length;offset+=50){
    const r=await read(offset);ids.push(...r.ids);
    if(r.next&&offset+50>=songs.length)throw Error('Há outras faixas na playlist. Confira no Spotify.');
  }
  if(final.public!==false||final.name!==name||ids.length!==songs.length||songs.some((s,i)=>ids[i]!==s.id))
    throw Error('A playlist mudou durante a montagem. Confira no Spotify.');
  return url;
}
module.exports={assemble,matchRow};

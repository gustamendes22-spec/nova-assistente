// MODO COM O MOUSE: a playlist já nasce privada pela conta conectada; aqui a NOVA abre ela no Spotify do Windows e, música por
// música, digita na busca da própria playlist, acha a linha certa e clica em Adicionar. A Web API confere cada inclusão.
// Se o Spotify não mostrar um controle, só aquela música vai pela conexão (depois de conferir que ela não entrou): a playlist não para no meio.
const clean=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const same=(a,b)=>clean(a)===clean(b)&&!!clean(a);
const includes=(s,v)=>!!clean(v)&&(' '+clean(s)+' ').includes(' '+clean(v)+' ');
const button=e=>['Button','MenuItem','SplitButton','ListItem'].includes(e.tipo);
const edit=e=>['Edit','ComboBox'].includes(e.tipo);
const cx=e=>e.ret.x+e.ret.w/2,cy=e=>e.ret.y+e.ret.h/2;
const one=a=>a.length===1?a[0]:null;
const named=(items,re,filter=button)=>one(items.filter(e=>filter(e)&&re.test(clean(e.nome))));
const localSearch=/^(?:busc|pesquis|procur|encontr|search|find).*\b(?:musicas?|faixas?|episodios?|songs?|tracks?|episodes?)\b/;
// "Hotel California - 2013 Remaster" e "Hotel California" são a mesma gravação para ele; "Ao Vivo" e "Acústico" não são.
const raiz=s=>clean(String(s||'').replace(/\s*[-–(\[]\s*(?:\d{4}\s*)?(?:remaster\w*|remix(?:ed)? \d{4}|mono|stereo|single version|album version|radio edit|deluxe|feat\.?|part\.?|with )[^)\]]*[)\]]?.*$/i,''));
// O Spotify não informa o título como texto: ele só vem no botão da linha, "Tocar <música> de <artista>".
// 2 = título igual, 1 = mesma gravação com outro rótulo, 0 = não é. O título pode ter " de " no meio: testa todas as divisões.
function botaoTocar(nome,track){
  const m=String(nome||'').match(/^\s*(?:tocar|reproduzir|ouvir|pausar|play|pause)\s+(.+)$/i);if(!m)return 0;
  const artist=track.artist.split(', ')[0];let nota=0;
  for(const s of m[1].matchAll(/\s(?:de|by)\s/gi)){
    const titulo=m[1].slice(0,s.index),de=m[1].slice(s.index+s[0].length);
    if(!includes(de,artist))continue;
    if(same(titulo,track.name))return 2;
    if(raiz(titulo)&&raiz(titulo)===raiz(track.name))nota=1;
  }
  return nota;
}
function matchRow(items,track,field){
  if(!field)return null;
  const actions=items.filter(e=>button(e)&&cy(e)>cy(field)&&
    (/^(?:adicionar|add)(?: (?:a|na|to|esta|this|the|playlist)\b.*)?$/.test(clean(e.nome))||/^(?:adicionar|add) /.test(clean(e.nome))&&includes(e.nome,track.name))&&
    !/curtid|liked|biblioteca|library|fila|queue/.test(clean(e.nome)));
  const artist=track.artist.split(', ')[0];
  const nota=add=>{
    const row=items.filter(e=>e!==add&&cx(e)<cx(add)&&cy(e)>cy(field)&&Math.abs(cy(e)-cy(add))<=22);
    if(row.some(e=>/\/track\/|spotify:track:/.test(e.valor||'')&&e.valor.includes(track.id)))return 4;
    // a linha diz qual é a música: vale só o que ela diz (o álbum pode ter o nome de outra faixa)
    const tocar=row.filter(e=>/^(?:tocar|reproduzir|ouvir|pausar|play|pause) .+ (?:de|by) /.test(clean(e.nome)));
    let n=tocar.length?Math.max(...tocar.map(e=>botaoTocar(e.nome,track))):
      row.some(e=>same(e.nome,track.name))&&row.some(e=>same(e.nome,artist)||String(e.nome).split(/,\s*/).some(part=>same(part,artist)))?2:0;
    if(n&&row.some(e=>same(e.nome,track.album)))n+=.5;   // a mesma música em discos diferentes: de preferência o disco pedido
    return n;
  };
  return actions.map(e=>({e,n:nota(e)})).filter(x=>x.n).sort((a,b)=>b.n-a.n)[0]?.e||null;
}
function heading(items,name){
  return items.filter(e=>['Button','Text','Header'].includes(e.tipo)&&
    (same(e.nome,name)||e.nome===name)).sort((a,b)=>b.ret.h-a.ret.h||b.ret.x-a.ret.x)[0];
}
const pauseError=message=>Object.assign(Error(message),{pause:true});
const todas=items=>named(items,/^(?:ver todas as musicas|mostrar todas as musicas|see all songs|show all songs)$/);
const reveal=items=>named(items,/^(?:encontrar mais|buscar mais|find more|adicionar musicas|add songs|adicionar a esta playlist|add to this playlist)$/);
const field=items=>named(items,localSearch,edit)||items.filter(e=>edit(e)&&localSearch.test(clean(e.nome))).sort((a,b)=>cy(b)-cy(a))[0];
async function assemble({id,name,songs,api,open,ui,ready,sleep,report,paused:pausar,revision,falhou=()=>{}}){
  const rastro=[];   // o que aconteceu, para o registro de uma falha
  const anota=s=>{rastro.push(String(s).slice(0,160));if(rastro.length>40)rastro.shift()};
  const paused=m=>{anota('pausa: '+m);return pausar(String(m).split('|')[0])};
  let hwnd,mouse,epoch=revision(),reopen=false,semTela=0,i0=0,noMeio=false,passou=false;
  const url='https://open.spotify.com/playlist/'+id,base='/playlists/'+id;
  const check=async()=>{
    await ready();
    if(epoch!==revision())throw pauseError('Confira a janela antes de continuar.');
  };
  async function focus(){
    if(reopen && epoch!==revision()){
      await ready();await open(url);await sleep(900);i0=0;
    }
    for(let i=0;i<25;i++){
      await ready();
      const windows=(await ui.windows()).filter(w=>/^spotify$/i.test(w.programa));
      const window=hwnd&&windows.find(w=>w.hwnd===hwnd)||windows.sort((a,b)=>(b.area||0)-(a.area||0))[0];
      if(window){
        hwnd=window.hwnd;
        await ready();
        await ui.focus(window);
        mouse=await ui.cursor();epoch=revision();noMeio=false;
        return;
      }
      await sleep(420);
    }
    throw Error('Abra o aplicativo Spotify no Windows, entre na conta conectada à NOVA e tente novamente.');
  }
  let ultimaTela=[];
  async function screen(){
    await check();
    const page=await ui.read(hwnd);
    if(Math.abs(page.mouse.x-mouse.x)+Math.abs(page.mouse.y-mouse.y)>20)
      throw pauseError('Você moveu o mouse. Continue quando quiser.');
    return ultimaTela=page.items;
  }
  // Acha o controle e age. false = não apareceu. Voltar de uma pausa invalida a leitura anterior, inclusive o ponto de clique.
  const REFAZER=Symbol();
  async function locate(find,{action='click',text='',tries=8}={}){
    for(let falhas=0;;)try{
      if(revision()!==epoch){await focus();return REFAZER}
      for(let k=0;k<tries;k++){
        const target=find(await screen());
        if(target&&action!=='read')anota(action+' '+target.tipo+' "'+String(target.nome).slice(0,50)+'" em '+target.ret.x+','+target.ret.y);
        if(target){
          if(action==='read')return target;
          await check();
          mouse=await ui.move(hwnd,target,mouse);
          if(action==='move')return true;
          await check();
          await ui.click(hwnd,target,mouse);
          if(action==='type'){
            await sleep(140);await check();
            await ui.type(hwnd,target,mouse,text);
          }
          await sleep(260);
          return true;
        }
        if(k<tries-1)await sleep(330);
      }
      return false;
    }catch(e){
      if(!e.pause && !/janela|mouse|alvo|campo|Spotify fora|elemento|cursor/i.test(e.message))throw e;
      // A página se mexeu, o campo demorou a receber o foco…: lê de novo e tenta outra vez. Só a mão dele no mouse ou outra janela na frente pausam.
      if(!e.pause && /\b(?:alvo|campo|elemento)\b/i.test(e.message) && !/mouse|janela/i.test(e.message)){
        anota('de novo: '+e.message);
        if(++falhas<4){await sleep(350);continue}
        return false;
      }
      if(epoch===revision())await paused(e.message);
      await focus();
      return REFAZER;
    }
  }
  const read=async(offset=0)=>{
    const r=await api('GET',base+'/items?limit=50&offset='+offset);
    if(!Array.isArray(r.items))throw Error('Não consegui conferir as faixas no Spotify.');
    return {...r,list:r.items.map(x=>x?.item||x?.track||{})};
  };
  // A versão que entrou pode ter outro código (o Spotify troca por região): vale o mesmo título e artista.
  const igual=(t,s)=>t.id===s.id||t.linked_from?.id===s.id||raiz(t.name)===raiz(s.name)&&(t.artists||[]).some(a=>same(a.name,s.artist.split(', ')[0]));
  // true = a música i entrou; false = ainda não. Qualquer outra diferença para tudo.
  async function entrou(i,tries){
    const offset=Math.floor(i/50)*50;
    for(let k=0;k<tries;k++){
      const {list}=await read(offset),n=i-offset;
      if(list.length>n+1||list.slice(0,n).some((t,q)=>!igual(t,songs[offset+q]))||list[n]&&!igual(list[n],songs[i]))
        throw Error('A seleção no Spotify mudou. Confira a playlist antes de continuar.');
      if(list[n]){if(list[n].id)songs[i].id=list[n].id;return true}
      if(k<tries-1)await sleep(500+k*100);
    }
    return false;
  }
  async function rolar(quanto){
    try{
      await check();
      if(!noMeio&&ui.hover){mouse=await ui.hover(hwnd,mouse);noMeio=true;await check()}   // a rodinha rola o que está embaixo do mouse
      await ui.wheel(hwnd,mouse,quanto);
    }
    catch(e){
      if(!e.pause&&!/janela|mouse|alvo/i.test(e.message))throw e;
      if(epoch===revision())await paused(e.message);
      await focus();return REFAZER;
    }
    await sleep(320);
  }
  // A busca fica embaixo das músicas. Espera a página carregar e rola em passos curtos, para baixo e depois para cima, até ela aparecer.
  const retrato=items=>items.map(e=>e.nome+e.ret.y).join('|');
  // Deixa a busca na parte de cima da página: os resultados aparecem logo abaixo dela, e na beirada o clique pega na barra do player.
  async function centrar(r){
    passou=false;
    for(let k=0;k<8&&r!==REFAZER&&r&&ui.wheel;k++){
      const ys=ultimaTela.flatMap(e=>[e.ret.y,e.ret.y+e.ret.h]),topo=Math.min(...ys),alt=Math.max(...ys)-topo,onde=(cy(r)-topo)/alt;
      const lado=onde>.56?-1:onde<.17?1:0;if(!lado)break;
      const antes=cy(r);if(await rolar(lado*120)===REFAZER)return REFAZER;
      const novo=await locate(field,{action:'read',tries:2});
      if(!novo){if(await rolar(-lado*120)===REFAZER)return REFAZER;return locate(field,{action:'read',tries:4})}
      r=novo;if(novo!==REFAZER&&Math.abs(cy(novo)-antes)<4)break;   // a página não rola mais
    }
    return r;
  }
  async function acharBusca(){
    let r=await locate(field,{action:'read',tries:i0?3:9});i0=1;if(r)return centrar(r);
    r=await locate(reveal,{tries:1});if(r===REFAZER)return r;
    if(r){r=await locate(field,{action:'read',tries:6});if(r)return centrar(r)}
    if(!ui.wheel)return false;
    for(const lado of passou?[1,-1]:[-1,1]){   // se rolou para ver os resultados, a busca ficou para cima
      let antes=retrato(ultimaTela);
      for(let k=0;k<60;k++){
        if(await rolar(lado*240)===REFAZER)return REFAZER;
        r=await locate(field,{action:'read',tries:1});if(r)return centrar(r);
        const agora=retrato(ultimaTela);if(agora===antes)break;antes=agora;   // chegou ao fim da página
      }
      anota('rolei até o '+(lado<0?'fim':'começo')+' da página e a busca não apareceu');
    }
    return false;
  }
  async function peloMouse(i){
    const song=songs[i],artist=song.artist.split(', ')[0];
    for(const query of [song.name+' '+artist,song.name]){
      report('finding',i,'Pesquisando “'+song.name+'”');
      const f=await acharBusca();if(f===REFAZER)return f;
      if(!f)return 'a busca de músicas da playlist';
      const texto=query.replace(/\s+/g,' ').trim().slice(0,95);
      let r=await locate(field,{action:'type',text:texto});if(r===REFAZER)return r;
      if(!r)return 'a busca de músicas da playlist';
      report('adding',i,'Localizando “'+song.name+'” de '+song.artist);
      r=await locate(items=>{const c=field(items);return c&&same(c.valor,texto)?matchRow(items,song,c):null},{tries:7});
      if(r)return r;
      if(ui.wheel){   // o resultado pode estar logo abaixo do que aparece, ou atrás de "Ver todas as músicas"
        const linha=items=>{
          // a faixa com o nome da playlist fica presa no alto e cobre as linhas que passam por baixo dela
          const faixa=items.find(e=>button(e)&&/^(?:tocar|pausar|play|pause) /.test(clean(e.nome))&&same(String(e.nome).replace(/^\s*\S+\s+/,''),name));
          const livre=faixa?items.filter(e=>cy(e)>faixa.ret.y+faixa.ret.h):items;
          return matchRow(livre,song,field(items)||{ret:{x:0,y:-1e5,w:0,h:0}});
        };
        passou=true;
        for(let k=0;k<3;k++){
          if(await rolar(-240)===REFAZER)return REFAZER;
          r=await locate(linha,{tries:2});if(r)return r;
        }
        r=await locate(todas,{tries:1});if(r===REFAZER)return r;
        if(r){r=await locate(linha,{tries:6});if(r)return r}
      }
    }
    return 'o botão Adicionar ao lado de “'+song.name+'”';
  }
  report('opening',0,'Abrindo a playlist no Spotify');
  await ready();await open();await focus();
  await open(url);await sleep(900);await focus();reopen=true;
  if((await read()).list.length)throw Error('A playlist não está vazia. Nenhuma música será adicionada.');
  let pelaConexao=0;
  for(let i=0;i<songs.length;i++){
    if(epoch!==revision())await focus();
    let r=semTela>=2?'':await peloMouse(i);
    if(r===REFAZER){i--;continue}      // a página e a pesquisa são refeitas, nada foi clicado
    if(r===true){
      semTela=0;report('checking',i,'Conferindo “'+songs[i].name+'” no Spotify');
      if(await entrou(i,8)){report('added',i+1,'Adicionada · '+songs[i].name);continue}
      r='a confirmação da música';
    }else if(r){semTela+=/busca/.test(r)?1:.4;falhou(r,{musica:songs[i].name+' - '+songs[i].artist,rastro:rastro.slice(),tela:ultimaTela.slice(0,500).map(e=>[e.tipo,String(e.nome).slice(0,90),String(e.valor||'').slice(0,60),e.ret.x,e.ret.y,e.ret.w,e.ret.h].join(' | '))})}
    // Não apareceu na tela: confere que não entrou e manda só esta pela conexão.
    await ready();
    if(!await entrou(i,1)){
      report('adding',i,'Adicionando “'+songs[i].name+'” pela conexão');
      await api('POST',base+'/items',{uris:['spotify:track:'+songs[i].id]});
      if(!await entrou(i,6))throw Error('O Spotify não confirmou a inclusão. Confira a lista antes de repetir o pedido.');
      pelaConexao++;
    }
    report('added',i+1,'Adicionada · '+songs[i].name);
  }
  report('verifying',songs.length,'Conferindo as músicas e a ordem');
  const list=[];
  for(let offset=0;offset<songs.length;offset+=50){
    const r=await read(offset);list.push(...r.list);
    if(r.next&&offset+50>=songs.length)throw Error('Há outras faixas na playlist. Confira no Spotify.');
  }
  if(list.length!==songs.length||songs.some((s,i)=>!igual(list[i],s)))
    throw Error('A playlist mudou durante a montagem. Confira no Spotify.');
  return {url,pelaConexao};
}
module.exports={assemble,matchRow};

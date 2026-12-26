// Vários pedidos numa frase só: "organiza minha semana, monta a planilha de gastos e faz uma playlist de rock".
// Só o código decide onde cortar (sem IA). Na dúvida NÃO corta: um pedaço que não é um pedido sozinho continua no anterior.
const intent=require('../public/operador-intencao');
const semAcento=s=>s.replace(/[\u00c0-\u00ff]/g,c=>c.normalize('NFD')[0]).toLowerCase();   // mesmo tamanho do texto original
const VERBO='mont\\w*|cri(?:a|e|ar)|faz(?:er)?|faca|prepar\\w*|ger[ae]r?|organiz\\w*|arrum[ae]r?|planej[ae]r?|ajeit[ae]r?|encaix[ae]r?|distribu\\w*|pesquis\\w*|busc\\w*|busqu\\w*|procur\\w*|compar[ae]r?|cot[ae]r?|quero|preciso|abr[aei]r?|operador|repet[ei]\\w*|repit\\w*';
const COISA='(?:uma?|outra|a|as|o|meu|minha|minhas|meus)(?: nova)? (?:playlist|planilha|agenda|semana|dia|compromissos|prazos)';
const CORTE=new RegExp('\\s*(?:[,.]\\s*(?:e\\s+)?|\\s+e\\s+)(?:(?:depois(?: disso)?|ai|tambem|por fim|por ultimo|no fim)[, ]+)*(?=(?:'+VERBO+'|'+COISA+'|outra (?:de|do|da|com|pra|para|so))\\b)|\\s+(?:e )?(?:depois(?: disso)?|por fim|por ultimo)[, ]+(?=(?:'+VERBO+'|'+COISA+')\\b)','g');
const PEDIDOS=['spotify','planilha','agenda','pc','repetir'];
// as tarefas que ele ensinou também começam um pedido novo ("…e cadastra cliente")
const corte=()=>{
  const v=intent.nomes().map(n=>semAcento(n).match(/[a-z]{4,}/)?.[0].replace(/(?:ar|er|ir|a|e|o)$/,'')).filter(Boolean);
  return v.length?new RegExp(CORTE.source.replaceAll(VERBO,VERBO+'|(?:'+v.join('|')+')\\w*'),'g'):CORTE;
};
const NOME={spotify:'a playlist',planilha:'a planilha',agenda:'a agenda',pc:'a tarefa no computador',aprender:'a gravação da tarefa',repetir:'a tarefa que você ensinou'};
function tipo(text){
  const s=semAcento(text).trim();
  let k=intent(text);
  if(!PEDIDOS.includes(k))k=new RegExp('^'+COISA+'\\b').test(s)?intent((/(?:playlist|planilha)/.test(s)?'cria ':'organiza ')+text):'';
  // "organiza por horário" é detalhe da planilha, não outro pedido
  if(k==='agenda'&&/^(?:organiz|arrum|ajeit)\w* (?:tudo )?(?:por|em|pel[ao])\b/.test(s))k='';
  return PEDIDOS.includes(k)?k:'';
}
function dividir(text){
  text=String(text||'').trim();
  const um=()=>[{text,kind:intent(text)}];
  if(/[;\t]/.test(text)||['repetir','aprender'].includes(intent(text)))return um();
  if(/\n/.test(text)){
    // uma coisa por linha só quando TODA linha é um pedido (senão são os dados da planilha ou as músicas)
    const l=text.split(/\n+/).map(x=>x.trim()).filter(Boolean);
    return l.length>1&&l.every(x=>tipo(x))?l.flatMap(x=>dividir(x)):um();
  }
  const s=semAcento(text),cortes=[...s.matchAll(corte())].map(m=>({ini:m.index,fim:m.index+m[0].length}));
  if(!cortes.length)return um();
  const p=[],comando=/^(?:nova[, ]+)?(?:modo )?operador\b/.test(s);let de=0;
  for(const c of [...cortes,{ini:text.length,fim:text.length}]){
    const t=text.slice(de,c.ini),outra=/^outra (?:de|do|da|com|pra|para|so)\b/.test(semAcento(t));
    // "Operador, … e abre o Bloco de Notas": abrir um programa é tarefa no PC
    const abre=comando&&/^abr[aei]r? (?!(?:o )?(?:spotify|excel)\b)/.test(semAcento(t));
    p.push({de,ate:c.ini,kind:outra?'outra':abre?'pc':tipo(t)});de=c.fim;
  }
  const r=[];let solto=null;
  for(const [i,x] of p.entries()){
    const t=semAcento(text.slice(x.de,x.ate)),prox=p[i+1],u=r.at(-1);
    if(x.kind==='outra'){
      if(u&&['spotify','planilha'].includes(u.kind)){r.push({kind:u.kind,text:'cria '+text.slice(x.de,x.ate).replace(/^outra/i,u.kind==='spotify'?'uma playlist':'uma planilha')});continue}
      x.kind='';
    }
    // "pesquisa 10 notebooks e monta uma planilha", "abre o Spotify e faz uma playlist": a primeira parte é da segunda
    const adiante=x.kind!=='pc'&&prox&&(prox.kind==='planilha'&&/^(?:pesquis|busc|busqu|procur|compar|cot)/.test(t)||/^(?:operador[, ]+)?abr\w* (?:o )?(?:spotify|excel)$/.test(t)&&['spotify','planilha'].includes(prox.kind));
    if(adiante||(!x.kind&&!u)){solto??=x.de;continue}
    if(!x.kind){if(u.ate!=null)u.ate=x.ate;else u.text+=text.slice(x.de-1,x.ate);continue}
    r.push({kind:x.kind,de:solto??x.de,ate:x.ate});solto=null;
  }
  if(solto!=null)return um();
  const l=r.map(x=>({kind:x.kind,text:(x.text??text.slice(x.de,x.ate)).replace(/[\s,.]+$/,'').trim()}));
  for(const x of l)if(!intent(x.text))x.text=({agenda:'organiza ',pc:'Operador, '}[x.kind]||'cria ')+x.text;
  return l.length>1?l:um();
}
const juntar=l=>l.length<2?l[0]||'':l.slice(0,-1).join(', ')+' e '+l.at(-1);
module.exports={dividir,NOME,juntar};

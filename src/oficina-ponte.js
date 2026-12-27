/* NOVA — a ponte que vai DENTRO da moldura isolada do protótipo (sem acesso à NOVA e sem internet). Ela só:
   - conta à tela o que o protótipo oferece (window.novaProto: telas, partes, layout), a tela aberta e a altura da página;
   - obedece a tela: abrir uma tela, mostrar vazio/erro, trocar uma parte;
   - executa os passos de "Simular um dia", achando botões e campos pelo NOME visível, e diz em que passo parou.
   O que volta daqui é dado: a tela escapa tudo antes de mostrar. Fica num arquivo próprio para poder ser testada. */
module.exports = `<script>(function(){
var parar=0;function manda(m){m.nova=1;parent.postMessage(m,'*')}
function T(s){return String(s==null?'':s).slice(0,160)}
function N(s){return String(s||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/\\s+/g,' ').trim().toLowerCase()}
function P(){var p=window.novaProto;return p&&typeof p==='object'?p:null}
function info(){var p=P(),o=null;try{if(p)o={telas:(p.telas||[]).slice(0,20).map(function(t){return{id:T(t.id),nome:T(t.nome)}}),layout:p.layout?{nome:T(p.layout.nome),sobre:T(p.layout.sobre),melhor:T(p.layout.melhor),cuidado:T(p.layout.cuidado)}:null,estado:typeof p.estado==='function',partes:typeof p.parte==='function'?(p.partes||[]).slice(0,6).map(function(x){return{id:T(x.id),nome:T(x.nome),opcoes:(x.opcoes||[]).slice(0,4).map(function(y){return{id:T(y.id),nome:T(y.nome)}})}}):[]}}catch(e){}manda({tipo:'proto',p:o})}
var ult='';function tela(){var p=P(),t='';try{t=p&&p.atual?T(p.atual()):''}catch(e){}if(t!==ult){ult=t;manda({tipo:'tela',id:t})}}
function cmd(f,a){var p=P();if(p&&typeof p[f]==='function'&&/^(ir|estado|parte|zerar)$/.test(f))try{p[f].apply(p,a||[])}catch(e){manda({tipo:'falhou',f:f})}setTimeout(tela,30)}
function ve(e){if(!e.isConnected)return false;var r=e.getBoundingClientRect();if(!r.width||!r.height)return false;var s=getComputedStyle(e);return s.visibility!=='hidden'&&s.display!=='none'}
function nome(e){var l=e.labels&&e.labels[0];return[e.getAttribute('aria-label'),l&&l.innerText,e.placeholder,e.title,e.alt,/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)?(/^(submit|button)$/.test(e.type)?e.value:''):e.innerText,e.name,e.id].map(N).filter(Boolean)}
function acha(sel,q,perto){q=N(q);var L=[].slice.call(document.querySelectorAll(sel)).filter(ve);
if(perto){var z=N(perto),C=[].slice.call(document.querySelectorAll('tr,li,article,section,div')).filter(function(e){return ve(e)&&N(e.innerText).indexOf(z)>=0&&L.some(function(b){return e.contains(b)&&nome(b).some(function(n){return n.indexOf(q)>=0})})});C.sort(function(a,b){return a.innerText.length-b.innerText.length});if(C[0])L=L.filter(function(b){return C[0].contains(b)})}
var g=function(f){return L.filter(function(e){return nome(e).some(f)}).sort(function(a,b){return(a.innerText||'').length-(b.innerText||'').length})[0]};
return g(function(n){return n===q})||g(function(n){return n.indexOf(q)===0})||g(function(n){return n.indexOf(q)>=0})||null}
var CL='button,a,[role=button],[role=tab],[role=menuitem],[role=checkbox],summary,label,input[type=submit],input[type=button],input[type=checkbox],input[type=radio],[onclick]',CA='input:not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]';
function luz(e){e.scrollIntoView({block:'center',inline:'nearest'});var r=e.getBoundingClientRect(),d=document.createElement('div');d.setAttribute('aria-hidden','true');d.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #e02020;border-radius:8px;box-shadow:0 0 0 2px #fff;left:'+(r.left-6)+'px;top:'+(r.top-6)+'px;width:'+(r.width+12)+'px;height:'+(r.height+12)+'px;box-sizing:border-box';document.documentElement.appendChild(d);setTimeout(function(){d.remove()},620)}
function por(e,v){e.focus();if(e.isContentEditable)e.textContent=v;else{var pr=e.tagName==='TEXTAREA'?HTMLTextAreaElement:e.tagName==='SELECT'?HTMLSelectElement:HTMLInputElement;Object.getOwnPropertyDescriptor(pr.prototype,'value').set.call(e,v)}e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}
function data(e,v){var m;if(e.type==='date'&&(m=v.match(/^(\\d\\d?)\\/(\\d\\d?)\\/(\\d{4})$/)))return m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2);if(e.type==='number')return v.replace(/[^\\d,.-]/g,'').replace(/\\.(?=\\d{3})/g,'').replace(',','.');return v}
function passo(x){var e;
if(x.f==='ir'){cmd('ir',[x.v]);return''}if(x.f==='estado'){cmd('estado',[x.v]);return''}
if(x.f==='ver')return N(document.body.innerText).indexOf(N(x.v))>=0?'':'não apareceu “'+x.v+'”';
if(x.f==='nao_ver')return N(document.body.innerText).indexOf(N(x.v))<0?'':'apareceu “'+x.v+'”';
if(x.f==='clicar'){e=acha(CL,x.v,x.perto);if(!e)return'não achei o botão “'+x.v+'”';luz(e);setTimeout(function(){try{e.click()}catch(_){}},330);return''}
if(x.f==='escrever'){e=acha(CA,x.em||x.v);if(!e)return'não achei o campo “'+x.em+'”';luz(e);por(e,data(e,x.v));return''}
if(x.f==='escolher'){e=acha('select',x.em);if(!e)return'não achei a lista “'+x.em+'”';var q=N(x.v),o=[].slice.call(e.options).filter(function(o){return N(o.text)===q||N(o.text).indexOf(q)>=0||N(o.value)===q})[0];if(!o)return'não achei a opção “'+x.v+'”';luz(e);por(e,o.value);return''}return''}
function simular(d){var eu=++parar,i=0,L=d.passos||[];cmd('zerar');cmd('estado',['cheio']);var pr=P(),t0=pr&&pr.telas&&pr.telas[0];if(t0)cmd('ir',[t0.id]);var ms=d.rapido?40:820,ate=0;
setTimeout(function vai(){if(eu!==parar)return;if(i>=L.length)return setTimeout(function(){if(eu===parar)manda({tipo:'simfim',id:d.id,ok:true})},d.rapido?60:500);manda({tipo:'simpasso',id:d.id,i:i});var m='';try{m=passo(L[i])}catch(e){m='o protótipo deu erro neste passo'}if(m){if(!ate)ate=Date.now()+2200;if(Date.now()<ate)return setTimeout(vai,140);return manda({tipo:'simfim',id:d.id,ok:false,i:i,motivo:T(m)})}ate=0;i++;setTimeout(vai,L[i-1].f==='clicar'?Math.max(ms,430):ms)},d.rapido?60:350)}
addEventListener('message',function(v){var d=v.data||{};if(d.nova!==1||v.source!==parent)return;if(d.tipo==='cmd')cmd(d.f,d.a);if(d.tipo==='sim')simular(d);if(d.tipo==='simpara'){parar++;cmd('zerar');cmd('estado',['cheio'])}if(d.tipo==='info')info()});
window.alert=function(m){manda({tipo:'alerta',t:T(m)})};window.confirm=function(){return true};window.prompt=function(m,d){return d||''};
addEventListener('click',function(){setTimeout(tela,60)},true);addEventListener('load',function(){setTimeout(function(){info();tela()},60)});
})();</script>`;

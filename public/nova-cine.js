/* NOVA — ABERTURA CINEMATOGRÁFICA "a nova" (v3.15): um plano só, sem cortes.
   Poeira em espiral cai numa estrela → colapso e silêncio → explosão → os destroços escrevem o nome → as letras viram o
   núcleo de verdade → a interface real entra em volta. Os pontos do final são os mesmos do nova-nucleo.js
   (window.__nucleoDados) e usam o relógio dele, por isso a cena emenda no núcleo sem corte. Com outro desenho escolhido
   (Véu, Eclipse), a cena é a mesma e só o fim muda: os pontos param na fórmula dele (window.__nucleoDesenho).
   Duas versões: 'completa' (primeira vez do dia) e 'curta' (as outras). Quem decide quando tocar é o nova-boot.js;
   se a placa de vídeo não aguentar WebGL, ele usa a sequência antiga (terminal + nova-entrada.js).
   Tudo é desenhado e sintetizado aqui: sem imagens, sem áudio em arquivo, sem rede. */
(function () {
const D=document;
const css=D.createElement('style');
css.textContent=`#novaBoot.cine{background:#000;font-family:Inter,system-ui,sans-serif;transition:none;cursor:default}
#novaBoot.cine::before,#novaBoot.cine::after{display:none}
#novaBoot.cine canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#novaBoot.cine .fala{position:absolute;left:0;right:0;text-align:center;opacity:0;font:400 clamp(17px,1.5vw,24px)/1.3 Inter,system-ui,sans-serif;color:rgb(var(--c232-246-255))}
#novaBoot.cine .pular{position:absolute;right:28px;bottom:20px;font:500 13px/1 Inter,system-ui,sans-serif;color:rgb(var(--c159-220-240));opacity:.55}`;
D.head.appendChild(css);

const lim=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), faixa=(t,a,b)=>lim((t-a)/(b-a)), suave=x=>x*x*(3-2*x), entra=x=>x*x*x;
/* ---------- roteiro (segundos) ---------- */
const VERSOES={
  completa:{ini:0,  nova:3.95,p0:4.85,p1:6.6, n0:7.9, n1:9.7, ui:8.8, fim:10.7},
  curta:   {ini:2.7,nova:3.95,p0:99,  p1:100, n0:4.75,n1:6.5, ui:5.6, fim:7.5},
};

/* ---------- desenho na placa de vídeo ---------- */
const QUAD='attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const RUIDO=`float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}`;
const fonteP=[`attribute vec4 a,b,c;
uniform vec2 res,ctr,wo;uniform vec4 rot;
uniform float t,tc,fase,gat,col,ex,S,idade,W,F,esc,ws,tam,amp,varre,quente;
varying vec3 cor;
vec2 proj(vec3 q,float e,out float k){k=1./max(.12,1.9-q.z*.6);return ctr+q.xy*k*e;}
void main(){
  float r=fract(a.w),po=step(2.,a.w),k0,k1;
  // 1. disco de poeira caindo na estrela
  float R=c.x*mix(1.,.07,gat)*(1.-col),th=c.y+fase*c.w/(c.x+.35)+gat*gat*5./(c.x+.3);
  vec3 d=vec3(cos(th)*R,c.z*R*1.6,sin(th)*R);
  float ti=mix(.42,.95,gat);d=vec3(d.x,d.y*cos(ti)+d.z*sin(ti),d.z*cos(ti)-d.y*sin(ti));
  float g=-.32;d.xy=mat2(cos(g),sin(g),-sin(g),cos(g))*d.xy;
  // 2. a explosão: a mesma forma do núcleo, arremessada
  vec3 e=a.xyz*S*(.35+1.1*b.z*b.z+po*.8);
  e+=vec3(sin(e.y*3.+r*6.+t*.6),sin(e.z*2.7+t*.5),sin(e.x*2.9-t*.4))*.05*S*.5;
  float an=idade*.12;e=vec3(e.x*cos(an)-e.z*sin(an),e.y,e.x*sin(an)+e.z*cos(an));
  vec2 s0=proj(mix(d,e,ex),esc,k0);
  float some=ex*step(1.72,mix(d,e,ex).z*.6);
  // 3. o nome
  vec2 sw=wo+(b.xy+vec2(sin(t*1.3+r*40.),cos(t*1.1+r*31.))*.0006)*ws;
  float dl=abs(b.x-(@OX@))*.55+r*.22,wi=clamp(W*1.75-dl,0.,1.);wi=wi*wi*(3.-2.*wi);wi*=1.-po;
  vec2 dv=sw-s0;vec2 s1=mix(s0,sw,wi)+vec2(-dv.y,dv.x)*sin(wi*3.1416)*.28*(1.-wi*.5);
  // 4. o núcleo da NOVA (mesmas contas do nova-nucleo.js)
  vec3 q=a.xyz;q+=vec3(sin(q.y*2.3+tc*.35+r*6.),sin(q.z*2.1+tc*.30+r*3.),sin(q.x*2.2-tc*.40))*(.005+amp*.018);
  q*=1.+amp*.03*sin(length(q)*12.-t*8.);
  q=vec3(q.x*rot.x-q.z*rot.y,q.y,q.x*rot.y+q.z*rot.x);q=vec3(q.x,q.y*rot.z-q.z*rot.w,q.y*rot.w+q.z*rot.z);
  vec2 s2=proj(q,esc,k1);
  float fi=clamp(F*1.6-b.z*.35-length(a.xyz)*.25,0.,1.);fi=fi*fi*(3.-2.*fi);
  vec2 df=s2-s1;vec2 sp=mix(s1,s2,fi)+vec2(-df.y,df.x)*sin(fi*3.1416)*.34;
  gl_Position=vec4(sp/res*2.-1.,0.,1.);if(some*(1.-wi)*(1.-fi)>.5)gl_Position=vec4(9.,9.,0.,1.);
  // luz
  float viva=.45+1.1*pow(fract(r*7.3),2.);
  float bD=viva*(.30+.42/(1.+R*R*6.))*mix(1.,.30,gat*gat)*(1.-col*.5);
  float bE=viva*(.62+.9*exp(-idade*1.7))*(.75+po*.4);
  float faixaL=exp(-pow((b.x-varre)*9.,2.));
  float bW=.34*viva+.17+faixaL*.5;
  float bC=(.42+(q.z+1.)*.3)*(1.-po*.5)*viva*(1.-b.w);
  float br=mix(mix(mix(bD,bE,ex),bW,wi),bC,fi)*(1.+.9*sin(fi*3.1416));
  vec3 c1=vec3(.44,.57,.78),c2=vec3(.9,.95,1.),c3=vec3(.62,.9,1.);
  vec3 base=r<.64?mix(c1,c2,r/.64):(r<.9?c2:c3);
  float brasa=quente*smoothstep(.35,.9,fract(r*3.7+length(a.xyz)*.8))*ex*(1.-wi)*(1.-fi);
  base=mix(base,mix(vec3(1.,.42,.2),vec3(1.,.72,.45),fract(r*11.)),brasa);
  cor=base*br;
  float tc=po>.5?.8:(.85+(q.z+1.)*.3+step(.93,r)*.5);
  float t0=mix(.8+.5*fract(r*5.),(.7+min(k0,3.)*.75),ex);
  gl_PointSize=tam*mix(mix(t0,.92,wi),tc,fi);
}`,`varying vec3 cor;void main(){vec2 d=gl_PointCoord-.5;float e=dot(d,d)*4.;if(e>1.)discard;float f=1.-e;gl_FragColor=vec4(cor*f*f*.5,1.);}`];
const fonteCOPIA=[QUAD,'varying vec2 v;uniform sampler2D s;uniform float g,m;void main(){gl_FragColor=vec4(max(texture2D(s,v).rgb*g-m,0.),1.);}'];
const fonteBORRA=[QUAD,`varying vec2 v;uniform sampler2D s;uniform vec2 d;void main(){vec3 c=texture2D(s,v).rgb*.227;
c+=(texture2D(s,v+d*1.385).rgb+texture2D(s,v-d*1.385).rgb)*.316;c+=(texture2D(s,v+d*3.231).rgb+texture2D(s,v-d*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`];
const fonteNUVEM=[QUAD,`varying vec2 v;uniform vec2 res,ctr;uniform float t,raio,f,quente;${RUIDO}
void main(){vec2 p=(v*res-ctr)/res.y;float d=length(p);vec2 q=p/(.35+raio);
float a=fbm(q*2.6+vec2(t*.03,3.)),b=fbm(q*4.2+a*2.4-vec2(0.,t*.05)),fio=pow(1.-abs(b*2.-1.),5.);
float m=smoothstep(raio*1.25,raio*.45,d)*smoothstep(.0,raio*.5+.01,d);
vec3 c=mix(vec3(.16,.26,.44),vec3(.62,.24,.11),quente*smoothstep(.42,.66,a));
gl_FragColor=vec4(c*(fio*.75+a*b*.6)*m*f,1.);}`];
const fonteFINAL=[QUAD,`varying vec2 v;uniform sampler2D s,b1,b2;uniform vec2 res,ctr,est,trem;uniform float t,I,risco,anel,anelF,clarao,flor,vinh,veu;${RUIDO}
void main(){vec2 px=v*res,p=(px-ctr)/res.y;
  float d=length(p),on=exp(-pow((d-anel)*26.,2.))*anelF;            // a onda de choque entorta a imagem
  vec2 uv=v-normalize(p+1e-5)*on*.022*vec2(res.y/res.x,1.)+trem;
  float ab=(.0012+on*.006)*(.3+anelF+clarao)*dot(p,p)*3.;vec2 da=normalize(p+1e-5)*ab;
  vec3 c=vec3(texture2D(s,uv+da).r,texture2D(s,uv).g,texture2D(s,uv-da).b);
  c+=(texture2D(b1,uv).rgb*.9+texture2D(b2,uv).rgb*1.25)*flor;
  vec2 e=(px-est)/res.y;float r=length(e);                            // a estrela
  vec3 az=vec3(.62,.8,1.);
  c+=I*(vec3(1.)*smoothstep(.0055,.0,r)*1.5+az*.00042/(r*r+.0004)+az*.010/(r+.03)*exp(-r*5.));
  float raios=exp(-abs(e.x)*900.)*exp(-abs(e.y)*16.)*.5;c+=vec3(.8,.9,1.)*raios*I;
  c+=risco*(vec3(.75,.88,1.)*exp(-abs(e.y)*520.)*exp(-abs(e.x)*1.7)+vec3(.25,.45,.9)*exp(-abs(e.y)*60.)*exp(-abs(e.x)*2.6)*.35);
  vec2 el=vec2(p.x,p.y*3.1+p.x*.55);float a2=exp(-pow((length(el)-anel*1.5)*(length(el)>anel*1.5?75.:15.),2.));c+=vec3(.7,.86,1.)*a2*anelF*.55+az*on*.10;
  c+=vec3(.93,.97,1.)*clarao*(.10+1.5*exp(-d*3.2));
  c*=mix(1.,smoothstep(1.25,.25,length(p*vec2(.85,1.))),vinh);
  c+=(h(px+fract(t)*91.)-.5)*.022*(1.-veu);
  c=1.-exp(-max(c,0.)*1.25);c=pow(c,vec3(1.04));
  gl_FragColor=vec4(c,mix(1.,max(c.r,max(c.g,c.b)),veu));}`];

// fim em outro desenho: a fórmula dele no lugar das contas da Nuvem ("a" lá é o sorteio, aqui é o atributo sz)
const fonteFim=(src,d)=>{
  const ini=src.indexOf('  vec3 q=a.xyz;q+='),fim=src.indexOf('  vec2 s2=proj(q,esc,k1);');
  return src.slice(0,ini).replace('void main(){',`attribute vec4 sz;uniform float f;const float voz=0.,pulso=0.,ouv=0.,pen=0.,fal=0.,tra=0.;
${window.NOVA_NUCLEOS.BASE}${d.glsl.replace(/\ba\.(?=[xyzw])/g,'sz.')}
void main(){`)+`  float rn=fract(sz.w);lum=1.;gr=1.;vec3 q=forma(rn)*(1.+amp*.03*sin(length(a.xyz)*12.-t*8.));
  q=vec3(q.x*rot.x-q.z*rot.y,q.y,q.x*rot.y+q.z*rot.x);q=vec3(q.x,q.y*rot.z-q.z*rot.w,q.y*rot.w+q.z*rot.z);
`+src.slice(fim)
    .replace('float bC=(.42+(q.z+1.)*.3)*(1.-po*.5)*viva*(1.-b.w);',`float bC=(.42+(q.z+1.)*.3)*(.45+1.1*pow(fract(rn*7.3),2.))*lum*(1.-b.w)*${(d.luz||1).toFixed(3)};`)
    .replace('vec3 base=r<.64?mix(c1,c2,r/.64):(r<.9?c2:c3);','vec3 base=r<.64?mix(c1,c2,r/.64):(r<.9?c2:c3);base=mix(base,rn<.64?mix(c1,c2,rn/.64):(rn<.9?c2:c3),fi);')
    .replace('float tc=po>.5?.8:(.85+(q.z+1.)*.3+step(.93,r)*.5);','float tc=gr*(.85+(q.z+1.)*.3+step(.93,rn)*.5);');
};

const NN=34000, EXTRA=30000, N=NN+EXTRA;
const O_CENTRO=(530-730)/1460;   // centro do O, onde a estrela fica

// monta tudo (partículas, programas, som) para uma exibição; joga erro se não houver WebGL
function montar(host, op) {
const nomeIA=String(op.nomeIA||'NOVA').toUpperCase().slice(0,14), ehNova=nomeIA==='NOVA', O_X=ehNova?O_CENTRO:0, comSom=op.som!==false;
const R=VERSOES[op.versao]||VERSOES.completa, completa=R===VERSOES.completa, FIM_SOM=()=>R.fim+2.4;
const cv=D.createElement('canvas');cv.setAttribute('aria-hidden','true');
const gl=cv.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,powerPreference:'high-performance'});
if(!gl)throw Error('sem WebGL');
let perdido=false;cv.addEventListener('webglcontextlost',e=>{e.preventDefault();perdido=true});

/* partículas: destino final = núcleo real; se o desenho do núcleo for o clássico, uma esfera */
const outro=window.__nucleoDesenho&&window.__nucleoDesenho()||null, NF=outro?Math.min(N,outro.n):NN;   // NF = quantos pontos ficam no núcleo
const A=new Float32Array(N*4),B=new Float32Array(N*4),C=new Float32Array(N*4),r=Math.random;
{
  const real=window.__nucleoDados;
  if(real&&real.length===NN*4)A.set(real);
  else for(let i=0;i<NN;i++){const o=i*4,z=r()*2-1,a=r()*6.2832,q=Math.sqrt(1-z*z),k=(r()<.7?.62:.62*Math.cbrt(r()))*(1+(r()-.5)*.05);A[o]=q*Math.cos(a)*k;A[o+1]=z*k;A[o+2]=q*Math.sin(a)*k;A[o+3]=i%12?r():2+r()}
  // matéria extra: só existe durante a explosão e o nome
  for(let i=NN;i<N;i++){const o=i*4,j=Math.floor(r()*NN)*4;for(let k=0;k<3;k++)A[o+k]=A[j+k]*(1+(r()-.5)*.12)+(r()-.5)*.03;A[o+3]=r()<.1?2+r():r()}
  // letras desenhadas aqui (N O V Λ), sem depender de fonte
  const m=document.createElement('canvas');m.width=1460;m.height=300;const x=m.getContext('2d',{willReadFrequently:true});
  if(ehNova){
  x.lineWidth=20;x.lineJoin='miter';x.miterLimit=10;x.strokeStyle='#fff';x.beginPath();
    x.moveTo(60,250);x.lineTo(60,62);x.lineTo(250,238);x.lineTo(250,50);x.stroke();
    x.beginPath();x.arc(530,150,100,0,7);x.stroke();
    x.beginPath();x.moveTo(800,50);x.lineTo(907,236);x.lineTo(1014,50);x.stroke();
    x.beginPath();x.moveTo(1190,250);x.lineTo(1297,64);x.lineTo(1404,250);x.stroke();
  }else{let tam=190;const fonte=()=>`500 ${tam}px Orbitron, Inter, sans-serif`;x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font=fonte();
    while(tam>40&&x.measureText(nomeIA).width>1380){tam-=6;x.font=fonte()}x.fillText(nomeIA,730,155)}
  const px=x.getImageData(0,0,1460,300).data,ok=[];for(let i=0;i<px.length/4;i++)if(px[i*4+3]>128)ok.push(i);
  for(let i=0;i<N;i++){const o=i*4,k=ok[Math.floor(r()*ok.length)];
    B[o]=(k%1460+r()-730)/1460;B[o+1]=(150-Math.floor(k/1460)-r())/1460;B[o+2]=r();B[o+3]=i<NF?0:1;
    const raio=.16+2.7*Math.pow(r(),.75);C[o]=raio;C[o+1]=r()*6.2832+Math.log(raio)*2.6+(i%3)*2.0944*(r()<.75?1:r()*3);C[o+2]=(r()+r()-1)*.12;C[o+3]=.75+r()*.5}
}

function prog(vs,fs){const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,'precision highp float;'+fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);
  if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}
  gl.linkProgram(p);const c={};return{p,u:n=>n in c?c[n]:c[n]=gl.getUniformLocation(p,n),a:n=>gl.getAttribLocation(p,n)}}
const [P,COPIA,BORRA,NUVEM,FINAL]=[[(outro?fonteFim(fonteP[0],outro):fonteP[0]).replaceAll('@OX@',O_X.toFixed(4)),fonteP[1]],fonteCOPIA,fonteBORRA,fonteNUVEM,fonteFINAL].map(f=>prog(f[0],f[1]));
const bufs=[A,B,C,...(outro?[window.NOVA_NUCLEOS.sorteio(N)]:[])].map(d=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,d,gl.STATIC_DRAW);return b});
const quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
const alvo=(w,h)=>{const x=gl.createTexture(),f=gl.createFramebuffer();gl.bindTexture(gl.TEXTURE_2D,x);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,x,0);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);return{x,f,w,h}};
let T_={},escala=Math.min(1.5,devicePixelRatio||1),Lp=1,Al=1;
function medir(){Lp=innerWidth;Al=innerHeight;const w=Math.max(2,Math.round(Lp*escala)),h=Math.max(2,Math.round(Al*escala));
  for(const k in T_){gl.deleteTexture(T_[k].x);gl.deleteFramebuffer(T_[k].f)}
  cv.width=w;cv.height=h;const q=n=>[Math.max(1,w/n|0),Math.max(1,h/n|0)];
  T_={a:alvo(w,h),b:alvo(w,h),m1:alvo(...q(3)),m2:alvo(...q(3)),g1:alvo(...q(10)),g2:alvo(...q(10))}}
const usa=(g,d,tex={},un={})=>{gl.useProgram(g.p);gl.bindFramebuffer(gl.FRAMEBUFFER,d?d.f:null);gl.viewport(0,0,d?d.w:cv.width,d?d.h:cv.height);let i=0;
  for(const k in tex){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex[k].x);gl.uniform1i(g.u(k),i++)}
  for(const k in un){const v=un[k];Array.isArray(v)?gl['uniform'+v.length+'f'](g.u(k),...v):gl.uniform1f(g.u(k),v)}};
const atr=(g,n,b,t)=>{const l=g.a(n);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,t,gl.FLOAT,false,0,0)};
const cheio=g=>{for(let i=0;i<(outro?5:4);i++)gl.disableVertexAttribArray(i);atr(g,'p',quad,2);gl.drawArrays(gl.TRIANGLES,0,3)};


/* onde está o núcleo de verdade */
let alvoN={x:innerWidth/2,y:innerHeight*.488,lado:Math.min(innerHeight*.86,880)};
function acharNucleo(){const e=D.getElementById('nuvem')||D.getElementById('orbbox');if(!e)return;const b=e.getBoundingClientRect();
  if(b.width>80)alvoN={x:b.left+b.width/2,y:b.top+b.height/2,lado:e.id==='nuvem'?b.width:Math.min(b.width,b.height,innerHeight*.86)}}
let tcN=null;
function relogioNucleo(T,dt){const real=window.__nucleoTempo?window.__nucleoTempo():0,quer=real+Math.min(0,T-R.ui);
  if(tcN===null||T<R.ui)return tcN=quer;tcN+=dt;return tcN+=(real-tcN)*Math.min(1,dt*6)}

/* ---------- um quadro no instante T ---------- */
let relogio=0,fase=0;
function desenha(T,dt){
  relogio+=dt;const w=cv.width,h=cv.height,s=w/Lp,t=relogio;
  const gat=entra(faixa(T,0,3.45))*.75+faixa(T,0,3.45)*.25,col=entra(faixa(T,3.1,3.52)),ex=T>=R.nova?1:0,id=Math.max(0,T-R.nova);
  fase+=dt*(1+gat*2.2);
  const S=ex?3.7*(1-Math.exp(-1.55*id))+.1*id:0,W=faixa(T,R.p0,R.p1),F=faixa(T,R.n0,R.n1),Fs=suave(F);
  const cx=alvoN.x*s,cy=h-alvoN.y*s,esc=alvoN.lado*s*.64;
  const ws=Math.min(Lp*.74,1180)*s,naO=(ehNova?1:0)*suave(faixa(T,R.p0-.1,R.p0+.9))*(1-suave(faixa(T,R.n0,R.n0+.8)));
  const est=[cx+O_X*ws*naO,cy],veu=suave(faixa(T,R.ui-.1,R.ui+.7));
  // brilho da estrela: batidas, colapso num ponto, explosão, brasa dentro do O e adeus
  const bat=[.7,1.65,2.4,2.95].reduce((x,b)=>x+Math.exp(-Math.pow((T-b)*7,2)),0);
  let I=.22+.10*Math.sin(t*1.6)+gat*1.5+bat*.45;I*=1-col*.72;
  if(ex)I=3.2*Math.exp(-id*1.5)+.34*naO+.12*Math.exp(-id*.5);I*=1-suave(faixa(T,R.n0+.2,R.n1));
  const silencio=T>3.52&&T<R.nova?1:0;if(silencio)I=.10+.10*faixa(T,3.8,R.nova);
  const risco=ex?1.5*Math.exp(-id*1.2)+.16*naO*(.8+.2*Math.sin(t*3)):gat*.35*(1-col)+silencio*.10;
  const amp=.05+.9*Math.exp(-Math.pow((T-R.n1-.25)*2.2,2));
  const quente=ex*Math.exp(-Math.max(0,id-.5)*.9)*suave(faixa(id,.05,.5));
  // 1. rastro + partículas
  gl.disable(gl.BLEND);
  const ras=ex?(id<1.6?.84:.66)*(1-Fs*.95)*(1-.5*suave(W)):.74*(1-silencio*.6);
  usa(COPIA,T_.a,{s:T_.b},{g:Math.pow(Math.max(.0001,ras),dt*60),m:.006});cheio(COPIA);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
  // mesma rotação do núcleo real (o relógio dele fica parado enquanto a abertura cobre a tela)
  const tc=relogioNucleo(T,dt),bal=.2+.05*.06;let gi=bal*Math.sin(tc*.07)+.06*Math.sin(tc*.031+1.3),inc=.3+Math.sin(tc*.05)*.05;
  if(outro)[gi,inc]=outro.rot(tc);
  usa(P,T_.a,{},{res:[w,h],ctr:[cx,cy],wo:[cx,cy],rot:[Math.cos(gi),Math.sin(gi),Math.cos(inc),Math.sin(inc)],t,tc,f:tc+(window.__nucleoFluxo?window.__nucleoFluxo()-window.__nucleoTempo():0),fase,gat,col,ex,S,idade:id,W,F,esc,ws,amp,quente,
    tam:1.75*s*(1+(lim(Al/900,.8,1.25)-1)*(1-Fs)),varre:-.75+1.6*suave(faixa(T,R.p1-.1,R.p1+1.05))});
  if(!silencio){atr(P,'a',bufs[0],4);atr(P,'b',bufs[1],4);atr(P,'c',bufs[2],4);if(outro)atr(P,'sz',bufs[3],4);gl.drawArrays(gl.POINTS,0,Fs>=1?NF:N)}
  gl.disable(gl.BLEND);
  // 2. brilho (dois tamanhos de desfoque) e nebulosa em baixa resolução
  usa(COPIA,T_.m1,{s:T_.a},{g:1,m:0});cheio(COPIA);
  const bo=(o,d,x,y)=>{usa(BORRA,d,{s:o},{d:[x/o.w,y/o.h]});cheio(BORRA)};
  bo(T_.m1,T_.m2,1,0);bo(T_.m2,T_.m1,0,1);
  usa(COPIA,T_.g1,{s:T_.m1},{g:1,m:0});cheio(COPIA);bo(T_.g1,T_.g2,1.3,0);bo(T_.g2,T_.g1,0,1.3);bo(T_.g1,T_.g2,2.2,0);bo(T_.g2,T_.g1,0,2.2);
  const neb=ex*suave(faixa(id,.03,.4))*(.25+.95*Math.exp(-id*.62))*(1-suave(faixa(T,R.n0,R.n1-.2)));
  if(neb>.01){gl.enable(gl.BLEND);usa(NUVEM,T_.m1,{},{res:[w,h],ctr:[cx,cy],t,raio:1.25*(1-Math.exp(-id*1.9))+.05*id,f:neb,quente});cheio(NUVEM);gl.disable(gl.BLEND)}
  // 3. imagem final
  const tr=ex*Math.exp(-id*4.2)*.010;
  usa(FINAL,null,{s:T_.a,b1:T_.m1,b2:T_.g1},{res:[w,h],ctr:[cx,cy],est,trem:[tr*Math.sin(t*83),tr*Math.cos(t*71)],t,I,risco,anel:1.5*(1-Math.exp(-id*1.5))+.12*id,
    anelF:ex*Math.exp(-id*1.7),clarao:ex*Math.exp(-id*6.5)*1.1,flor:(ex?.95:1.1)*(1-Fs*.85),vinh:.75*(1-Fs),veu});cheio(FINAL);
  const x=T_.a;T_.a=T_.b;T_.b=x;
}


/* ---------- som: tudo sintetizado ---------- */
let ac=null,mestre=null;
function trilha(ini){
  if(!comSom)return;try{
  ac=new AudioContext();ac.resume().catch(()=>{});
  const eu=ac;setTimeout(()=>{if(eu.state==='suspended')eu.close().catch(()=>{})},900);   // som bloqueado: descarta, para não tocar atrasado no primeiro clique
  const z=ac.currentTime+.06-ini,ag=t=>z+t,agora=ac.currentTime;
  mestre=ac.createGain();mestre.gain.value=.72;const cp=ac.createDynamicsCompressor();cp.threshold.value=-14;cp.ratio.value=5;mestre.connect(cp);cp.connect(ac.destination);
  const sr=ac.sampleRate,ir=ac.createBuffer(2,sr*4,sr);for(let c=0;c<2;c++){const d=ir.getChannelData(c);let lp=0;for(let i=0;i<d.length;i++){const k=i/d.length;lp+=((Math.random()*2-1)-lp)*(1-k*.85);d[i]=lp*Math.pow(1-k,3)}}
  const rev=ac.createConvolver();rev.buffer=ir;const rg=ac.createGain();rg.gain.value=.75;rev.connect(rg);rg.connect(mestre);
  const ganho=(pts,seco=1,molhado=.4)=>{const g=ac.createGain();g.gain.value=0;const p=pts.filter(q=>ag(q[0])>agora),ant=pts.filter(q=>ag(q[0])<=agora).pop();g.gain.setValueAtTime(Math.max(.0001,ant?ant[1]:0),agora);
    for(const[t,v]of p)g.gain.linearRampToValueAtTime(Math.max(.0001,v),ag(t));if(seco){const a=ac.createGain();a.gain.value=seco;g.connect(a);a.connect(mestre)}if(molhado){const a=ac.createGain();a.gain.value=molhado;g.connect(a);a.connect(rev)}return g};
  const osc=(tipo,f,a,b,g,det=0,f2,tf)=>{if(ag(b)<=agora)return;const o=ac.createOscillator();o.type=tipo;o.detune.value=det;o.frequency.setValueAtTime(f,Math.max(agora,ag(a)));if(f2)o.frequency.exponentialRampToValueAtTime(f2,ag(tf||b));o.connect(g);o.start(Math.max(agora,ag(a)));o.stop(ag(b)+.05);return o};
  const ruido=(a,b,g,tipo,f1,f2,q)=>{if(ag(b)<=agora)return;const n=ac.createBufferSource(),bu=ac.createBuffer(1,sr*2,sr),d=bu.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;n.buffer=bu;n.loop=true;
    const f=ac.createBiquadFilter();f.type=tipo;f.Q.value=q;f.frequency.setValueAtTime(f1,Math.max(agora,ag(a)));f.frequency.exponentialRampToValueAtTime(f2,ag(b));n.connect(f);f.connect(g);n.start(Math.max(agora,ag(a)));n.stop(ag(b))};
  const tb=R.nova;
  // coração da estrela
  for(const[t,v]of[[.7,.5],[1.65,.6],[2.4,.7],[2.95,.8]])if(t>ini){const g=ganho([[t-.01,0],[t,v],[t+.42,0]],1,.25);osc('sine',74,t,t+.45,g,0,40)}
  // gravidade puxando: nota grave e sopro subindo, cortados no silêncio
  {const g=ganho([[0,0],[1.4,.045],[3.35,.115],[3.5,0]],0,0),f=ac.createBiquadFilter();f.type='lowpass';f.Q.value=5;f.frequency.setValueAtTime(110+ini*150,agora);f.frequency.exponentialRampToValueAtTime(1700,ag(3.4));
    const l=ac.createGain();g.connect(f);f.connect(l);l.connect(mestre);l.connect(rev);for(const d of[-9,7])osc('sawtooth',73.4,0,3.55,g,d);osc('sawtooth',36.7,0,3.55,g)}
  {const g=ganho([[1.2,0],[3.42,.13],[3.5,0]],.8,.3);ruido(1.2,3.52,g,'bandpass',300,5200,1.4)}
  // a nova
  {const g=ganho([[tb-.005,0],[tb+.01,.95],[tb+.5,.5],[tb+2.6,0]],1,.12);osc('sine',96,tb,tb+2.7,g,0,27,tb+1.6)}
  {const g=ganho([[tb-.005,0],[tb+.012,.55],[tb+.35,.16],[tb+2.4,0]],.8,.7);ruido(tb,tb+2.5,g,'lowpass',7000,140,.6)}
  // acorde aberto (ré maior com nona) surgindo dos destroços
  const c0=tb+.35,c1=R.ui+.4,cf=FIM_SOM();
  for(const[f,v,d]of[[73.42,.10,0],[110,.075,-5],[146.83,.06,4],[185,.042,-6],[220,.036,5],[329.63,.028,-4],[440,.016,6]]){const g=ganho([[c0,0],[c0+1.6,v],[c1,v*.85],[c1+.5,v*1.15],[cf,0]],.7,.8);osc('triangle',f,c0,cf,g,d);osc('sine',f*2,c0,cf,g,-d)}
  // poeira de cristal enquanto as letras se formam
  if(completa){const esc=[1174.7,1480,1760,2349.3,2637,2960];for(let i=0;i<26;i++){const t=R.p0+.15+i*.062+Math.random()*.05,g=ganho([[t,0],[t+.012,.012+.012*Math.random()],[t+.5,0]],.4,1);osc('sine',esc[Math.random()*6|0],t,t+.55,g)}}
  // assinatura: três notas quando a interface acorda
  for(const[t,f]of[[0,587.33],[.17,880],[.36,1318.5]]){const a=R.ui+.42+t,g=ganho([[a,0],[a+.012,.10],[a+.5,.035],[a+2,0]],.8,.9);osc('sine',f,a,a+2.05,g);osc('triangle',f*2,a,a+.9,g,3)}
  }catch(e){console.warn('abertura, som:',e.message)}
}

return{cv,R,completa,centro:()=>alvoN,medir(){acharNucleo();medir()},desenha,trilha,perdido:()=>perdido,menor(){if(escala>.6){escala*=.75;medir();return true}},
  cala(){if(ac&&mestre)try{mestre.gain.setTargetAtTime(0,ac.currentTime,.08);const a=ac;setTimeout(()=>a.close().catch(()=>{}),500)}catch(_){}},
  soltar(){try{gl.getExtension('WEBGL_lose_context')?.loseContext()}catch(_){}const a=ac;if(a)setTimeout(()=>a.close().catch(()=>{}),3500)}};
}

/* ---------- a interface real entra em cena (só anima o que já existe) ---------- */
function interfaceEntra(R,T){
  const $q=s=>D.querySelector(s),an=[],anda=(el,q,ini,dur)=>{if(!el||!el.animate)return;try{an.push(el.animate(q,{duration:dur*1000,delay:(R.ui+ini-T)*1000,fill:'backwards',easing:'cubic-bezier(.16,.84,.24,1)'}))}catch(_){}};
  // só o quadro de partida é nosso ("translate" soma com o transform de cada peça; o fim é sempre o estilo real dela):
  // assim o que está escondido, como a barra de botões, continua escondido
  const mx=innerWidth*.36,my=innerHeight*.33;   // os cantos nascem como uma mira em volta da estrela e abrem até as bordas
  [['a',1,1],['b',-1,1],['c',1,-1],['d',-1,-1]].forEach(([c,x,y])=>anda($q('.jvCorner.'+c),[{opacity:0,translate:`${x*mx}px ${y*my}px`}],0,1.1));
  [['.core > .top',0,-26,.4],['#pWeather',-46,0,.55],['#pFeed',46,0,.65],['#status',0,20,.75],['.deckwrap',0,20,.8],['.core .caption',0,20,.85],['.controls.dock',0,0,.9]]
    .forEach(([q,x,y,d])=>anda($q(q),[{opacity:0,translate:`${x}px ${y}px`}],d,.8));
  // o núcleo real só aparece quando o da abertura já está no lugar dele
  anda($q('#orbbox'),[{opacity:0}],R.n1+.1-R.ui,.6);
  return an;
}

let atual=null;
/* toca a abertura dentro de "host" (#novaBoot). Devolve uma promessa que termina junto com ela (true = foi até o fim, false = pulada) */
async function tocar(host,op={}){
  if(atual)atual.pular(true);
  host.classList.add('cine');host.style.background='#000';host.innerHTML='<div class="fala"></div><div class="pular">Clique ou Esc para pular</div>';
  const fala=host.querySelector('.fala'),aviso=host.querySelector('.pular');fala.textContent=op.saudacao||'';
  let parou=false,pulo=null;const eu=atual={pular(ja){parou=true;pulo?.(ja)}};
  const limpa=()=>{if(atual===eu)atual=null;host.classList.remove('cine');host.style.background='';host.style.opacity=''};
  let m;
  try{
    // espera a NOVA carregar (núcleo e painéis), com a tela preta, no máximo 3 s
    const t0=performance.now();while(!parou&&performance.now()-t0<3000&&D.readyState!=='complete')await new Promise(r=>setTimeout(r,40));
    if(parou){limpa();return false}
    m=montar(host,op);m.medir();host.prepend(m.cv);m.desenha(m.R.ini,.016);   // já compila tudo antes de começar
  }catch(e){limpa();host.innerHTML='';throw e}
  return new Promise(fim=>{
    const R=m.R;let T=R.ini,comeco=0,ult=performance.now(),raf=0,bons=0,lentos=0,vistos=0,anims=null,acabou=false,guarda=0;const espera=ult;
    const medir=()=>m.medir();addEventListener('resize',medir);
    const encerra=ok=>{if(acabou)return;acabou=true;cancelAnimationFrame(raf);clearTimeout(guarda);removeEventListener('resize',medir);removeEventListener('nova-escondida',some);
      if(!ok){m.cala();anims?.forEach(a=>{try{a.finish()}catch(_){}})}m.soltar();limpa();fim(ok)};
    const some=()=>encerra(false);addEventListener('nova-escondida',some);   // fechou a janela no meio: para tudo
    pulo=ja=>{if(ja||!host.animate)return encerra(false);m.cala();cancelAnimationFrame(raf);host.style.pointerEvents='none';
      const a=host.animate([{opacity:1},{opacity:0}],{duration:260,fill:'forwards'});setTimeout(()=>{encerra(false);a.cancel();host.style.pointerEvents=''},270)};
    guarda=setTimeout(()=>encerra(true),(R.fim-R.ini)*1000+4000);   // segurança: a NOVA nunca fica presa atrás da abertura
    const quadro=a=>{
      if(acabou||parou)return;raf=requestAnimationFrame(quadro);
      const dt=lim((a-ult)/1000,.001,.1);ult=a;
      if(m.perdido())return encerra(false);
      if(!comeco){   // começa quando 4 quadros seguidos saem rápidos (ou em 1,2 s), para a cena não abrir engasgada
        bons=dt<.022?bons+1:0;if(bons<4&&a-espera<1200)return;
        comeco=a-R.ini*1000;m.trilha(R.ini);
      }
      T=(a-comeco)/1000;if(T>=R.fim)return encerra(true);
      if(++vistos>12){lentos=dt>.026?lentos+1:Math.max(0,lentos-.5);if(lentos>14&&T<R.ui-.3){lentos=0;m.menor()}}   // placa fraca: menos resolução em vez de engasgo
      if(!anims&&T>=R.ui-.35){m.medir();anims=interfaceEntra(R,T);host.style.background='transparent'}
      m.desenha(T,dt);
      m.cv.style.opacity=1-suave(faixa(T,R.n1+.15,R.n1+.75));
      const o=m.completa?suave(faixa(T,R.p1-.35,R.p1+.35))*(1-suave(faixa(T,R.n0-.05,R.n0+.4))):0;
      fala.style.top=m.centro().y+Math.min(innerWidth*.74,1180)*.125+18+'px';fala.style.opacity=o;fala.style.transform=`translateY(${(1-o)*8}px)`;
      aviso.style.opacity=.55*faixa(T,R.ini+.3,R.ini+.8)*(1-faixa(T,R.ui-.8,R.ui-.3));
    };
    raf=requestAnimationFrame(quadro);
  });
}
let falhou=false;
window.novaCine={tocar:async(...a)=>{try{return await tocar(...a)}catch(e){falhou=true;throw e}},disponivel:()=>!falhou,pular:ja=>atual?.pular(ja),tocando:()=>!!atual,VERSOES};
})();

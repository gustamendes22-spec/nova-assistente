/* GERADO por android/gerar-nucleo.js a partir de public/nova-nucleo-desenhos.js — não edite aqui. */
/* NOVA — DESENHOS DO NÚCLEO: além da Nuvem (que mora no nova-nucleo.js), o Véu e o Eclipse, feitos da mesma poeira de luz.
   Cada desenho é uma fórmula: a placa de vídeo recebe o mesmo sorteio (4 números de 0 a 1 por ponto, em "a") e a função
   "forma" diz onde o ponto fica. Quem desenha é o nova-nucleo.js; a abertura (nova-cine.js) usa a mesma fórmula para
   terminar exatamente no núcleo escolhido.
   Trocar: Configurar → "Desenho do núcleo", o chip dos modos, ou "troca o núcleo para o véu". Fica em nova.nucleoDesenho.
   Para acrescentar um desenho: um item novo em DESENHOS e um <option> no nova-kobi.js.
   Entradas da fórmula: f = relógio do movimento (corre mais quando ela pensa ou fala), t = relógio comum, amp/voz/pulso como
   na Nuvem, ouv/pen/fal/tra = quanto ela está ouvindo/pensando/falando/carregando (0 a 1). Saídas: lum = luz, gr = tamanho. */
(function (raiz) {
  const DESENHOS = [
    { id: 'nuvem', nome: 'Nuvem', diz: 'filamentos de fumaça', n: 24000 },

    // véu: uma fita larga de seda, em fios, dobrada sobre ela mesma. Ouvindo, ela se abre em volta de você
    { id: 'veu', nome: 'Véu', diz: 'seda que se dobra nela mesma', n: 45176, luz: .92,
      rot: t => [.22 + t * .05, .12 + Math.sin(t * .13) * .10],
      glsl: `
vec3 pt(float s,float w){float u=s*T6,T=f*.62+36.;w*=mix(1.05,1.5,pen);
  vec3 q=vec3(.64*sin(u+w*1.1)+.27*sin(2.*u-w*1.7+T*.31)+.09*sin(3.*u+w*2.6-T*.43),.64*cos(u+w*.7)+.243*sin(2.*u+w*1.3-T*.27)+.10*cos(3.*u-w*2.2+T*.51),.40*(sin(2.*u+w*1.9+T*.23)+.55*cos(u-w*1.5-T*.33)));
  vec3 an=vec3(sin(u),cos(u),0.)*(.72+.50*w+.05*sin(u*3.+T*.6+w*2.))+vec3(0.,0.,.2*sin(u*2.+w*3.+T*.5)-.22*w);
  q=mix(q,an,ouv*.9);return vec3(q.x*.955+q.y*.296,q.y*.955-q.x*.296,q.z);}
vec3 forma(float r){float k=(floor(a.y*110.)+.5)/110.,w=k-.5+(a.z-.5)*.0012,T=f*.62+36.;vec3 q=pt(a.x,w);
  float seda=pow(.5+.5*sin(a.x*12.566+k*4.-T*.55),5.)+.6*pow(.5+.5*sin(a.x*6.283-k*7.+T*.37),9.);
  lum=.26+1.15*seda+smoothstep(.485,.496,abs(w))*1.3+tra*1.8*pow(fract(a.x+k*.8-f*.16),9.);
  if(r>.96){q+=(vec3(a.y,a.z,fract(a.x*57.))-.5)*.22;lum=.45;}
  float o=sin(a.x*T6*6.+k*7.-t*9.)*.55+sin(a.x*T6*11.-k*4.+t*7.)*.45;return q*(1.05+voz*.10*o);}` },

    // eclipse: um corpo preto que só aparece pela luz de trás. Falando, a coroa cresce; ouvindo, ela se recolhe num anel
    { id: 'eclipse', nome: 'Eclipse', diz: 'preto, visto só pela luz de trás', n: 43765, luz: 1.02, corpo: .60,
      rot: () => [0, 0],
      glsl: `
vec3 forma(float r){float A=a.y*T6,R0=.60+voz*.02*sin(A*5.+t*7.),lua=.25+.75*pow(.5+.5*cos(A-2.3-f*.05),1.6);
  if(r<.20){float x=pow(a.x,3.);lum=(.5+1.6*lua)*(1.-.6*x);return vec3(cos(A),sin(A),0.)*(R0+x*.035);}
  if(r<.27){float h=sqrt(1.-a.x*a.x*.96);lum=pow(h,9.)*lua*1.2;return vec3(cos(A)*h*R0,sin(A)*h*R0,0.);}
  float m=floor(a.y*190.),g=hs(m),h2=hs(m+200.),B=(m+.5+(a.z-.5)*(.4+.9*g))/190.*T6;
  float onda=.5+.28*sin(B*3.+f*.07)+.22*sin(B*5.-f*.09+2.)+.18*sin(B*11.+f*.13);
  float cp=(.07+.72*onda*onda*onda*(.25+.75*h2)+.10*pen*sin(B*7.+f*.5))*(1.-.55*ouv)*(1.+amp*.15)+voz*.22*abs(sin(B*4.+t*3.))*(.4+.6*h2),s=pow(fract(a.x+f*(.012+.012*g)),1.5);
  float ro=R0+.008+s*cp,an=B+s*cp*(1.1*sin(B*2.+f*.06)+.5*(g-.5))+.03*sin(s*9.-f*.5+m)*s;
  lum=(1.-s)*(1.-s)*(.35+.9*lua)*(.35+.95*h2)+tra*1.1*pow(fract(s-f*.25+g*.2),9.)*(1.-s);
  return vec3(cos(an),sin(an),0.)*ro;}` },
  ];
  // o que toda fórmula pode usar
  const BASE = `#define T6 6.2831853
float lum,gr;
float hs(float n){return fract(sin(n*127.1+3.7)*43758.5453);}
`;
  // sempre o mesmo sorteio: a abertura e o núcleo precisam dos mesmos pontos
  const sorteio = n => { let s = 48271; const d = new Float32Array(n * 4); for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 2147483647; } return d; };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const achar = nome => { const n = N(nome); return DESENHOS.find(d => d.id === n || N(d.nome) === n) || null; };
  // "troca o núcleo para o véu" → 'veu' · "troca o núcleo" / "próximo núcleo" → 'proximo' · qualquer outra frase → null
  function pedido(frase) {
    const n = N(frase).replace(/^(ei )?nova /, '').replace(/ por favor$/, ''), nomes = DESENHOS.map(d => N(d.nome)).join('|');
    if (/^(proximo|outro) nucleo$/.test(n) || /^(quero |pode )?(trocar|troca|troque|mudar|muda|mude)( de| o)? (desenho do )?nucleo$/.test(n)) return 'proximo';
    const V = '(?:(?:quero |pode )?(?:trocar|troca|troque|mudar|muda|mude|colocar|coloca|coloque|poe|por|usar|usa|use|quero|volta|voltar)(?: para| pra| com)? )?';
    const m = n.match(new RegExp(`^${V}(?:o |de )?(?:desenho do )?nucleo (?:para |pra |pro |no |do |em |como )?(?:a |o )?(?:modo |desenho )?(${nomes})$`))
      || n.match(new RegExp(`^${V}(?:o |a )?(${nomes}) (?:no|como|para o|pro) nucleo$`));
    return m ? achar(m[1]).id : null;
  }
  raiz.NOVA_NUCLEOS = { DESENHOS, BASE, sorteio, achar, pedido };
  if (typeof module !== 'undefined') module.exports = raiz.NOVA_NUCLEOS;
})(typeof window !== 'undefined' ? window : {});

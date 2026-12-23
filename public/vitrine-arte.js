// Composição local da arte. O recorte e a tela partem sempre da foto original.
const VitrineArte = (() => {
  const logo=new Image(), mark=new Image();
  logo.src='gsm-marca.svg';
  mark.src='gsm-g.svg';
  const ready=Promise.allSettled([logo.decode(),mark.decode(),
    ...['500 32px GSMSans','550 100px GSMSerif','italic 500 80px GSMSerif'].map(f=>document.fonts.load(f))]);
  function glow(x,cx,cy,w,h,color){
    x.save();x.translate(cx,cy);x.scale(w,h);
    const g=x.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    x.fillStyle=g;x.fillRect(-1,-1,2,2);x.restore();
  }
  function studio(x,w,h){
    x.fillStyle='#100d0b';x.fillRect(0,0,w,h);
    glow(x,w*.5,h*.54,w*.73,h*.74,'#673f20');
    glow(x,w*.5,h*.8,w*.78,h*.20,'#bf8046b0');
    glow(x,w*.5,h*.96,w*.62,h*.1,'#22160f');
  }
  function wallpaper(x,quad){
    const [a,b,c,d]=quad;
    // A máscara segue os quatro cantos já nivelados. Os eixos médios mantêm o G centralizado.
    const u=[0,1].map(k=>(b[k]+c[k]-a[k]-d[k])/2);
    const v=[0,1].map(k=>(c[k]+d[k]-a[k]-b[k])/2);
    const center=[0,1].map(k=>(a[k]+b[k]+c[k]+d[k])/4);
    const w=Math.hypot(...u), h=Math.hypot(...v);
    if(w<2 || h<2)return;
    x.save();x.beginPath();quad.forEach(p=>x.lineTo(...p));x.closePath();x.clip();
    x.fillStyle='#0a090b';x.fill();
    x.transform(u[0]/w,u[1]/w,v[0]/h,v[1]/h,...center);
    x.scale(w/1000,h/540);
    glow(x,110,165,710,202,'#553419a0');
    for(let i=0;i<32;i++){
      const t=i/31;
      x.beginPath();x.moveTo(-800,60+t*130);
      x.bezierCurveTo(-340,-62+t*102,-180,278-t*49,70,94+t*46);
      x.bezierCurveTo(340,-54+t*200,350,-120+t*120,800,-90+t*80);
      x.strokeStyle=i===0||i===31?'#e4b67cbb':'#dfa96141';x.lineWidth=i===0?2:1;x.stroke();
    }
    glow(x,220,24,120,41,'#ffbd603c');
    glow(x,-140,152,110,23,'#ffb45a66');
    x.scale(1000/w,540/h);
    const size=Math.min(h*.20,w*.14);
    glow(x,0,-h*.11,size,size,'#ef9b4133');
    if(mark.naturalWidth)x.drawImage(mark,-size/2,-h*.11-size/2,size,size);
    x.restore();
  }
  const icons={
    cpu:'M13 8H35Q40 8 40 13V35Q40 40 35 40H13Q8 40 8 35V13Q8 8 13 8ZM15 15H33V33H15ZM15 3v5m9-5v5m9-5v5M15 40v5m9-5v5m9-5v5M3 15h5m-5 9h5m-5 9h5m32-18h5m-5 9h5m-5 9h5',
    ram:'M3 12h42v8a4 4 0 0 0 0 8v5H3v-5a4 4 0 0 0 0-8zM9 33v4h30v-4M15 33v4m6-4v4m6-4v4m6-4v4M11 18h6v9h-6zM21 18h6v9h-6zM31 18h6v9h-6z',
    disk:'M13 4h22q5 0 5 5v30q0 5-5 5H13q-5 0-5-5V9q0-5 5-5ZM9 32h30M14 38h8m9 0h2M14 11h.1m19 0h.1M15 24v-6h18v6z',
    pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0zM15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0'
  };
  function icon(x,key,cx,cy){
    x.save();x.translate(cx,cy);x.scale(1.15,1.15);
    const half=key==='pin'?12:24;
    x.translate(-half,-half);x.strokeStyle='#e9bd83';x.lineJoin=x.lineCap='round';
    x.lineWidth=1.75;x.stroke(new Path2D(icons[key]));x.restore();
  }
  function split(value){
    const spaces=Array.from(value.matchAll(/ +/g),m=>m.index);
    if(!spaces.length)return [value,''];
    const middle=value.length/2;
    const at=spaces.reduce((a,b)=>Math.abs(a-middle)<Math.abs(b-middle)?a:b);
    return [value.slice(0,at),value.slice(at).trim()];
  }
  function story(x,d,photo){
    const gold='#edc48e', cream='#fcf4e8', dim='#d5c7b6';
    let overflow=false;
    x.save();x.fillStyle='#0e0c0a';x.fillRect(0,0,1080,1920);
    glow(x,540,711,907,864,'#603d20');glow(x,540,1555,702,557,'#241b11');
    function text(s,cx,y,size,max,color=cream,font='600',min=23,family='GSMSans'){
      if(!s)return;
      do{x.font=font+' '+size+'px '+family;size--}while(x.measureText(s).width>max && size>=min);
      if(x.measureText(s).width>max){overflow=true;return}
      x.fillStyle=color;x.textAlign='center';x.fillText(s,cx,y);
    }
    if(logo.naturalWidth)x.drawImage(logo,74,150,331,66);
    else text('GSM',210,210,68,300,gold);
    icon(x,'pin',804,183);
    text('São Roque, SP',917,193,26,185,'#ebd4b3','550');
    const category=d.tipo==='pc'?'PC':'Notebook';
    const tag=[category,d.estado].filter(Boolean).join(' · ').toUpperCase();
    x.letterSpacing='5px';text(tag,540,279,24,690,gold,'700',18);x.letterSpacing='0px';
    const edge=Math.max(120,x.measureText(tag).width/2+22);
    for(const sign of [-1,1]){
      const a=540+sign*edge;
      const g=x.createLinearGradient(a,0,a+sign*112,0);
      g.addColorStop(0,'#deae72');g.addColorStop(1,'#deae7200');x.fillStyle=g;x.fillRect(a,270,sign*112,1);
    }
    const title=d.nome.replace(/^(?:notebook|pc)\s+/i,'') || 'Seu produto';
    const gap=title.indexOf(' ');
    const first=gap<0?title:title.slice(0,gap), rest=gap<0?'':title.slice(gap);
    let size=118;
    function measure(){
      x.font='550 '+size+'px GSMSerif';
      const left=x.measureText(first).width;
      x.font='italic 500 '+size+'px GSMSerif';
      return [left,x.measureText(rest).width];
    }
    x.letterSpacing='-2px';
    let [left,right]=measure();
    while(left+right>968 && size>43){size--;[left,right]=measure()}
    if(left+right>968)overflow=true;
    else{
      const y=382-(118-size)*.27;
      x.textAlign='left';x.fillStyle=gold;x.fillText(rest,540+(left-right)/2,y);
      x.font='550 '+size+'px GSMSerif';x.fillStyle=cream;x.fillText(first,540-(left+right)/2,y);
    }
    x.letterSpacing='0px';
    // Mesma foto da vitrine com transição para o fundo do Status.
    const layer=document.createElement('canvas');layer.width=1100;layer.height=825;
    const ctx=layer.getContext('2d');
    photo(ctx,1100,825);
    ctx.globalCompositeOperation='destination-in';
    for(const [w,h] of [[0,825],[1100,0]]){
      const g=ctx.createLinearGradient(0,0,w,h);
      const m=w ? .08 : .05;
      g.addColorStop(0,'transparent');g.addColorStop(m,'black');g.addColorStop(1-m,'black');g.addColorStop(1,'transparent');
      ctx.fillStyle=g;ctx.fillRect(0,0,1100,825);
    }
    x.drawImage(layer,-10,398);
    const rows=d.destaques.slice(0,3), width=968/Math.max(1,rows.length);
    rows.forEach((s,i)=>{
      const [key,main,sub]=VitrineFicha.spec(s);
      const start=56+width*i;
      if(i){x.fillStyle='#b58751aa';x.fillRect(start,1246,1.5,86)}
      icon(x,key,start+43,1289);
      const center=start+width/2+35;
      x.font='650 23px GSMSans';
      if(x.measureText(main).width<=width-96){
        text(main,center,sub?1281:1301,37,width-96,cream,'650');
        text(sub,center,1321,26,width-96,dim,'500',21);
      }else{
        const lines=split(main);
        text(lines[0],center,1266,29,width-96,cream,'650',20);
        text(lines[1],center,1299,29,width-96,cream,'650',20);
        text(sub,center,1330,24,width-96,dim,'500',20);
      }
    });
    const rule=x.createLinearGradient(69,0,1011,0);
    rule.addColorStop(0,'#c2985b00');rule.addColorStop(.5,'#c2985b');rule.addColorStop(1,'#c2985b00');
    x.fillStyle=rule;x.fillRect(69,1380,942,1.5);
    x.save();x.translate(540,1381);x.rotate(Math.PI/4);x.fillStyle=gold;x.fillRect(-5,-5,10,10);x.restore();
    const pay=VitrineFicha.payment(d.preco,d.pagamento);
    const metal=x.createLinearGradient(540,1450,540,1550);
    metal.addColorStop(0,'#ddb178');metal.addColorStop(.46,'#fff0c2');metal.addColorStop(1,'#dca764');
    if(d.preco){
      const digits=VitrineFicha.money(d.preco).slice(3);
      const center=pay.cash?505:595;
      x.letterSpacing='-3px';
      text(digits,center,1540,125,pay.cash?590:760,metal,'650',65,'GSMSerif');
      const half=x.measureText(digits).width/2;
      x.letterSpacing='0px';
      text('R$',center-half-64,1538,63,100,gold,'550',42,'GSMSerif');
      if(pay.cash)text('à vista',center+half+95,1538,55,169,'#f3d6a8','italic 500',38,'GSMSerif');
    }else text('Sob consulta',540,1540,104,910,metal,'600',46,'GSMSerif');
    x.font='650 25px GSMSans';
    if(!pay.total && x.measureText(pay.line).width>930){
      const lines=split(pay.line);
      lines.forEach((line,i)=>text(line,540,1608+45*i,32,930,cream,'600'));
    }else{
      text(pay.line,540,1610,36,930,cream,'650',25);
      text(pay.total,540,1659,26,930,dim,'500');
    }
    if(d.garantia)text('Garantia de '+d.garantia,540,1710,30,930,dim);
    x.restore();
    return overflow;
  }
  return {story,studio,wallpaper,ready};
})();

// Formatação compartilhada pelo Status e pela legenda. Nunca arredonda parcelas.
const VitrineFicha = (() => {
  const money = value => value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}).replace(/\s/g,' ');
  function payment(price, description) {
    const raw=description.trim();
    const fallback={cash:false,line:raw,total:''};
    if(!price) return fallback;
    const match=raw.match(/^(?:R\$\s*([\d.,]+)\s+)?[aà] vista(?:\s+ou\s+(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)(?: reais)? em (até )?(\d{1,2})x( no cartão)?)?\.?$/i);
    const parse=v=>Number(v.replaceAll('.','').replace(',','.'));
    if(!match || (match[1] && parse(match[1])!==price)) return fallback;
    if(!match[2]) return {cash:true,line:'',total:''};
    const total=parse(match[2]), count=Number(match[4]), cents=Math.round(total*100);
    if(!count || cents%count || total<price || total>9999999) return fallback;
    return {cash:true,line:'ou '+(match[3]?'até ':'')+count+'x de '+money(cents/count/100)+(match[5]||''),
      total:'Total parcelado de '+money(total)};
  }
  function spec(s) {
    const at=s.indexOf(':');
    const name=at>0?s.slice(0,at):'';
    const value=(name?s.slice(at+1):s).trim();
    const cpu=value.match(/^(?:processador\s+)?(.+?)\s*[·,\- ]+\s*(\d+\s*[ªaº]?\s*gera[cç][aã]o)$/i);
    if(cpu)return ['cpu',cpu[1].replace(/ de$/i,''),cpu[2]];
    const kind=s.match(/\b(SSD|HD|HDD|RAM|memória|DDR\d\w*)\b/i);
    const size=value.match(/\d+(?:[.,]\d+)?\s*(?:G|T)B/i);
    if(kind && size && !/\+/.test(s) && !/\d+\s*[GT]B.+\d+\s*[GT]B/i.test(s)){
      const memory=/^(ram|memória|ddr)/i.test(kind[0]);
      const extra=s.replace(size[0],'').replace(/\b(?:memória|armazenamento|RAM|SSD|HD|HDD|de)\b|:/ig,' ').replace(/\s+/g,' ').trim();
      return [memory?'ram':'disk',size[0].replace(/\s*([GT]B)/i,' $1').toUpperCase(),
        [memory?'RAM':kind[0].toUpperCase(),extra].filter(Boolean).join(' ')];
    }
    return ['cpu',value,name];
  }
  // Os 11 campos da ficha técnica do site. Só encaixa o que foi informado; o resto fica em branco.
  const CAMPOS={
    'Processador':/^(?:processador|cpu)\b|\b(?:core i[3579]|core ultra|ryzen|celeron|pentium|athlon|xeon)\b/i,
    'Memória RAM':/^(?:mem[oó]ria|ram)\b|\bDDR\d/i,
    'Armazenamento':/^(?:armazenamento|ssd|hd|hdd|nvme|disco)\b|\b(?:ssd|nvme|hdd?)\b/i,
    'Placa de vídeo':/^(?:placa de v[ií]deo|gpu|v[ií]deo)\b|\b(?:geforce|radeon|rtx|gtx)\b/i,
    'Tela':/^(?:tela|display|monitor)\b/i,
    'Sistema':/^(?:sistema|windows|linux)\b/i,
    'Bateria':/^bateria\b/i,
    'Conexões':/^(?:conex|portas?|entradas?|usb|hdmi|wi-?fi|bluetooth)/i,
    'Conservação':/^(?:conserva|marcas|est[eé]tica)/i,
    'Acessórios':/^(?:acess[oó]rio|inclus|itens inclusos|acompanha|carregador|mouse|teclado)/i,
    'Garantia':/^garantia\b/i
  };
  const CONDICOES=['Seminovo','Novo','Usado','Recondicionado'];
  function condicao(estado){
    const s=String(estado||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(/semi ?-?novo/.test(s))return 'Seminovo';
    if(/recondicion|refurb/.test(s))return 'Recondicionado';
    if(/\busad[oa]\b/.test(s))return 'Usado';
    if(/\bnov[oa]\b/.test(s))return 'Novo';
    return '';
  }
  // Prioridade: ficha separada pelo Codex, destaques revisados e, por fim, linhas "Chave: valor" da sua descrição.
  function site(d, brief='') {
    const ficha=Object.fromEntries(Object.keys(CAMPOS).map(k=>[k,''])), sobras=[];
    for(const k in ficha) if(typeof d.especificacoes?.[k]==='string') ficha[k]=d.especificacoes[k].trim().slice(0,140);
    if(d.garantia) ficha.Garantia=d.garantia;
    const encaixar=(linha,avisar)=>{
      const s=linha.trim(); if(!s)return;
      const campo=Object.keys(CAMPOS).find(k=>CAMPOS[k].test(s));
      if(!campo){if(avisar)sobras.push(s);return;}
      if(ficha[campo])return;
      const at=s.indexOf(':'), chave=at>0?s.slice(0,at).trim():'', valor=(at>0?s.slice(at+1):s).trim();
      // "SSD: 256 GB" vira "SSD 256 GB"; "Processador: Core i5" vira "Core i5".
      const manter=campo==='Armazenamento'&&/\b(?:ssd|hdd?|nvme)\b/i.test(chave)&&!/\b(?:ssd|hdd?|nvme)\b/i.test(valor);
      ficha[campo]=(manter?chave+' '+valor:valor).slice(0,140);
    };
    (d.destaques||[]).forEach(s=>encaixar(s,true));
    String(brief).split(/\r?\n/).filter(s=>/^[^:]{2,30}:\s*\S/.test(s.trim())).forEach(s=>encaixar(s,false));
    return {ficha,sobras,condicao:condicao(d.estado)};
  }
  return {payment,spec,money,site,CAMPOS:Object.keys(CAMPOS),CONDICOES};
})();
if(typeof module!=='undefined')module.exports=VitrineFicha;

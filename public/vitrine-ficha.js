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
  return {payment,spec,money};
})();
if(typeof module!=='undefined')module.exports=VitrineFicha;

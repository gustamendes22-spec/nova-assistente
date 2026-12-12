// A planilha permanece neste worker. A janela recebe só o resumo.
function resumoGSM(book, periodo, minimo) {
  function tabela(nome, campos) {
    const sheet = book.worksheets.find(s => s.name.toLowerCase() === nome);
    if (!sheet) return null;
    const keys = sheet.getRow(1).values.map(k => String(k).trim());
    if (sheet.actualRowCount && campos.some(k => !keys.includes(k))) throw Error('Colunas incompatíveis na aba ' + nome);
    const rows = [];
    sheet.eachRow((r, i) => {
      if (i > 1 && r.hasValues) rows.push(Object.fromEntries(keys.flatMap((k, j) => [[k, r.getCell(j).value]])));
    });
    return { keys, rows };
  }
  const os = tabela('os', ['Total','Status']);
  const receitas = os || tabela('receitas', ['Total','Data_Pagamento']);
  const despesas = tabela('despesas', ['Data','Valor']);
  const estoque = tabela('estoque', ['Item','Quantidade']);
  if (!receitas && !estoque) throw Error('Selecione o Excel do GSM com os, Receitas ou estoque.');
  const antigo = !!os && os.rows.length > 0 && !os.keys.includes('Pago');
  const avisos = new Set();
  function numero(x) {
    if (typeof x === 'number' && Number.isFinite(x)) return x;
    const s = String(x ?? '').trim().replace(/^R\$\s*/, '');
    if (/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(s)) return Number(s.replace(/\./g,'').replace(',','.'));
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    throw Error('Valor numérico ausente ou inválido. Confira totais, despesas e estoque.');
  }
  const pago = r => [true,1,'1','True','true','Sim'].includes(r.Pago);
  const pronto = 'Pronto / Retirada', entregue = 'Entregue / Finalizado';
  const pagas = os ? os.rows.filter(r => antigo ? r.Status === entregue : pago(r)) : receitas?.rows;
  function soma(rows, data, campo, filtro = periodo) {
    if (!rows) return null;
    let total = 0;
    for (const r of rows) {
      const d = r[data];
      const dia = d instanceof Date ? d.toISOString().slice(0,10) :
        String(d ?? '').slice(0,10).replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1');
      if (!/^\d{4}-\d\d-\d\d$/.test(dia) || !Number.isFinite(Date.parse(dia)) || new Date(dia).toISOString().slice(0,10) !== dia) {
        avisos.add('Há datas inválidas ou ausentes. Os filtros por data excluem esses registros.');
        if (filtro) continue;
      } else if (!dia.startsWith(filtro)) continue;
      total += Math.round(numero(r[campo])*100);
    }
    return total/100;
  }
  const entrada = soma(pagas, antigo ? 'Data_Entrada' : 'Data_Pagamento','Total');
  const saida = soma(despesas?.rows,'Data','Valor');
  const baixo = [];
  for (const r of estoque?.rows || []) {
    const n = numero(r.Quantidade), alvo = numero(r.Minimo ?? minimo);
    if (n <= alvo) baixo.push({ item: String(r.Item).slice(0,100), n, pedir: Math.ceil(alvo+1-n) });
  }
  baixo.sort((a,b) => a.n-b.n);
  const anterior = periodo.length === 7 ? new Date(Date.UTC(+periodo.slice(0,4), +periodo.slice(5)-2, 1)).toISOString().slice(0,7) : '';
  return { antigo, entrada, saida, baixo: estoque ? baixo : null,
    abertas: os?.rows.filter(r => ![entregue,'Cancelado','Cancelada'].includes(r.Status)).length,
    prontas: os?.rows.filter(r => r.Status === pronto).length,
    receber: os && !antigo ? os.rows.filter(r => !pago(r) && [pronto,entregue].includes(r.Status)).reduce((s,r) => s+Math.round(numero(r.Total)*100),0)/100 : null,
    anterior: anterior && receitas ? soma(pagas, antigo ? 'Data_Entrada' : 'Data_Pagamento','Total', anterior) : null, avisos: [...avisos] };
}
function vendasML(book){
  const chave=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  for(const plan of book.worksheets){
    for(let i=1;i<=Math.min(20,plan.rowCount);i++){
      const cab=plan.getRow(i).values.map(chave);
      const venda=cab.findIndex(x=>/^(ndavenda|ndevenda|nodavenda|nodevenda|numerodavenda|numerodevenda|venda|idvenda|idadavenda|iddavenda)$/.test(x));
      const status=cab.findIndex(x=>/^(estado|status|statusdavenda)$/.test(x));
      const total=cab.findIndex(x=>/^(totalbrl|total|totalr|totaldavenda|totaldavendabrl)$/.test(x));
      if(Math.min(venda,status,total)<1)continue;
      const unicos=new Map();
      let repetidas=0,invalidas=0;
      plan.eachRow((r,n)=>{
        if(n<=i)return;
        const id=r.getCell(venda).text.trim(),s=r.getCell(status).text.trim();
        if(!id||!s)return;
        if(unicos.has(id)){repetidas++;return;}
        const v=r.getCell(total).value;
        const bruto=String(v??'').replace(/R\$|\s/g,'');
        const valor=typeof v==='number'?v:bruto.includes(',')?Number(bruto.replace(/\./g,'').replace(',','.')):bruto?Number(bruto):NaN;
        if(!Number.isFinite(valor))invalidas++;
        unicos.set(id,{s,valor});
      });
      const grupos=new Map();
      for(const {s,valor} of unicos.values()){
        const g=grupos.get(s)||{estado:s.slice(0,100),n:0,centavos:0};
        g.n++;if(Number.isFinite(valor))g.centavos+=Math.round(valor*100);
        grupos.set(s,g);
      }
      return {vendas:unicos.size,repetidas,invalidas,grupos:[...grupos.values()]};
    }
  }
  throw Error('Colunas esperadas no relatório de vendas: Nº da venda, Estado e Total (BRL).');
}
if (typeof module !== 'undefined') { module.exports = resumoGSM; module.exports.vendasML = vendasML; }
else {
  importScripts('/gsm-excel.js');
  let book;
  onmessage = async ({data}) => {
    try {
      if (data.file) {
        book = new ExcelJS.Workbook();
        await book.xlsx.load(await data.file.arrayBuffer());
      }
      postMessage(data.ml ? vendasML(book) : resumoGSM(book,data.periodo,data.minimo));
    } catch (e) { postMessage({erro: /^(Colunas|Valor|Selecione)/.test(e.message) ? e.message : 'Planilha inválida ou protegida.'}); }
  };
}

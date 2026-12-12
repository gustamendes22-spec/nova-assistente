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
if (typeof module !== 'undefined') module.exports = resumoGSM;
else {
  importScripts('/gsm-excel.js');
  let book;
  onmessage = async ({data}) => {
    try {
      if (data.file) {
        book = new ExcelJS.Workbook();
        await book.xlsx.load(await data.file.arrayBuffer());
      }
      postMessage(resumoGSM(book,data.periodo,data.minimo));
    } catch (e) { postMessage({erro: /^(Colunas|Valor|Selecione)/.test(e.message) ? e.message : 'Planilha inválida ou protegida.'}); }
  };
}

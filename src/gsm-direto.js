'use strict';
// O caminho nunca vem de um pedido do modelo. O seletor autoriza uma leitura.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
function analisar(caminho, hoje = new Date()) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(caminho, { readOnly:true, allowExtension:false });
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN');
    const tabelas = db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(t=>t.name);
    if (!['os','despesas','estoque'].every(n=>tabelas.includes(n))) throw Error('Formato incompatível');
    const dia = hoje.getDate(), dias = new Date(hoje.getFullYear(),hoje.getMonth()+1,0).getDate();
    const data = (m,d) => new Date(hoje.getFullYear(),hoje.getMonth()+m,d).toLocaleDateString('sv-SE');
    const ini=data(0,1), fim=data(0,dia+1);
    const receita=(a,b)=>db.prepare('SELECT coalesce(sum(Total),0) r FROM os WHERE Pago=1 AND Data_Pagamento>=? AND Data_Pagamento<?').get(a,b).r;
    const atual=receita(ini,fim), anterior=receita(data(-1,1),ini);
    const despesas=db.prepare('SELECT coalesce(sum(Valor),0) v, max(Valor) maior FROM despesas WHERE Data>=? AND Data<?').get(ini,fim);
    const os=db.prepare(`SELECT count(*) prontas,coalesce(sum(CASE WHEN Pago=0 THEN Total ELSE 0 END),0) aberto FROM os WHERE Status='Pronto / Retirada'`).get();
    const estoque=db.prepare(`SELECT substr(e.Item,1,80) item,e.Quantidade saldo,e.Minimo minimo,e.Custo custo,e.Venda preco,
    coalesce(u.usos,0) usos
    FROM estoque e LEFT JOIN (SELECT Peca_Utilizada,count(*) usos FROM os WHERE Pago=1 AND Data_Pagamento>=? AND Data_Pagamento<? GROUP BY Peca_Utilizada) u ON u.Peca_Utilizada=e.Item ORDER BY e.Quantidade-e.Minimo LIMIT 500`).all(data(0,dia-29),fim);
    return {atual,anterior,despesas:despesas.v,maior:despesas.maior,projecao:atual*dias/dia,...os,estoque};
  } finally {db.close();}
}
if (!isMainThread && workerData?.gsm) {
  parentPort.postMessage(analisar(workerData.gsm));
}
async function gsm_consultar() {
  const {dialog}=require('electron');
  if (!dialog) throw Error('Abra pelo aplicativo da NOVA no Windows.');
  const r=await dialog.showOpenDialog({title:'Analisar banco GSM comercial em modo de leitura',properties:['openFile'],filters:[{name:'Banco GSM',extensions:['db','sqlite','sqlite3']}]});
  if (r.canceled) return {cancelado:true};
  if (require('./security').isLocked()) throw Error('NOVA bloqueada.');
  return new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:{gsm:r.filePaths[0]}});
    const timer=setTimeout(()=>w.terminate(),15000);
    const falhou=()=>reject(Error('Não foi possível ler o banco. Confira o formato GSM comercial ou use a exportação Excel.'));
    w.once('error',falhou);
    w.once('exit',()=>{clearTimeout(timer);falhou();});
    w.once('message',dados=>require('./security').isLocked()?falhou():resolve(dados));
  });
}
module.exports={analisar,gsm_consultar};

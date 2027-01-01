// NOVA — boleto em PDF: é boleto? vence quando? Só código, sem IA: a data sai da linha digitável (o número do boleto) ou da palavra "vencimento".
const B = require('./pessoal-base');
const data = (d, m, a) => { const s = `${a}-${B.pad(m)}-${B.pad(d)}`; return B.ehData(s) ? s : ''; };
function linha(t) { const m = String(t).match(/(?<!\d)\d{5}[.\s]?\d{5}\s*\d{5}[.\s]?\d{6}\s*\d{5}[.\s]?\d{6}\s*\d\s*(\d{14})(?!\d)/); return m ? m[1] : ''; }
const conta = t => /(?<!\d)8\d{10}[-\s]?\d(?:\s*\d{11}[-\s]?\d){3}(?!\d)/.test(t);   // água, luz, telefone: 4 blocos começando com 8
function vencimento(texto, hoje = B.dia()) {
  const t = String(texto || ''), l = linha(t), f = l ? +l.slice(0, 4) : 0;
  if (f >= 1000) { const a = B.somaDias('1997-10-07', f), b = B.somaDias(a, 9000); return Math.abs(B.diasEntre(hoje, a)) < Math.abs(B.diasEntre(hoje, b)) ? a : b; }   // o número recomeçou em 22/02/2025
  const n = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), m = n.match(/vencimento[^\d]{0,60}(\d{2})[/.-](\d{2})[/.-](\d{4}|\d{2})(?!\d)/i) || n.match(/\bvence(?: em)?[^\d]{0,20}(\d{2})[/.-](\d{2})[/.-](\d{4}|\d{2})(?!\d)/i);
  return m ? data(+m[1], +m[2], m[3].length === 2 ? '20' + m[3] : m[3]) : '';
}
function ehBoleto(texto, nome = '') { const t = B.norm(texto), n = B.norm(nome); return !!linha(texto) || conta(texto) || (/\bboleto\b/.test(t) && /vencimento/.test(t)) || (/\bboleto\b|\bfatura\b/.test(n) && (!t || /vencimento|vence em|valor/.test(t))); }
async function ler(p) { const texto = /\.pdf$/i.test(p) ? String((await require('./documentos').extrair(p)).texto || '').slice(0, 20000) : ''; const nome = require('path').basename(p); return { boleto: ehBoleto(texto, nome), vence: vencimento(texto), lido: texto.replace(/--- página \d+ ---/g, '').trim().length > 20 }; }
module.exports = { vencimento, ehBoleto, ler };

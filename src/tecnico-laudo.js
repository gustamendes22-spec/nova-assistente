// NOVA — LAUDO DO TÉCNICO: a folha com a marca da GSM que vai para o cliente. Sai do que o Técnico já guardou (causa, o que fez, teste antes e depois),
// sem IA: ele confere, completa o nome do cliente e gera o PDF. Também faz um laudo em branco, para serviço de bancada.
// O resultado do teste só aparece se o teste existiu; o que ninguém testou não é chamado de testado.
const fs = require('fs'), path = require('path'), B = require('./pessoal-base'), M = require('./montador');
const ARQ = 'tecnico-laudos', txt = (s, n = 200) => String(s == null ? '' : s).replace(/\r/g, '').trim().slice(0, n), linha = (s, n) => txt(s, n).replace(/\s+/g, ' ');
const SITUACOES = ['Resolvido', 'Em observação', 'Precisa trocar peça', 'Não resolvido'];
const dep = { tools: () => require('./tools'), pdf: h => M.paraPDF(h, { preferCSSPageSize: true }), telegram: (...a) => require('./telegram').sendDocument(...a), abrir: f => { try { const e = require('electron'); if (e && e.shell) e.shell.openPath(f); } catch (_) {} }, agora: () => new Date() };
const dados = () => { const d = B.ler(ARQ, {}); return { n: +d.n || 0, garantia: d.garantia == null ? '' : d.garantia, laudos: d.laudos && typeof d.laudos === 'object' ? d.laudos : {} }; };
const loja = () => { const c = M.dados().config; return { nome: c.loja, contato: c.contato || '' }; };

// uma linha de teste em português de cliente; '' quando não houve teste de verdade
const prova = q => q && q.passou !== null && q.passou !== undefined ? (q.passou ? 'Funcionou' : 'O defeito apareceu') + (q.viu ? '. ' + linha(q.viu, 260) : '') : '';
function doRegistro(r) {
  const l = r.laudo || {}, t = l.teste || {}, feito = (r.feito || []).map(x => linha(x, 200)).filter(Boolean);
  return { pedido: txt(r.pedido, 600), aparelho: linha(r.pc, 90), causa: txt([r.causa && txt(r.causa, 400).replace(/\.+$/, '') + '.', l.explica].filter(Boolean).join(' '), 1300), feito: feito.join('\n'),
    teste: linha(t.titulo, 160), antes: prova(t.antes), depois: prova(t.depois), resultado: txt(l.resultado, 900),
    situacao: l.peca || r.como === 'é peça' ? SITUACOES[2] : r.como === 'em observação' ? SITUACOES[1] : r.como === 'resolvido' ? SITUACOES[0] : SITUACOES[3], quando: r.quando };
}
const VAZIO = { cliente: '', aparelho: '', pedido: '', causa: '', feito: '', teste: '', antes: '', depois: '', resultado: '', recomenda: '', situacao: SITUACOES[0], garantia: '', valor: '' };
const LIM = { cliente: 80, aparelho: 90, pedido: 600, causa: 1300, feito: 1600, teste: 160, antes: 300, depois: 300, resultado: 900, recomenda: 600, garantia: 80, valor: 40 };
function limpo(a, base) { const d = { ...VAZIO, ...base }; for (const k in LIM) if (a && a[k] != null) d[k] = ['pedido', 'causa', 'feito', 'resultado', 'recomenda'].includes(k) ? txt(a[k], LIM[k]) : linha(a[k], LIM[k]); if (a && SITUACOES.includes(a.situacao)) d.situacao = a.situacao; return d; }

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const data = d => new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
function folha(d, L = loja()) {
  const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f)).toString('base64'), par = t => txt(t, 2000).split(/\n+/).map(x => `<p>${esc(x)}</p>`).join('');
  const parte = (t, h) => (h ? `<section><h2>${t}</h2><div>${h}</div></section>` : ''), feito = txt(d.feito, 1600).split(/\n+/).map(x => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  const dl = [['Cliente', d.cliente], ['Aparelho', d.aparelho], ['Data', data(d.quando || dep.agora())]].filter(x => x[1]);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Laudo técnico</title><style>@font-face{font-family:M;src:url(data:font/woff2;base64,${pub('gsm-fonts/manrope.woff2')});font-weight:200 800}
@page{size:A4;margin:0 0 14mm}@page:first{margin:0 0 14mm}*{box-sizing:border-box}body{margin:0;font:400 11pt/1.5 M,"Segoe UI",sans-serif;color:#161616;-webkit-print-color-adjust:exact;overflow-wrap:anywhere}p{margin:0 0 1.5mm}
header{background:#0b0b0b;color:#e8d3b0;padding:11mm 18mm;display:flex;justify-content:space-between;align-items:center;font-size:10.5pt;text-align:right}header img{height:13mm}header b{font-size:17pt;font-weight:600}
main{padding:12mm 18mm 8mm}h1{font-size:23pt;line-height:1.15;font-weight:600;margin:0}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm;margin-bottom:7mm}.sit{flex:none;border:.5mm solid #161616;padding:1.6mm 4mm;font-weight:700;font-size:11pt;margin-top:1.5mm}.sit.ok{background:#161616;color:#fff}
dl{display:grid;grid-template-columns:32mm 1fr;margin:0 0 7mm;border-top:.3mm solid #dcdcdc}dt,dd{margin:0;padding:2.2mm 0;border-bottom:.3mm solid #dcdcdc}dt{color:#5c5c5c}
section{display:grid;grid-template-columns:32mm 1fr;margin:0 0 5.5mm}h2{font-size:11pt;font-weight:700;margin:0;padding-right:5mm;line-height:1.5;break-after:avoid}ul{margin:0;padding-left:4.5mm}li{margin:0 0 1.2mm;break-inside:avoid}p{break-inside:avoid}.par{display:grid;grid-template-columns:18mm 1fr;gap:1mm 0}.par span{color:#5c5c5c}
.fim{border-top:.6mm solid #161616;padding-top:4.5mm;margin-top:3mm;display:flex;justify-content:space-between;gap:10mm;align-items:baseline;break-inside:avoid}.fim b{font-size:17pt;font-weight:600;white-space:nowrap}.ass{margin-top:17mm;width:78mm;border-top:.3mm solid #161616;padding-top:1.6mm;font-size:10pt;color:#3a3a3a;break-inside:avoid}
</style></head><body><header>${/\bGSM\b/i.test(L.nome) ? `<img src="data:image/svg+xml;base64,${pub('gsm-marca.svg')}" alt="">` : `<b>${esc(L.nome)}</b>`}<span>${d.numero ? `Laudo ${esc(d.numero)}` : ''}${L.contato ? `${d.numero ? '<br>' : ''}${esc(L.contato)}` : ''}</span></header>
<main><div class="top"><h1>Laudo técnico</h1><span class="sit ${d.situacao === SITUACOES[0] ? 'ok' : ''}">${esc(d.situacao)}</span></div><dl>${dl.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
${parte('Problema relatado', d.pedido && par(d.pedido))}${parte('O que foi encontrado', d.causa && par(d.causa))}${parte('O que foi feito', feito.length ? (feito.length > 1 ? `<ul>${feito.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : par(feito[0])) : '')}
${parte('Teste', d.antes || d.depois ? `${d.teste ? `<p>${esc(d.teste)}</p>` : ''}<div class="par">${d.antes ? `<span>Antes</span><div>${esc(d.antes)}</div>` : ''}${d.depois ? `<span>Depois</span><div>${esc(d.depois)}</div>` : ''}</div>` : '')}${parte('Resultado', d.resultado && par(d.resultado))}${parte('Recomendação', d.recomenda && par(d.recomenda))}
${d.garantia || d.valor ? `<div class="fim"><span>${d.garantia ? `Garantia do serviço: ${esc(d.garantia)}` : 'Valor do serviço'}</span>${d.valor ? `<b>${esc(d.valor)}</b>` : ''}</div>` : ''}<div class="ass">${esc(L.nome)}<br>Responsável técnico</div></main></body></html>`;
}
function mensagem(d, L = loja()) {
  const feito = txt(d.feito, 1600).split(/\n+/).filter(Boolean);
  return [`*Laudo técnico${d.numero ? ' ' + d.numero : ''}*`, [d.cliente, d.aparelho].filter(Boolean).join(', '), '', `*${d.situacao}*`, d.causa, feito.length ? '\nO que foi feito:\n' + feito.map(x => '• ' + x.replace(/^[-•*]\s*/, '')).join('\n') : '', d.depois ? '\nTeste depois do serviço: ' + d.depois : '', d.recomenda ? '\nRecomendação: ' + d.recomenda : '', d.garantia ? '\nGarantia do serviço: ' + d.garantia : '', '', [L.nome, L.contato].filter(Boolean).join('\n')].filter((x, i, l) => x || l[i - 1]).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- ferramentas ---------- */
const doId = id => { if (!id) return null; const r = B.ler('tecnico', []).find(x => x.id === id); if (!r) throw new Error('Esse serviço não está mais na lista.'); return r; };
async function tecnico_laudo({ registro = '', dados: a, html = true } = {}) {   // abre (com o que já foi escrito) ou só desenha o que está na tela
  const d = dados(), r = doId(registro), g = registro && d.laudos[registro], f = limpo(a, { garantia: d.garantia, ...(r ? doRegistro(r) : {}), ...(a ? {} : g || {}) });
  if (r) f.quando = r.quando; if (g) f.numero = g.numero; return { dados: f, situacoes: SITUACOES, loja: loja(), numero: f.numero || '', mensagem: mensagem(f), ...(html ? { html: folha(f) } : {}) };
}
async function tecnico_laudo_pdf({ registro = '', dados: a, contato, telegram = false } = {}) {
  if (contato != null && linha(contato, 80) !== loja().contato) await M.TOOLS.montador_mudar_loja({ contato });
  const { dados: f } = await tecnico_laudo({ registro, dados: a, html: false }); if (!f.causa && !f.feito && !f.resultado) throw new Error('Escreva o que foi encontrado ou o que foi feito.');
  const d = dados(), hoje = dep.agora(), k = registro || 'b' + hoje.getTime().toString(36) + Math.random().toString(36).slice(2, 5); if (!f.numero) f.numero = `${hoje.getFullYear()}-${String(d.n + 1).padStart(4, '0')}`;
  const buf = await dep.pdf(folha(f)), base = ['Laudo ' + f.numero, f.cliente || f.aparelho].filter(Boolean).join(' - ').replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  if (!d.laudos[k] || !d.laudos[k].numero) d.n++; d.garantia = f.garantia; d.laudos[k] = { ...f, feitoEm: hoje.toISOString() }; const ks = Object.keys(d.laudos); while (ks.length > 200) delete d.laudos[ks.shift()]; 
  const dir = path.join(dep.tools().knownFolders().documentos, 'NOVA Laudos'); fs.mkdirSync(dir, { recursive: true }); const arq = M.arquivoLivre(dir, base); fs.writeFileSync(arq, buf); B.gravar(ARQ, d);
  if (telegram) await dep.telegram(buf, base + '.pdf', 'application/pdf', mensagem(f).replace(/\*/g, '')); else dep.abrir(arq);
  return { arquivo: arq, nome: path.basename(arq), numero: f.numero, registro: k, enviado: !!telegram };
}
module.exports = { TOOLS: { tecnico_laudo, tecnico_laudo_pdf }, _t: { dep, folha, mensagem, doRegistro, limpo, SITUACOES } };

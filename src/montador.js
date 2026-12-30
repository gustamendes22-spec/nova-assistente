// NOVA — MONTAR PC PARA CLIENTE: as montagens que o pesquisador acha (src/pesquisador.js) viram opções lado a lado, com a margem dele,
// e a escolhida vira um orçamento pronto para mandar. O CÓDIGO confere o encaixe e faz todas as contas; aqui não entra IA nenhuma.
// O orçamento do cliente nunca mostra custo, loja nem margem. Fica tudo em pessoal/montagens.json, só no PC.
const fs = require('fs'), path = require('path');
const tools = require('./tools');
const B = require('./pessoal-base');
const { norm, brl, txt, novoId } = B;
const P = () => require('./pesquisador').pecas;

const ARQ = 'montagens', GUARDA = 25;
const PADRAO = { margem: 0, mao: 0, validade: 3, inclui: 'Montagem e testes inclusos.', loja: 'GSM Assistência Técnica', contato: '' };
const USOS = { jogos: 'PC gamer', trabalho: 'PC para trabalho e estudo', edicao: 'PC para edição e 3D' };
const dados = () => { const d = B.ler(ARQ, { config: {}, projetos: [] }); if (!Array.isArray(d.projetos)) d.projetos = []; d.config = { ...PADRAO, ...(d.config || {}) }; return d; };
const gravar = d => { d.projetos = d.projetos.slice(0, GUARDA); B.gravar(ARQ, d); };
const cent = n => Math.round((+n || 0) * 100) / 100;
let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let dep = { pesquisar: a => require('./pesquisador').TOOLS.pesquisa_lista(a), telegram: (...a) => require('./telegram').sendDocument(...a), docs: () => tools.knownFolders().documentos, pdf: paraPDF, abrirArquivo: f => electron && electron.shell && electron.shell.openPath(f) };
let espera = null;   // o que ele escreveu no formulário, até a pesquisa das peças terminar

/* ---------- encaixe: o que dá para garantir pelo nome da peça, e o que falta conferir ---------- */
const parte = (esc, re) => esc.find(x => x && re.test(norm(x.parte)));
// true/false quando o nome diz se o processador tem vídeo integrado; null se não dá para saber
function temVideo(t) {
  t = norm(t); const r = t.match(/ryzen\s*(?:ai\s*)?\d\s*(?:pro\s*)?(\d{4})\s*([a-z0-9]*)/);
  if (r) { if (/^g/.test(r[2])) return true; if (/^f/.test(r[2]) || /^(7500|8400|8700)$/.test(r[1]) && !/^g/.test(r[2])) return false; return /^[79]/.test(r[1]) && /^(x|x3d|xt)?$/.test(r[2]); }
  const i = t.match(/(?:\bi[3579][\s-]*\d{4,5}|core\s*ultra\s*\d\s*\d{3})\s*([a-z]*)/); return i ? !/f/.test(i[1]) : null;
}
// modelos vendidos sem cooler na caixa (os "X" da AMD, menos o 5600X, e os "K" da Intel)
const semCooler = t => { t = norm(t); return /ryzen\s*\d\s*\d{4}\s*x/.test(t) && !/5600\s*x(?!3)/.test(t) || /(i[3579][\s-]*\d{4,5}|ultra\s*\d\s*\d{3})\s*k/.test(t) || /\b(oem|tray)\b/.test(t); };
const formato = t => { t = norm(t); return /mini\s*-?\s*itx/.test(t) ? 1 : /\bm\s?atx\b|\bmatx\b|micro\s*-?\s*atx/.test(t) ? 2 : /\be\s?-?atx\b|\batx\b/.test(t) ? 3 : 0; };
function conferir(esc) {
  const { soqueteCPU, soquetePlaca, ddr, wattsDe, fontePara } = P(), l = [], diz = (ok, t) => l.push({ ok, t });
  const cpu = parte(esc, /process|cpu/), mb = parte(esc, /mae\b|mobo/), ram = parte(esc, /memoria|\bram\b/), gpu = parte(esc, /video|gpu|grafica/), psu = parte(esc, /fonte|psu/), gab = parte(esc, /gabinete/), usa = x => x && x.produto;
  if (usa(cpu) && usa(mb)) { const a = soqueteCPU(cpu.produto), b = soquetePlaca(mb.produto); diz(a && b ? a === b : null, a && b ? (a === b ? `Processador e placa-mãe são ${a}` : `O processador é ${a} e a placa-mãe é ${b}: não encaixa`) : 'Confira no anúncio se o processador e a placa-mãe têm o mesmo soquete'); }
  if (usa(mb) && usa(ram)) { const s = soquetePlaca(mb.produto), a = ddr(mb.produto) || (/AM5|LGA1851/.test(s) ? 'DDR5' : s === 'AM4' ? 'DDR4' : ''), b = ddr(ram.produto); diz(a && b ? a === b : null, a && b ? (a === b ? `Placa-mãe e memória são ${a}` : `A placa-mãe usa ${a} e a memória é ${b}: não encaixa`) : 'Confira no anúncio se a placa-mãe aceita essa memória'); }
  if (usa(psu)) { const w = wattsDe(psu.produto), q = usa(gpu) ? fontePara(gpu.produto) : 300; diz(w ? w >= q : null, w ? (w >= q ? `Fonte de ${w} W dá conta${usa(gpu) ? ' da placa de vídeo' : ''}` : `Fonte de ${w} W é fraca: use uma de ${q} W ou mais`) : 'O anúncio não diz a potência da fonte'); }
  if (usa(cpu) && !usa(gpu)) { const v = temVideo(cpu.produto); diz(v, v ? 'O processador tem vídeo integrado' : v === false ? 'Sem placa de vídeo e sem vídeo integrado: não vai dar imagem' : 'Confira se o processador tem vídeo integrado'); }
  if (usa(mb) && usa(gab)) { const a = formato(mb.produto), b = formato(gab.produto); if (a && b && a > b) diz(false, 'A placa-mãe é maior do que o gabinete aceita'); }
  if (usa(cpu) && semCooler(cpu.produto) && !parte(esc, /cooler/)) diz(null, 'Esse processador costuma vir sem cooler: some um no preço');
  return l;
}

/* ---------- contas ---------- */
// "Processador AMD Ryzen 5 5600" na linha do processador vira "AMD Ryzen 5 5600" (o nome completo continua guardado, é ele que confere o encaixe)
function curto(k, n) { const p = norm(k).replace(/[^a-z0-9]+/g, '[^a-z0-9]*'), t = String(n || ''), m = norm(t).match(new RegExp('^' + (p === 'memoria[^a-z0-9]*ram' ? 'memoria([^a-z0-9]*ram)?' : p) + '([^a-z0-9]*gamer)?[^a-z0-9]+')); const r = m && t.length === norm(t).length ? t.slice(m[0].length).trim() : ''; return r.length > 5 && !/^ssd$/i.test(k) ? r[0].toUpperCase() + r.slice(1) : t; }
const itens = (p, m) => Object.keys(p.opcoes).map(k => { const i = m.escolha[k], o = i >= 0 ? p.opcoes[k][i] : null; return { parte: k, i, ...(o || { produto: '', preco: 0, loja: '', fonte: '' }), curto: o ? curto(k, o.produto) : '' }; });
function contas(p, m) {
  const esc = itens(p, m), custo = cent(esc.reduce((s, x) => s + (x.preco || 0), 0)), sugerido = cent(custo * (1 + p.margem / 100) + p.mao), cliente = m.preco > 0 ? m.preco : sugerido;
  const enc = conferir(esc); return { nome: m.nome, esc, custo, sugerido, cliente, fixo: m.preco > 0, sobra: cent(cliente - custo), acima: p.teto ? Math.max(0, cent(cliente - p.teto)) : 0, enc, encaixa: !enc.some(x => x.ok === false) };
}
function publico(p, d = dados()) {
  const ops = p.montagens.map(m => contas(p, m));
  return { id: p.id, nome: p.nome, criado: p.criado, pedido: p.pedido, uso: p.uso, teto: p.teto, margem: p.margem, mao: p.mao, cliente: p.cliente || '', inclui: p.inclui, validade: p.validade, contato: d.config.contato, loja: d.config.loja, escolhida: p.escolhida, partes: Object.keys(p.opcoes),
    opcoes: Object.fromEntries(Object.entries(p.opcoes).map(([k, l]) => [k, l.map(o => ({ produto: o.produto, preco: o.preco, loja: o.loja, fonte: o.fonte }))])), montagens: ops };
}
const achar = (d, id) => { const p = id ? d.projetos.find(x => x.id === id) : d.projetos[0]; if (!p) throw new Error(id ? 'Não achei esse orçamento.' : 'Nenhum PC montado ainda.'); return p; };
const qual = (p, m) => { const i = Number(m); if (!Number.isInteger(i) || !p.montagens[i]) throw new Error('Qual das opções?'); return i; };
const valor = (v, nome, max) => { if (v === '' || v == null) return 0; const n = typeof v === 'number' ? v : /\d/.test(v) ? B.dinheiro(v) : null; if (n == null || !(n >= 0) || n > max) throw new Error(`${nome}: digite um número entre 0 e ${max.toLocaleString('pt-BR')}.`); return cent(n); };

/* ---------- chega do pesquisador ---------- */
const nomeCliente = t => (String(t || '').match(/\b(?:cliente|para o|para a|pro|pra)\s+(?:cliente\s+)?(\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)?)/u) || [])[1] || '';
function guardar({ job, pedido = '', orcamento, montagens, opcoes, lista, uso } = {}) {
  if (!Array.isArray(montagens) || !montagens.length || !opcoes) return null;
  const d = dados(), f = espera && espera.job === job ? espera : null; espera = null;
  const ops = Object.fromEntries(Object.entries(opcoes).map(([k, l]) => [k, l.map(o => ({ produto: txt(o.produto, 160), preco: cent(o.preco), loja: txt(o.loja, 60), fonte: /^https:\/\//.test(o.fonte || '') ? String(o.fonte).slice(0, 1500) : '' }))]));
  const u = (f && f.uso) || uso || 'jogos', cliente = f ? f.cliente : nomeCliente(pedido).replace(/^(PC|Pc|Windows|Jogos?)$/, '');
  const p = { id: novoId(), criado: new Date().toISOString(), nome: USOS[u] || USOS.jogos, uso: u, pedido: txt(pedido, 300), teto: f ? f.teto : orcamento || 0, margem: f ? f.margem : d.config.margem, mao: f ? f.mao : d.config.mao, cliente, inclui: d.config.inclui, validade: d.config.validade, escolhida: null, lista: lista || '', opcoes: ops,
    montagens: montagens.map(m => ({ nome: txt(m.nome, 60), preco: 0, escolha: Object.fromEntries(Object.keys(ops).map(k => { const x = m.esc.find(e => e.parte === k); return [k, x ? ops[k].findIndex(o => o.produto === txt(x.produto, 160) && o.preco === cent(x.preco)) : -1]; })) })) };
  d.projetos.unshift(p); gravar(d); return p.id;
}

/* ---------- o orçamento do cliente ---------- */
const dataBr = d => d.toLocaleDateString('pt-BR');
function orcamento(p, i, d, hoje = new Date()) {
  const c = contas(p, p.montagens[i]), ate = new Date(hoje); ate.setDate(ate.getDate() + (p.validade || 3));
  const pecas = c.esc.filter(x => x.produto).map(x => ({ parte: x.parte, produto: x.curto })), ja = c.esc.filter(x => !x.produto).map(x => x.parte);
  const texto = [`*Orçamento: ${p.nome}*`, p.cliente ? 'Para: ' + p.cliente : '', '', ...pecas.map(x => `• ${x.parte}: ${x.produto}`), ja.length ? `\nNão inclui: ${ja.join(', ').toLowerCase().replace('memória ram', 'memória RAM').replace('ssd', 'SSD')}.` : '', p.inclui ? '\n' + p.inclui : '', '', `*Total: ${brl(c.cliente)}*`, `Válido até ${dataBr(ate)}, enquanto as peças tiverem estoque.`, '', [d.config.loja, d.config.contato].filter(Boolean).join('\n')].filter((x, k, l) => x !== '' || l[k - 1] !== '').join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { ...c, pecas, ja, texto, ate: dataBr(ate), hoje: dataBr(hoje) };
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function folha(p, o, d) {
  const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f)), gsm = /\bGSM\b/i.test(d.config.loja);
  const marca = gsm ? `<img src="data:image/svg+xml;base64,${pub('gsm-marca.svg').toString('base64')}" alt="">` : `<b>${esc(d.config.loja)}</b>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Orçamento</title><style>@font-face{font-family:M;src:url(data:font/woff2;base64,${pub('gsm-fonts/manrope.woff2').toString('base64')});font-weight:200 800}
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:400 11.5pt/1.5 M,"Segoe UI",sans-serif;color:#161616;-webkit-print-color-adjust:exact}
header{background:#0b0b0b;color:#e8d3b0;padding:13mm 18mm;display:flex;justify-content:space-between;align-items:center;font-size:10.5pt}header img{height:13mm}header b{font-size:17pt;font-weight:600}
main{padding:14mm 18mm 34mm}h1{font-size:23pt;line-height:1.15;font-weight:600;margin:0 0 2mm}.q{color:#5c5c5c;margin:0 0 9mm}table{width:100%;border-collapse:collapse}td{padding:3mm 0;border-bottom:.3mm solid #dcdcdc;vertical-align:top;line-height:1.4}td:first-child{width:38mm;color:#5c5c5c;padding-right:5mm}tr{break-inside:avoid}
.n{margin:6mm 0 0;color:#3a3a3a}.t{display:flex;justify-content:space-between;align-items:baseline;margin-top:10mm;padding-top:5mm;border-top:.6mm solid #161616;break-inside:avoid}.t b{font-size:25pt;font-weight:600;font-variant-numeric:tabular-nums}
.v{color:#5c5c5c;font-size:10pt;margin-top:2mm}</style></head><body><header>${marca}<span>${esc(d.config.contato)}</span></header><main><h1>Orçamento: ${esc(p.nome)}</h1><p class="q">${p.cliente ? 'Para ' + esc(p.cliente) + ', ' : ''}${esc(o.hoje)}</p>
<table>${o.pecas.map(x => `<tr><td>${esc(x.parte)}</td><td>${esc(x.produto)}</td></tr>`).join('')}</table>${o.ja.length ? `<p class="n">Não inclui: ${esc(o.ja.join(', '))}.</p>` : ''}${p.inclui ? `<p class="n">${esc(p.inclui)}</p>` : ''}
<div class="t"><span>Total</span><b>${esc(brl(o.cliente))}</b></div><p class="v">Válido até ${esc(o.ate)}, enquanto as peças tiverem estoque.</p></main></body></html>`;
}
async function paraPDF(html, op = {}) {
  if (!electron || !electron.BrowserWindow) throw new Error('Criar PDF só funciona dentro do app.');
  const w = new electron.BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } }), tmp = path.join(require('os').tmpdir(), 'nova-orcamento-' + novoId() + '.html');
  try { fs.writeFileSync(tmp, html); await w.loadFile(tmp); return await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' }, ...op }); }
  finally { w.destroy(); try { fs.unlinkSync(tmp); } catch (_) {} }
}
// nunca escreve por cima: "Orçamento PC - Ana (2).pdf"
function arquivoLivre(dir, base) { let f = path.join(dir, base + '.pdf'); for (let k = 2; fs.existsSync(f); k++) f = path.join(dir, `${base} (${k}).pdf`); return f; }

/* ---------- ferramentas ---------- */
async function montador_ver({ id } = {}) {
  const d = dados(); if (!d.projetos.length) return { vazio: true, config: d.config, lista: [] };
  return { projeto: publico(achar(d, id), d), config: d.config, lista: d.projetos.map(p => ({ id: p.id, nome: p.nome, cliente: p.cliente || '', teto: p.teto, criado: p.criado })) };
}
// as outras opções de uma peça, já dizendo o que não encaixa no resto da montagem
async function montador_trocas({ id, montagem, parte: k } = {}) {
  const p = achar(dados(), id), m = p.montagens[qual(p, montagem)], l = p.opcoes[k]; if (!l) throw new Error('Essa peça não faz parte da montagem.');
  const agora = contas(p, m), antes = new Set(agora.enc.filter(x => x.ok === false).map(x => x.t)), hoje = agora.esc.find(x => x.parte === k);
  const pecas = l.map((o, i) => { const c = contas(p, { ...m, preco: 0, escolha: { ...m.escolha, [k]: i } }), ruim = c.enc.find(x => x.ok === false && !antes.has(x.t)); return { i, produto: curto(k, o.produto), preco: o.preco, loja: o.loja, fonte: o.fonte, dif: cent(o.preco - hoje.preco), problema: ruim ? ruim.t : '' }; });
  return { parte: k, opcao: m.nome, atual: m.escolha[k], pecas: pecas.sort((a, b) => a.preco - b.preco) };
}
async function montador_novo({ uso = 'jogos', teto, margem, mao, cliente } = {}) {
  if (!USOS[uso]) throw new Error('Para que é o PC: jogos, trabalho ou edição?');
  const t = valor(teto, 'Teto do cliente', 100000), g = valor(margem, 'Margem', 200), m = valor(mao, 'Mão de obra', 20000); if (t < 800) throw new Error('Diga até quanto o cliente quer gastar (a partir de R$ 800).');
  const pecas = Math.floor((t - m) / (1 + g / 100)); if (pecas < 600) throw new Error(`Com essa margem e a mão de obra, sobram só ${brl(Math.max(0, pecas))} para as peças.`);
  const d = dados(); d.config.margem = g; d.config.mao = m; gravar(d);
  const frase = { jogos: 'PC gamer', trabalho: 'PC para trabalho e estudo', edicao: 'PC para edição de vídeo e 3D' }[uso];
  const r = await dep.pesquisar({ pedido: `monta 3 configurações de ${frase} até ${pecas} reais` }); if (r.ocupado) throw new Error(r.aviso || 'Já tem uma pesquisa em andamento. Espere ela terminar.');
  espera = { job: r.id, uso, teto: t, margem: g, mao: m, cliente: txt(cliente, 60) }; return { comecou: true, pesquisa: r.id, pecas_ate: pecas };
}
async function montador_mudar({ id, montagem, parte: k, op, peca, preco, margem, mao, teto, cliente, inclui, validade, contato, loja, escolhida } = {}) {
  const d = dados(), p = achar(d, id), zera = () => { for (const m of p.montagens) m.preco = 0; };
  if (k != null) {
    const m = p.montagens[qual(p, montagem)], l = p.opcoes[k]; if (!l) throw new Error('Essa peça não faz parte da montagem.');
    if (peca) { const n = txt(peca.produto, 160), v = valor(peca.preco, 'Preço da peça', 100000); if (!n || !v) throw new Error('Escreva o nome e o preço da peça.'); l.push({ produto: n, preco: v, loja: 'sua peça', fonte: '' }); m.escolha[k] = l.length - 1; }
    else { const i = Number(op); if (!Number.isInteger(i) || i < -1 || i >= l.length) throw new Error('Não achei essa peça.'); m.escolha[k] = i; }
    m.preco = 0;
  }
  if (preco !== undefined) p.montagens[qual(p, montagem)].preco = valor(preco, 'Preço para o cliente', 1000000);
  if (margem !== undefined) { p.margem = d.config.margem = valor(margem, 'Margem', 200); zera(); }
  if (mao !== undefined) { p.mao = d.config.mao = valor(mao, 'Mão de obra', 20000); zera(); }
  if (teto !== undefined) p.teto = valor(teto, 'Teto do cliente', 100000);
  if (cliente !== undefined) p.cliente = txt(cliente, 60);
  if (inclui !== undefined) p.inclui = d.config.inclui = txt(inclui, 300);
  if (validade !== undefined) p.validade = d.config.validade = Math.max(1, Math.min(60, Math.round(+validade) || 3));
  if (contato !== undefined) d.config.contato = txt(contato, 80);
  if (loja !== undefined) d.config.loja = txt(loja, 60) || PADRAO.loja;
  if (escolhida !== undefined) p.escolhida = escolhida === null ? null : qual(p, escolhida);
  gravar(d); return { projeto: publico(p, d), ...(p.escolhida != null ? { texto: orcamento(p, p.escolhida, d).texto } : {}) };
}
async function montador_orcamento({ id, montagem, pdf = false, telegram = false } = {}) {
  const d = dados(), p = achar(d, id), i = qual(p, montagem ?? p.escolhida), o = orcamento(p, i, d); if (!o.pecas.length) throw new Error('Essa opção ficou sem nenhuma peça.');
  if (!pdf && !telegram) return { texto: o.texto, total: o.cliente };
  if (!o.encaixa) throw new Error('Não faço o orçamento com peça que não encaixa: ' + o.enc.find(x => x.ok === false).t + '.');
  const buf = await dep.pdf(folha(p, o, d)), base = 'Orçamento PC' + (p.cliente ? ' - ' + p.cliente.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() : '') + ' - ' + o.hoje.replace(/\//g, '-');
  if (telegram) { await dep.telegram(buf, base + '.pdf', 'application/pdf', o.texto.replace(/\*/g, '')); return { enviado: true }; }
  const dir = path.join(dep.docs(), 'NOVA Orçamentos'); fs.mkdirSync(dir, { recursive: true }); const f = arquivoLivre(dir, base); fs.writeFileSync(f, buf); dep.abrirArquivo(f); return { arquivo: f };
}
// nome da loja e contato valem para o orçamento e para o laudo do Técnico
async function montador_mudar_loja({ contato } = {}) { const d = dados(); if (contato != null) d.config.contato = txt(contato, 80); gravar(d); return { contato: d.config.contato }; }
async function montador_abrir({ id, novo } = {}) { const ok = require('./navegador').abrirMontador(id || '', novo); if (!ok) throw new Error('A tela Montar PC só abre no computador.'); return { aberto: true }; }
module.exports = { TOOLS: { montador_abrir, montador_mudar_loja, montador_ver, montador_trocas, montador_novo, montador_mudar, montador_orcamento }, guardar, temVideo, paraPDF, arquivoLivre, dados, _t: { conferir, contas, orcamento, folha, semCooler, formato, curto, dados, nomeCliente, setDep: o => { dep = { ...dep, ...o }; } } };

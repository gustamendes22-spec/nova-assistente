/* NOVA — LISTAS (feitas navegando na internet).
   A IA cria a lista com as colunas do pedido, navega (modo navegador) e vai adicionando as linhas enquanto acha,
   cada uma com a página de onde veio. Repetidas são juntadas pela 1ª coluna (ou pela coluna-chave).
   Atualizar: a NOVA marca o início, a IA navega de novo e adiciona; no fim ela compara com o que havia:
   novo, sumiu (ex.: esgotou), preço baixou/subiu. Resumo no histórico e, se você quiser, no Telegram.
   Agenda ("todo dia 08:00"): vira um especialista da NOVA que roda a atualização no horário (mesma agenda de sempre).
   Dados: <userData>/pessoal/listas.json (gravação segura com .bak). Excel: Documentos\NOVA Listas (nunca sobrescreve). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const B = require('./pessoal-base');

function pastaDocs() { try { const d = require('./tools').knownFolders().documentos; if (d) return d; } catch (_) {} return path.join(require('os').homedir(), 'Documents'); }
let dep = {
  telegram: t => require('./telegram').TOOLS.telegram_enviar({ texto: t }),
  habilidades: () => require('./habilidades').TOOLS,
  especialistas: () => require('./especialistas').TOOLS,
  pastaDocs,
};
const ARQ = 'listas';
// A reserva vive só enquanto a pesquisa estiver rodando. Uma queda não bloqueia a lista no próximo início.
const reservas = new Map();
function conferir(l, execucao) {
  if ((reservas.has(l.id) && reservas.get(l.id) !== execucao) || (execucao && l.exec?.id !== execucao))
    throw new Error('Esta lista está em outra pesquisa.');
}
function reservar(l, pesquisa) {
  if (!pesquisa) return {};
  reservas.set(l.id, l.exec.id);
  return { execucao: l.exec.id };
}
const MAX_LINHAS = 2000, MAX_COLUNAS = 12;
const ler = () => { const d = B.ler(ARQ, { listas: [] }); if (!Array.isArray(d.listas)) d.listas = []; return d; };
const gravar = d => B.gravar(ARQ, d);
const txt = (v, n = 300) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const norm = s => txt(s, 400).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const agora = () => new Date().toISOString();
function achar(d, lista) {
  const q = String(lista || '').trim(); if (!q) throw new Error('Qual lista?');
  const vivas = d.listas.filter(l => !l.apagada);
  const l = vivas.find(x => x.id === q) || vivas.find(x => norm(x.nome) === norm(q)) || vivas.find(x => norm(x.nome).includes(norm(q)));
  if (!l) throw new Error(`Não achei a lista "${q}". Veja em lista_listar.`);
  return l;
}
// número de um texto de preço/valor ("R$ 3.649,90", "3649.9", "US$ 12") — null se não tiver
function numero(v) {
  const s = String(v == null ? '' : v); const m = s.replace(/\s/g, '').match(/-?\d[\d.,]*/); if (!m) return null;
  let t = m[0]; const v1 = t.lastIndexOf(','), p1 = t.lastIndexOf('.');
  if (v1 > p1) t = t.replace(/\./g, '').replace(',', '.'); else if (p1 > v1 && v1 >= 0) t = t.replace(/,/g, ''); else if (v1 < 0 && /\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
  const n = parseFloat(t); return Number.isFinite(n) ? n : null;
}
const colPreco = l => l.colunas.find(c => /pre[cç]o|valor|custo|r\$/i.test(c)) || null;
const fmtBRL = n => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
function resumoDe(l) {
  const m = l.linhas.filter(r => r.mudanca && r.mudanca.exec === l.ultima_exec);
  const c = t => m.filter(r => r.mudanca.tipo === t).length;
  return { mudancas: m.length, baixou: c('baixou'), subiu: c('subiu'), novo: c('novo'), sumiu: c('sumiu') };
}
function publico(l, comLinhas) {
  const r = resumoDe(l);
  return { id: l.id, nome: l.nome, colunas: l.colunas, chave: l.chave, tarefa: l.tarefa, total: l.linhas.filter(x => !x.sumiu).length, agenda: l.agenda || '', telegram: !!l.telegram,
    criada: l.criada, atualizada: l.atualizada, executando: !!l.exec, ...r, historico: l.historico.slice(-12).reverse(),
    ...(comLinhas ? { linhas: l.linhas.slice(0, 500).map(x => ({ id: x.id, valores: x.v, fonte: x.fonte, sumiu: !!x.sumiu, mudanca: x.mudanca && x.mudanca.exec === l.ultima_exec ? { tipo: x.mudanca.tipo, texto: x.mudanca.texto } : null, nova: x.exec_criada === l.exec?.id })) } : {}) };
}

/* ---------- ferramentas ---------- */
async function lista_criar({ nome, colunas, tarefa = '', chave, pesquisa = false } = {}) {
  nome = txt(nome, 80); if (!nome) throw new Error('Dê um nome para a lista.');
  const cols = [...new Set((Array.isArray(colunas) ? colunas : String(colunas || '').split(/[,;|]/)).map(c => txt(c, 40)).filter(Boolean))].slice(0, MAX_COLUNAS);
  if (!cols.length) throw new Error('Quais colunas? Ex.: nome, telefone, endereço, nota.');
  const d = ler();
  const igual = d.listas.find(l => !l.apagada && norm(l.nome) === norm(nome));
  if (igual) {   // mesma lista pedida de novo: continua nela (sem duplicar) e começa uma passada nova
    conferir(igual);
    for (const c of cols) if (!igual.colunas.some(x => norm(x) === norm(c)) && igual.colunas.length < MAX_COLUNAS) igual.colunas.push(c);
    igual.exec = { id: crypto.randomBytes(4).toString('hex'), inicio: agora(), vistos: [], completa: false }; gravar(d);
    return { ...publico(igual), ...reservar(igual, pesquisa), ja_existia: true, instrucao: 'A lista já existia: continue adicionando com lista_adicionar e termine com lista_concluir.' };
  }
  const l = { id: crypto.randomUUID(), nome, colunas: cols, chave: cols.find(c => norm(c) === norm(chave)) || cols[0], tarefa: txt(tarefa, 600), criada: agora(), atualizada: agora(),
    linhas: [], historico: [], agenda: '', telegram: false, exec: { id: crypto.randomBytes(4).toString('hex'), inicio: agora(), vistos: [], completa: false, primeira: true } };
  d.listas.unshift(l); gravar(d);
  return { ...publico(l), ...reservar(l, pesquisa), instrucao: 'Agora navegue (navegador_abrir/ler/rolar/clicar) e, a cada página, chame lista_adicionar com os itens achados (cada um com "fonte" = URL da página). No fim, lista_concluir.' };
}
/* ITEM DA PÁGINA → COLUNAS, pelo código (sem depender da IA formatar): o texto vem de navegador_extrair_itens,
   com os pedaços separados por " · " (ex.: "CASA DOS CARTUCHOS · 4,9 · (240) · Loja de Informática · · 517 Rua Rui Barbosa · Aberto · Fecha 18:00 · (11) 98822-1437"). */
const RUA = /\b(r\.|rua|av\.?|avenida|estr\.?|estrada|rod\.?|rodovia|pra[cç]a|p[cç]a\.?|tv\.?|travessa|al\.?|alameda|largo|lgo\.?|via|vila|km)\s/i;
const FONE = /(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/;
// sem o nome da loja no texto: tira do endereço (www.kabum.com.br → KaBuM!)
const LOJAS = { kabum: 'KaBuM!', mercadolivre: 'Mercado Livre', amazon: 'Amazon', magazineluiza: 'Magazine Luiza', pichau: 'Pichau', terabyteshop: 'Terabyte', casasbahia: 'Casas Bahia', americanas: 'Americanas', aliexpress: 'AliExpress', shopee: 'Shopee' };
function lojaDoLink(u) { try { const h = new URL(u).hostname.replace(/^www\./, '').split('.'); const b = h[0] === 'lista' || h[0] === 'produto' ? h[1] : h[0]; return LOJAS[b] || (b ? b[0].toUpperCase() + b.slice(1) : ''); } catch (_) { return ''; } }
function itemDaPagina(colunas, chave, it) {
  const partes = String(it.texto || '').split(/\s*[·⋅•]\s*/).map(p => p.trim()).filter(p => p && !/^[★☆✩✭\s]+$/.test(p) && !/^(patrocinad[oa]|an[uú]ncio|website|site|rotas|ligar|compartilhar)$/i.test(p));
  // nome: o 1º pedaço que parece um nome (lojas põem "Avaliação · 4.9", "Cupom · CODIGO", "Frete grátis" antes)
  const ruido = /^(avalia[cç][aã]o|cupom|frete gr[aá]tis\*?|desconto:?|oferta|lan[cç]amento|novo|exclusivo|mais vendido|patrocinado)$/i;
  const nome = txt(it.nome || partes.find(p => p.length >= 12 && /[a-zà-ú]{3}/i.test(p) && !/^[A-Z0-9_.-]+$/.test(p) && !/R\$|^\d+x\b/i.test(p) && !ruido.test(p)) || partes.find(p => !ruido.test(p)) || partes[0] || '', 200), resto = partes.filter(p => norm(p) !== norm(nome));
  const ach = re => resto.find(p => re.test(p)) || '';
  const iNota = resto.findIndex(p => /^\d[,.]\d$/.test(p));
  const nota = iNota >= 0 ? resto[iNota] + (/^\(\s*[\d.]+\s*\)$/.test(resto[iNota + 1] || '') ? ' ' + resto[iNota + 1] : '') : (ach(/\b\d[,.]\d\b.*(estrela|★|\()/i).match(/\d[,.]\d(?:\s*\(?[\d.]+\)?)?/) || [''])[0];
  const endereco = ach(RUA) || ach(/\b\d{2,5}\s+\w+/);
  const iEnd = resto.indexOf(endereco), categoria = iEnd > 0 && !/^\(|\d[,.]\d/.test(resto[iEnd - 1]) ? resto[iEnd - 1] : '';
  const fone = (resto.join(' ').match(FONE) || [''])[0];
  // preço atual: o menor preço à vista (ignora o antigo/riscado, que é maior, e o valor das parcelas "10x de R$ …")
  const precos = [...resto.join(' ').matchAll(/(\d+\s*x\s*(?:de\s*)?)?R\$\s?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?)/gi)].filter(m => !m[1]).map(m => m[2]);
  const valor = v => +String(v).replace(/\./g, '').replace(',', '.');
  const preco = precos.length ? 'R$ ' + precos.reduce((a, b) => valor(b) < valor(a) ? b : a) : '';
  const horario = resto.filter(p => /^(aberto|fechado|abre|fecha|atendimento|24 horas)/i.test(p)).join(' · ');
  const v = {};
  for (const c of colunas) {
    const n = norm(c);
    v[c] = c === chave || /^(nome|estabelecimento|empresa|lugar|produto|titulo|item|assistencia|oficina)/.test(n) ? nome
      : /loja|vendedor/.test(n) ? ([...resto].reverse().find(p => p.length >= 3 && p.length <= 40 && /[a-zà-ú]{3}/i.test(p) && !ruido.test(p) && !/^[A-Z0-9]{5,}$/.test(p) && !/R\$|\d+\s*x|juros|frete|pix|\d[,.]\d|^\(|^de \d|desconto/i.test(p)) || lojaDoLink(it.link))
      : /telefone|fone|whats|celular|contato/.test(n) ? fone
      : /nota|avalia|estrela|rating|classifica/.test(n) ? nota
      : /endere|rua|localiza|local\b/.test(n) ? endereco
      : /pre[cç]o|preco|valor|custo/.test(n) ? preco
      : /hor[aá]rio|horario|funcionamento|aberto/.test(n) ? horario
      : /categoria|tipo|ramo|servi/.test(n) ? categoria
      : /site|link|url/.test(n) ? (it.link || '')
      : '';
    if (!v[c] && c !== chave) v[c] = 'não achou';
  }
  return { ...v, fonte: it.link || it.fonte || '' };
}
// aceita o que a IA mandar: lista de objetos, texto JSON, objetos {nome, texto, link} da página ou textos soltos
function normalizarItens(l, itens) {
  if (typeof itens === 'string') { try { itens = JSON.parse(itens); } catch (_) { itens = itens.split(/\n+/); } }
  const arr = Array.isArray(itens) ? itens : itens && typeof itens === 'object' && Array.isArray(itens.itens) ? itens.itens : [itens];
  const colN = new Set(l.colunas.map(norm));
  return arr.map(x => {
    if (typeof x === 'string') { try { const j = JSON.parse(x); if (j && typeof j === 'object') x = j; } catch (_) {} }
    if (typeof x === 'string') return x.trim() ? itemDaPagina(l.colunas, l.chave, { texto: x }) : null;
    if (!x || typeof x !== 'object') return null;
    const temColuna = Object.keys(x).some(k => colN.has(norm(k)) && x[k] !== '' && x[k] != null);
    if (x.texto && !colN.has('texto')) { const base = itemDaPagina(l.colunas, l.chave, x); for (const k of Object.keys(x)) if (colN.has(norm(k)) && x[k]) base[k] = x[k]; return base; }
    return temColuna ? x : null;
  }).filter(Boolean);
}
async function lista_adicionar({ lista, itens, execucao } = {}) {
  const d = ler(), l = achar(d, lista);
  conferir(l, execucao);
  const arr = normalizarItens(l, itens).slice(0, 100);
  if (!arr.length) throw new Error(`Nenhum item reconhecido. Mande itens = lista de objetos com as colunas (${l.colunas.join(', ')}) e "fonte", ou use lista_adicionar_da_pagina, que separa e preenche sozinha.`);
  const pc = colPreco(l); let novos = 0, atual = 0; const ignorados = [];
  for (const it of arr) {
    const v = {}; for (const c of l.colunas) { const k = Object.keys(it).find(k => norm(k) === norm(c)); v[c] = txt(k ? it[k] : '', 300); }
    const chave = norm(v[l.chave]); if (!chave) { ignorados.push('sem ' + l.chave); continue; }
    const fonte = /^https?:\/\//i.test(String(it.fonte || it.url || '')) ? txt(it.fonte || it.url, 500) : '';
    let r = l.linhas.find(x => norm(x.v[l.chave]) === chave);
    if (r) {
      const antes = { ...r.v }; for (const c of l.colunas) if (v[c] && c !== l.chave && !(r.v[c] && norm(v[c]) === 'nao achou')) r.v[c] = v[c];   // o nome do item fica como veio da 1ª vez   // não apaga o que já sabia com um campo vazio
      if (fonte) r.fonte = fonte; r.atualizado = agora();
      if (l.exec && !l.exec.primeira && pc) { const a = numero(antes[pc]), b = numero(r.v[pc]);
        if (a != null && b != null && Math.abs(a - b) >= 0.01) r.mudanca = { exec: l.exec.id, tipo: b < a ? 'baixou' : 'subiu', de: a, para: b, texto: `${b < a ? '−' : '+'} ${fmtBRL(Math.abs(b - a))}` }; }
      if (r.sumiu) { delete r.sumiu; if (l.exec && !l.exec.primeira) r.mudanca = { exec: l.exec.id, tipo: 'novo', texto: 'voltou' }; }
      atual++;
    } else {
      if (l.linhas.length >= MAX_LINHAS) { ignorados.push('lista cheia'); continue; }
      r = { id: crypto.randomBytes(5).toString('hex'), v, fonte, criado: agora(), atualizado: agora(), exec_criada: l.exec ? l.exec.id : null };
      if (l.exec && !l.exec.primeira) r.mudanca = { exec: l.exec.id, tipo: 'novo', texto: 'novo' };
      l.linhas.push(r); novos++;
    }
    if (l.exec && !l.exec.vistos.includes(r.id)) l.exec.vistos.push(r.id);
  }
  l.atualizada = agora(); gravar(d);
  const progresso = execucao ? { vistos: l.exec.vistos.length, amostra: l.exec.vistos.slice(-8).map(id => {
    const r = l.linhas.find(x => x.id === id);
    return { nome: r.v[l.chave], detalhe: l.colunas.filter(c => c !== l.chave).map(c => r.v[c]).filter(v => v && norm(v) !== 'nao achou').join(' · ').slice(0, 140), fonte: r.fonte };
  }) } : {};
  return { ...progresso, lista: l.nome, adicionados: novos, atualizados: atual, total: l.linhas.filter(x => !x.sumiu).length, ignorados: ignorados.length ? ignorados.slice(0, 5) : undefined };
}
// atualizar: começa uma passada nova (para saber o que sumiu e o que mudou)
async function lista_atualizar_iniciar({ lista, pesquisa = false } = {}) {
  const d = ler(), l = achar(d, lista);
  conferir(l);
  l.exec = { id: crypto.randomBytes(4).toString('hex'), inicio: agora(), vistos: [], completa: false }; gravar(d);
  return { ...publico(l), ...reservar(l, pesquisa), linhas_atuais: l.linhas.filter(x => !x.sumiu).slice(0, 60).map(x => x.v),
    instrucao: `Navegue de novo como na tarefa original ("${l.tarefa || l.nome}") e chame lista_adicionar com TUDO o que achar (inclusive o que já estava). Se olhou tudo, termine com lista_concluir({completa:true}); se não conseguiu ver tudo, lista_concluir({completa:false}).` };
}
async function lista_concluir({ lista, completa = true, forcar = false, execucao, parcial = false } = {}) {
  const d = ler(), l = achar(d, lista);
  conferir(l, execucao);
  if (!l.exec) return { ...publico(l), aviso: 'Não havia uma passada em andamento.' };
  // lista nova ainda vazia: não desiste antes de tentar tirar os itens da página
  if (l.exec.primeira && !l.linhas.length && !forcar) return { erro: 'A lista ainda está VAZIA. Antes de concluir: lista_adicionar_da_pagina (separa os resultados da página e já coloca na lista); se não vier nada, navegador_rolar e navegador_extrair_itens({mais:true}), ou abra outra busca. Só se nada disso der certo, lista_concluir({forcar:true}).' };
  const ex = l.exec;
  // só marca como "sumiu" se a passada olhou tudo (senão um item não visto pode só não ter sido lido)
  if (completa && !ex.primeira) for (const r of l.linhas) if (!r.sumiu && !ex.vistos.includes(r.id)) { r.sumiu = true; r.mudanca = { exec: ex.id, tipo: 'sumiu', texto: 'sumiu / esgotou' }; }
  l.ultima_exec = ex.id; delete l.exec; l.atualizada = agora();
  const r = resumoDe(l), total = l.linhas.filter(x => !x.sumiu).length;
  const pc = colPreco(l), precos = pc ? l.linhas.filter(x => !x.sumiu).map(x => numero(x.v[pc])).filter(n => n != null && n > 0) : [];
  const partes = ex.primeira ? [`lista criada com ${total} itens`] : [r.baixou && `${r.baixou} baixaram`, r.subiu && `${r.subiu} subiram`, r.novo && `${r.novo} novo(s)`, r.sumiu && `${r.sumiu} sumiram`].filter(Boolean);
  const texto = (partes.length ? partes.join(', ') : 'nada mudou') + (precos.length && !ex.primeira && (r.baixou || r.novo) ? ` (o menor preço agora é ${fmtBRL(Math.min(...precos))})` : '') + (parcial || (!completa && !ex.primeira) ? ' · passada parcial' : '');
  l.historico.push({ t: agora(), texto }); if (l.historico.length > 60) l.historico = l.historico.slice(-60);
  gravar(d);
  reservas.delete(l.id);
  let telegram = false;
  if (l.telegram && !ex.primeira && r.mudancas) { try { await dep.telegram(`NOVA · lista "${l.nome}": ${texto}.`); telegram = true; } catch (_) {} }
  return { ...publico(l), resumo: texto, telegram_enviado: telegram };
}
async function lista_ver({ lista } = {}) { return publico(achar(ler(), lista), true); }
async function lista_listar() { return { listas: ler().listas.filter(l => !l.apagada).map(l => publico(l)) }; }
async function lista_exportar({ lista } = {}) {
  const l = achar(ler(), lista);
  const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(l.nome.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  const cab = [...l.colunas, 'Mudança', 'Fonte']; ws.addRow(cab); ws.getRow(1).font = { bold: true };
  for (const r of l.linhas) {
    const row = ws.addRow([...l.colunas.map(c => r.v[c] || ''), r.mudanca && r.mudanca.exec === l.ultima_exec ? r.mudanca.texto : (r.sumiu ? 'sumiu' : ''), r.fonte || '']);
    if (r.fonte) row.getCell(cab.length).value = { text: r.fonte, hyperlink: r.fonte };
  }
  ws.columns.forEach((c, i) => { c.width = Math.min(60, Math.max(10, ...[cab[i], ...l.linhas.map(r => (i < l.colunas.length ? r.v[l.colunas[i]] : '') || '')].map(x => String(x).length + 2))); });
  const dir = path.join(dep.pastaDocs(), 'NOVA Listas'); fs.mkdirSync(dir, { recursive: true });
  const base = l.nome.replace(/[<>:"/\\|?*]+/g, ' ').trim().slice(0, 80) || 'lista';
  let p = path.join(dir, base + '.xlsx'); for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${base} (${i}).xlsx`);
  await wb.xlsx.writeFile(p);
  return { arquivo: p, linhas: l.linhas.length };
}
// agenda (vira um especialista da NOVA) e aviso no Telegram
async function lista_configurar({ lista, agenda, telegram, nome } = {}) {
  const d = ler(), l = achar(d, lista);
  if (nome !== undefined && txt(nome, 80)) l.nome = txt(nome, 80);
  if (telegram !== undefined) l.telegram = !!telegram;
  if (agenda !== undefined) {
    const ag = txt(agenda, 80), H = dep.habilidades();
    const instr = `Atualize a lista "${l.nome}" (id ${l.id}). 1) lista_atualizar_iniciar({lista:"${l.id}"}). 2) Navegue com o navegador da NOVA como na tarefa original: ${l.tarefa || l.nome}. 3) Em cada página, lista_adicionar_da_pagina (separa os resultados e já coloca na lista; mais:true para mais) — ou, sem itens separados, lista_adicionar com tudo o que achar (com a fonte). 4) No fim, lista_concluir({lista:"${l.id}", completa:true}) (false se não deu para ver tudo). Não compre, não envie nada, não faça login.`;
    const ferr = ['lista_atualizar_iniciar', 'lista_adicionar_da_pagina', 'lista_adicionar', 'lista_concluir', 'lista_ver', 'navegador_extrair_itens', 'navegador_abrir', 'navegador_ler', 'navegador_procurar', 'navegador_rolar', 'navegador_clicar', 'navegador_voltar', 'navegador_fechar'];
    if (l.especialista) {
      if (ag) await H.especialista_ajustar({ arquivo: l.especialista, agenda: ag });
      else { try { await dep.especialistas().especialista_apagar({ arquivo: l.especialista }); } catch (_) {} delete l.especialista; }
    } else if (ag) {
      const r = await H.especialista_salvar({ nome: ('Atualizar lista ' + l.nome).slice(0, 60), funcao: 'atualiza uma lista da NOVA navegando na internet', frases: ['atualiza a lista ' + l.nome], instrucoes: instr, agenda: ag, ferramentas: ferr, limite_dia: 6 });
      l.especialista = r.arquivo;
    }
    l.agenda = ag;
  }
  gravar(d); return publico(l);
}
async function lista_apagar({ lista } = {}) {
  const d = ler(), l = achar(d, lista); conferir(l);
  if (l.especialista) { try { await dep.especialistas().especialista_apagar({ arquivo: l.especialista }); } catch (_) {} delete l.especialista; l.agenda = ''; }
  l.apagada = agora(); gravar(d);   // fica guardada no arquivo (lixeira da NOVA); some da tela
  return { apagada: l.nome };
}
async function lista_restaurar({ lista } = {}) {
  const d = ler(); const l = d.listas.find(x => x.apagada && (x.id === lista || norm(x.nome) === norm(lista))); if (!l) throw new Error('Não achei essa lista na lixeira.');
  delete l.apagada; gravar(d); return publico(l);
}

module.exports = {
  TOOLS: { lista_criar, lista_adicionar, lista_atualizar_iniciar, lista_concluir, lista_ver, lista_listar, lista_exportar, lista_configurar, lista_apagar, lista_restaurar },
  _t: { setDep: o => { dep = { ...dep, ...o }; }, numero, itemDaPagina, lojaDoLink, pastaDocs },
};

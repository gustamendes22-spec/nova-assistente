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

let dep = {
  telegram: t => require('./telegram').TOOLS.telegram_enviar({ texto: t }),
  habilidades: () => require('./habilidades').TOOLS,
  especialistas: () => require('./especialistas').TOOLS,
  pastaDocs: () => { try { return require('./tools').knownFolders().documents; } catch (_) { return require('os').homedir(); } },
};
const ARQ = 'listas';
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
async function lista_criar({ nome, colunas, tarefa = '', chave } = {}) {
  nome = txt(nome, 80); if (!nome) throw new Error('Dê um nome para a lista.');
  const cols = [...new Set((Array.isArray(colunas) ? colunas : String(colunas || '').split(/[,;|]/)).map(c => txt(c, 40)).filter(Boolean))].slice(0, MAX_COLUNAS);
  if (!cols.length) throw new Error('Quais colunas? Ex.: nome, telefone, endereço, nota.');
  const d = ler();
  const igual = d.listas.find(l => !l.apagada && norm(l.nome) === norm(nome));
  if (igual) {   // mesma lista pedida de novo: continua nela (sem duplicar) e começa uma passada nova
    for (const c of cols) if (!igual.colunas.some(x => norm(x) === norm(c)) && igual.colunas.length < MAX_COLUNAS) igual.colunas.push(c);
    igual.exec = { id: crypto.randomBytes(4).toString('hex'), inicio: agora(), vistos: [], completa: false }; gravar(d);
    return { ...publico(igual), ja_existia: true, instrucao: 'A lista já existia: continue adicionando com lista_adicionar e termine com lista_concluir.' };
  }
  const l = { id: crypto.randomUUID(), nome, colunas: cols, chave: cols.find(c => norm(c) === norm(chave)) || cols[0], tarefa: txt(tarefa, 600), criada: agora(), atualizada: agora(),
    linhas: [], historico: [], agenda: '', telegram: false, exec: { id: crypto.randomBytes(4).toString('hex'), inicio: agora(), vistos: [], completa: false, primeira: true } };
  d.listas.unshift(l); gravar(d);
  return { ...publico(l), instrucao: 'Agora navegue (navegador_abrir/ler/rolar/clicar) e, a cada página, chame lista_adicionar com os itens achados (cada um com "fonte" = URL da página). No fim, lista_concluir.' };
}
async function lista_adicionar({ lista, itens } = {}) {
  const d = ler(), l = achar(d, lista);
  const arr = (Array.isArray(itens) ? itens : [itens]).filter(x => x && typeof x === 'object').slice(0, 100);
  if (!arr.length) throw new Error('Mande os itens como lista de objetos com as colunas.');
  const pc = colPreco(l); let novos = 0, atual = 0; const ignorados = [];
  for (const it of arr) {
    const v = {}; for (const c of l.colunas) { const k = Object.keys(it).find(k => norm(k) === norm(c)); v[c] = txt(k ? it[k] : '', 300); }
    const chave = norm(v[l.chave]); if (!chave) { ignorados.push('sem ' + l.chave); continue; }
    const fonte = /^https?:\/\//i.test(String(it.fonte || it.url || '')) ? txt(it.fonte || it.url, 500) : '';
    let r = l.linhas.find(x => norm(x.v[l.chave]) === chave);
    if (r) {
      const antes = { ...r.v }; for (const c of l.colunas) if (v[c] && c !== l.chave) r.v[c] = v[c];   // o nome do item fica como veio da 1ª vez   // não apaga o que já sabia com um campo vazio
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
  return { lista: l.nome, adicionados: novos, atualizados: atual, total: l.linhas.filter(x => !x.sumiu).length, ignorados: ignorados.length ? ignorados.slice(0, 5) : undefined };
}
// atualizar: começa uma passada nova (para saber o que sumiu e o que mudou)
async function lista_atualizar_iniciar({ lista } = {}) {
  const d = ler(), l = achar(d, lista);
  l.exec = { id: crypto.randomBytes(4).toString('hex'), inicio: agora(), vistos: [], completa: false }; gravar(d);
  return { ...publico(l), linhas_atuais: l.linhas.filter(x => !x.sumiu).slice(0, 60).map(x => x.v),
    instrucao: `Navegue de novo como na tarefa original ("${l.tarefa || l.nome}") e chame lista_adicionar com TUDO o que achar (inclusive o que já estava). Se olhou tudo, termine com lista_concluir({completa:true}); se não conseguiu ver tudo, lista_concluir({completa:false}).` };
}
async function lista_concluir({ lista, completa = true, forcar = false } = {}) {
  const d = ler(), l = achar(d, lista);
  if (!l.exec) return { ...publico(l), aviso: 'Não havia uma passada em andamento.' };
  // lista nova ainda vazia: não desiste antes de tentar tirar os itens da página
  if (l.exec.primeira && !l.linhas.length && !forcar) return { erro: 'A lista ainda está VAZIA. Antes de concluir: navegador_extrair_itens (separa os resultados da página), passe os itens para lista_adicionar; se não vier nada, navegador_rolar e navegador_extrair_itens({mais:true}), ou abra outra busca. Só se nada disso der certo, lista_concluir({forcar:true}).' };
  const ex = l.exec;
  // só marca como "sumiu" se a passada olhou tudo (senão um item não visto pode só não ter sido lido)
  if (completa && !ex.primeira) for (const r of l.linhas) if (!r.sumiu && !ex.vistos.includes(r.id)) { r.sumiu = true; r.mudanca = { exec: ex.id, tipo: 'sumiu', texto: 'sumiu / esgotou' }; }
  l.ultima_exec = ex.id; delete l.exec; l.atualizada = agora();
  const r = resumoDe(l), total = l.linhas.filter(x => !x.sumiu).length;
  const pc = colPreco(l), precos = pc ? l.linhas.filter(x => !x.sumiu).map(x => numero(x.v[pc])).filter(n => n != null && n > 0) : [];
  const partes = ex.primeira ? [`lista criada com ${total} itens`] : [r.baixou && `${r.baixou} baixaram`, r.subiu && `${r.subiu} subiram`, r.novo && `${r.novo} novo(s)`, r.sumiu && `${r.sumiu} sumiram`].filter(Boolean);
  const texto = (partes.length ? partes.join(', ') : 'nada mudou') + (precos.length && !ex.primeira && (r.baixou || r.novo) ? ` (o menor preço agora é ${fmtBRL(Math.min(...precos))})` : '') + (!completa && !ex.primeira ? ' · passada parcial' : '');
  l.historico.push({ t: agora(), texto }); if (l.historico.length > 60) l.historico = l.historico.slice(-60);
  gravar(d);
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
    const instr = `Atualize a lista "${l.nome}" (id ${l.id}). 1) lista_atualizar_iniciar({lista:"${l.id}"}). 2) Navegue com o navegador da NOVA como na tarefa original: ${l.tarefa || l.nome}. 3) Em cada página, navegador_extrair_itens (traz os resultados separados) e lista_adicionar com tudo o que achar (com a fonte). 4) No fim, lista_concluir({lista:"${l.id}", completa:true}) (false se não deu para ver tudo). Não compre, não envie nada, não faça login.`;
    const ferr = ['lista_atualizar_iniciar', 'lista_adicionar', 'lista_concluir', 'lista_ver', 'navegador_extrair_itens', 'navegador_abrir', 'navegador_ler', 'navegador_procurar', 'navegador_rolar', 'navegador_clicar', 'navegador_voltar', 'navegador_fechar'];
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
  const d = ler(), l = achar(d, lista);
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
  _t: { setDep: o => { dep = { ...dep, ...o }; }, numero },
};

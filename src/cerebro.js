// NOVA — CÉREBRO NEURAL (v2.46): a inteligência por trás do cérebro da memória.
// • Sinapses com significado: relacionada, dependência, causa e efeito, contradição, evolução, experiência, aprendizado —
//   cada uma com força, confiança, origem, data e o motivo. As "relacionadas" por significado são calculadas na hora
//   (vetores do Gemini); as outras são guardadas (manuais, aprovadas da consolidação ou do sonho).
// • Memória associativa (memoria_lembrar): acha pelo significado, segue as sinapses, respeita o projeto e diz de onde tirou.
// • Consolidação neural, Neural Dreaming (com limites), Neural Health (só com dados reais), Neural Evolution (histórico por
//   dia) e as três camadas (curto prazo com validade, longo prazo = memoria.json, associativa = sinapses).
// Segurança: nada é apagado sozinho; tudo que muda memória passa por aprovação, tem ↶ desfazer e cópia de segurança antes
// de operação em lote. Hipótese e dedução ficam marcadas como tais. Credenciais não entram (src/memory.js recusa).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const M = require('./memory');

let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let DIR = null;
const dir = () => DIR ||= (electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'));
const arq = () => path.join(dir(), 'cerebro.json');
let D = null;
function ler() {
  if (D) return D;
  try { D = JSON.parse(fs.readFileSync(arq(), 'utf8')); } catch (_) { D = {}; }
  D.sinapses ||= []; D.sugestoes ||= []; D.relatorios ||= []; D.sonhos ||= []; D.dias ||= {}; D.curto ||= []; D.falhas ||= []; D.limites ||= {};
  if (!D.versao) {   // primeira vez com o cérebro novo: cópia de segurança de tudo antes de qualquer coisa
    D.versao = 1; D.desde = new Date().toISOString();
    try { backup('antes-do-cerebro-neural'); } catch (_) {}
    gravar();
  }
  return D;
}
let versao = 0;
function gravar() { versao++; try { fs.mkdirSync(dir(), { recursive: true }); const t = arq() + '.tmp'; fs.writeFileSync(t, JSON.stringify(D)); fs.renameSync(t, arq()); } catch (_) {} }
const agora = () => new Date().toISOString();
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const diaDe = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cfg = () => { try { const c = require('./tools').getConfig(); return (c.cerebro ||= {}); } catch (_) { return {}; } };
const salvarCfg = () => { try { require('./tools').saveConfig(); } catch (_) {} };
const novoId = p => p + Date.now().toString(36) + crypto.randomBytes(2).toString('hex');
const N = M.norm;
const curtoTxt = (t, n = 90) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

/* ---------------- tipos ---------------- */
const TIPOS = {
  relacionada: { nome: 'Relacionada', cor: '#7fd8ff', dir: false, desc: 'assuntos ou contextos semelhantes' },
  dependencia: { nome: 'Dependência', cor: '#b48cff', dir: true, desc: 'uma depende da outra para ser entendida' },
  causa_efeito: { nome: 'Causa e efeito', cor: '#ff9f43', dir: true, desc: 'uma é causa ou consequência da outra' },
  contradicao: { nome: 'Contradição', cor: '#ff5a6e', dir: false, desc: 'podem ser incompatíveis (a NOVA não escolhe qual vale)' },
  evolucao: { nome: 'Evolução', cor: '#5ee0a0', dir: true, desc: 'a mais nova atualiza a mais antiga' },
  experiencia: { nome: 'Experiência', cor: '#ffd166', dir: true, desc: 'um problema ou solução anterior ligado a esta' },
  aprendizado: { nome: 'Aprendizado', cor: '#ff6fae', dir: true, desc: 'conhecimento que veio de outra experiência' },
};
const NOME_CAT = { decisao_tecnica: 'Decisões', problema_resolvido: 'Experiências', tecnologia: 'Tecnologias', preferencia: 'Preferências', projeto: 'Projetos', pessoal: 'Pessoal',
  diario: 'Diário', outro: 'Outros', conhecimento: 'Conhecimento', rotina: 'Rotinas', relacionamento: 'Relacionamentos', ideia: 'Ideias', objetivo: 'Objetivos', aprendizado: 'Aprendizado' };
const regiaoDe = m => m.regiao || m.projeto || NOME_CAT[m.categoria] || m.categoria;
const mapaMem = () => new Map(M.todas().map(m => [m.id, m]));

/* ---------------- cópias de segurança ---------------- */
const pastaBk = () => path.join(dir(), 'memoria-backups');
function backup(motivo) {
  fs.mkdirSync(pastaBk(), { recursive: true });
  const nome = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-') + '-' + String(motivo || 'manual').replace(/[^\w-]+/g, '-').slice(0, 40) + '.json';
  const mem = (() => { try { return JSON.parse(fs.readFileSync(M.arquivo(), 'utf8')); } catch (_) { return M.todas(); } })();
  fs.writeFileSync(path.join(pastaBk(), nome), JSON.stringify({ versao: 1, quando: agora(), motivo, memorias: mem, cerebro: D ? { ...D } : null }));
  const l = fs.readdirSync(pastaBk()).filter(f => f.endsWith('.json')).sort();
  for (const f of l.slice(0, Math.max(0, l.length - 20))) { try { fs.unlinkSync(path.join(pastaBk(), f)); } catch (_) {} }   // guarda as 20 mais recentes
  return nome;
}
async function cerebro_backups() {
  let l = []; try { l = fs.readdirSync(pastaBk()).filter(f => f.endsWith('.json')).sort().reverse(); } catch (_) {}
  return { pasta: pastaBk(), copias: l.map(f => { let n = null; try { n = JSON.parse(fs.readFileSync(path.join(pastaBk(), f), 'utf8')); } catch (_) {} return { nome: f, quando: n && n.quando, motivo: n && n.motivo, memorias: n && Array.isArray(n.memorias) ? n.memorias.length : null }; }) };
}
async function cerebro_restaurar({ nome } = {}) {
  const f = path.join(pastaBk(), path.basename(String(nome || '')));
  let n; try { n = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { throw new Error('Cópia não encontrada.'); }
  if (!Array.isArray(n.memorias)) throw new Error('Essa cópia está incompleta.');
  const antes = backup('antes-de-restaurar');   // a situação atual também fica guardada
  const atuais = M.todas().map(m => m.id);
  M.remover(atuais.filter(id => !n.memorias.some(x => x.id === id)));
  M.repor(n.memorias);
  if (n.cerebro && Array.isArray(n.cerebro.sinapses)) { ler(); D.sinapses = n.cerebro.sinapses; D.sugestoes = n.cerebro.sugestoes || []; gravar(); }
  return { restaurado: nome, memorias: n.memorias.length, copia_do_estado_anterior: antes };
}

/* ---------------- histórico (Neural Evolution): eventos por dia ---------------- */
function dia(d = hoje()) { const x = (ler().dias[d] ||= { novas: 0, editadas: 0, apagadas: 0, usadas: 0, arquivadas: 0, sinapses: 0, consolidacoes: 0, falhas: 0, cats: {}, regioes: {}, eventos: [] }); return x; }
function marcar(campo, n = 1, ev) { const x = dia(); x[campo] = (x[campo] || 0) + n; if (ev) { x.eventos.push(curtoTxt(ev, 140)); if (x.eventos.length > 15) x.eventos.shift(); } }
let gravarT = null; const gravarLogo = () => { clearTimeout(gravarT); gravarT = setTimeout(gravar, 1500); if (gravarT.unref) gravarT.unref(); };
M.ouvir((tipo, m, extra) => {
  ler();
  if (tipo === 'nova' && m) { marcar('novas'); const x = dia(); x.cats[m.categoria] = (x.cats[m.categoria] || 0) + 1; x.regioes[regiaoDe(m)] = (x.regioes[regiaoDe(m)] || 0) + 1; }
  else if (tipo === 'editada' && m) { marcar('editadas'); if ((extra && extra.campos || []).includes('status') && M.fora(m)) marcar('arquivadas', 1, `arquivada/desatualizada: ${curtoTxt(m.texto, 60)}`); }
  else if (tipo === 'apagada' && m) marcar('apagadas', 1, `apagada: ${curtoTxt(m.texto, 60)}`);
  else if (tipo === 'usadas' && extra) { marcar('usadas', extra.ids.length); const mm = mapaMem(), x = dia(); for (const id of extra.ids) { const r = mm.get(id); if (r) x.regioes[regiaoDe(r)] = (x.regioes[regiaoDe(r)] || 0) + 1; } }
  else if (tipo === 'falha_busca' && extra && extra.termo) { marcar('falhas'); D.falhas.push({ quando: agora(), termo: extra.termo, projeto: extra.projeto || undefined }); if (D.falhas.length > 60) D.falhas.shift(); }
  gravarLogo();
});
// foto do dia (totais): uma vez por dia
function fotoDoDia(forcar) {
  const x = dia(); if (x.foto && !forcar) return x.foto;
  const l = M.todas(), at = l.filter(m => !M.fora(m)), pc = {}, pr = {};
  for (const m of at) { pc[m.categoria] = (pc[m.categoria] || 0) + 1; pr[regiaoDe(m)] = (pr[regiaoDe(m)] || 0) + 1; }
  x.foto = { total: l.length, ativas: at.length, sinapses: ler().sinapses.filter(s => s.status === 'ativa').length, por_categoria: pc, por_regiao: Object.fromEntries(Object.entries(pr).sort((a, b) => b[1] - a[1]).slice(0, 20)) };
  gravarLogo(); return x.foto;
}

/* ---------------- sinapses ---------------- */
const ativa = s => s.status === 'ativa';
const parKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
function vizinhosPorSignificado(m, todas, min = .7, max = 5) {
  if (!M.validVec(m.vec)) return [];
  const out = [];
  for (const b of todas) { if (b.id === m.id || !M.validVec(b.vec) || b.vec.length !== m.vec.length) continue; const c = M.cos(m.vec, b.vec); if (c >= min) out.push([b, c]); }
  return out.sort((x, y) => y[1] - x[1]).slice(0, max);
}
// todas as conexões de uma memória: as guardadas (não rejeitadas) + as relacionadas por significado (calculadas)
function conexoesDe(id) {
  ler(); const mm = mapaMem(), m = mm.get(id); if (!m) return [];
  const guardadas = D.sinapses.filter(s => (s.a === id || s.b === id) && s.status !== 'rejeitada' && mm.has(s.a) && mm.has(s.b));
  const rejeitadas = new Set(D.sinapses.filter(s => s.status === 'rejeitada' && (s.a === id || s.b === id)).map(s => parKey(s.a, s.b)));
  const ja = new Set(guardadas.map(s => parKey(s.a, s.b)));
  const out = guardadas.map(s => ({ ...s, outra: s.a === id ? s.b : s.a, sentido: TIPOS[s.tipo] && TIPOS[s.tipo].dir ? (s.a === id ? 'saida' : 'entrada') : null }));
  for (const [b, c] of vizinhosPorSignificado(m, M.todas())) {
    const k = parKey(id, b.id); if (ja.has(k) || rejeitadas.has(k)) continue;
    out.push({ id: 'calc:' + k, a: id, b: b.id, outra: b.id, tipo: 'relacionada', forca: +c.toFixed(3), confianca: +Math.min(.95, (c - .6) * 2.5).toFixed(2), origem: 'calculada', status: 'calculada',
      motivo: `Significado parecido (${Math.round(c * 100)}%): falam de assuntos ou contextos próximos.${(b.projeto || '') !== (m.projeto || '') ? ' Atenção: projetos diferentes.' : ''}`, criado: null });
  }
  return out;
}
function addSinapse({ a, b, tipo, motivo, origem = 'manual', confianca = 1, forca = .7, status = 'ativa' }) {
  ler(); const mm = mapaMem();
  if (!mm.has(a) || !mm.has(b) || a === b) throw new Error('As duas memórias precisam existir (e serem diferentes).');
  if (!TIPOS[tipo]) throw new Error('Tipo de conexão inválido. Use: ' + Object.keys(TIPOS).join(', ') + '.');
  let s = D.sinapses.find(x => parKey(x.a, x.b) === parKey(a, b) && x.tipo === tipo);
  if (s) { if (s.status === 'rejeitada' && origem !== 'manual') return null; s.status = status === 'ativa' || s.status !== 'ativa' ? status : s.status; s.motivo = String(motivo || s.motivo).slice(0, 400); s.atualizado = agora(); if (origem === 'manual') { s.origem = 'manual'; s.confianca = 1; } gravar(); return s; }
  s = { id: novoId('L'), a, b, tipo, forca: +(+forca).toFixed(2), confianca: +Math.max(0, Math.min(1, +confianca)).toFixed(2), origem, status, motivo: String(motivo || '').slice(0, 400) || TIPOS[tipo].desc, criado: agora(), confirmacoes: 0 };
  D.sinapses.push(s); if (status === 'ativa') marcar('sinapses', 1, `conexão ${TIPOS[tipo].nome.toLowerCase()}: ${curtoTxt(mm.get(a).texto, 40)} ↔ ${curtoTxt(mm.get(b).texto, 40)}`);
  gravar(); return s;
}
async function cerebro_conectar({ a, b, tipo = 'relacionada', motivo } = {}) {
  if (!String(motivo || '').trim()) motivo = 'Conexão criada por você.';
  const s = addSinapse({ a, b, tipo, motivo, origem: 'manual', confianca: 1, forca: .75 });
  return { conectada: true, sinapse: s };
}
// confirmar (fica mais forte e mais confiável), rejeitar (nunca mais sugerida), aceitar (sugestão vira ativa), remover (só as manuais/aceitas)
async function cerebro_sinapse({ id, acao, a, b } = {}) {
  ler();
  let s = D.sinapses.find(x => x.id === id);
  if (!s && String(id || '').startsWith('calc:')) {   // uma calculada: confirmar/rejeitar a guarda
    const [x, y] = String(id).slice(5).split('|'); a = a || x; b = b || y;
    if (acao === 'rejeitar') { s = { id: novoId('L'), a, b, tipo: 'relacionada', forca: 0, confianca: 0, origem: 'calculada', status: 'rejeitada', motivo: 'Você disse que não têm relação.', criado: agora(), confirmacoes: 0 }; D.sinapses.push(s); gravar(); return { ok: true, sinapse: s }; }
    if (acao === 'confirmar') { const mm = mapaMem(); const c = M.cos((mm.get(a) || {}).vec, (mm.get(b) || {}).vec) || .7; s = addSinapse({ a, b, tipo: 'relacionada', motivo: `Significado parecido (${Math.round(c * 100)}%), confirmado por você.`, origem: 'confirmada', confianca: .9, forca: Math.min(1, c) }); s.confirmacoes = 1; gravar(); return { ok: true, sinapse: s }; }
  }
  if (!s) throw new Error('Conexão não encontrada.');
  if (acao === 'confirmar') { s.confirmacoes = (s.confirmacoes || 0) + 1; s.forca = +Math.min(1, s.forca + .1).toFixed(2); s.confianca = +Math.min(1, s.confianca + .15).toFixed(2); s.status = 'ativa'; s.atualizado = agora(); }
  else if (acao === 'aceitar') { s.status = 'ativa'; s.atualizado = agora(); marcar('sinapses', 1, `conexão aceita: ${TIPOS[s.tipo].nome}`); }
  else if (acao === 'rejeitar') { s.status = 'rejeitada'; s.atualizado = agora(); }
  else if (acao === 'remover') { D.sinapses = D.sinapses.filter(x => x !== s); }
  else throw new Error('Ação inválida (confirmar, aceitar, rejeitar ou remover).');
  gravar(); return { ok: true, sinapse: s, removida: acao === 'remover' || undefined };
}
// para o mapa do cérebro (3D e 2D)
function sinapsesVisiveis() { ler(); const mm = mapaMem(); return D.sinapses.filter(s => (s.status === 'ativa' || s.status === 'sugerida') && mm.has(s.a) && mm.has(s.b)); }

/* ---------------- neurônio (o painel de detalhes) ---------------- */
const PESO_CAT = { decisao_tecnica: 15, problema_resolvido: 15, preferencia: 14, objetivo: 14, projeto: 12, tecnologia: 10, conhecimento: 10, aprendizado: 10, rotina: 10, relacionamento: 8, ideia: 7, pessoal: 8, outro: 5, diario: 3 };
function importancia(m, nCon) {
  const p = { fixada: m.fixada ? 40 : 0, tipo: PESO_CAT[m.categoria] || 5, uso: Math.min(25, Math.round(Math.log2(1 + (m.usos || 0)) * 6)), conexoes: Math.min(15, nCon * 3),
    recente: Math.max(0, 10 - Math.floor((Date.now() - Date.parse(m.ultimo_uso || m.atualizado || m.criado)) / (30 * 864e5))) };
  let v = Object.values(p).reduce((a, b) => a + b, 0); if (M.fora(m)) v = Math.round(v * .4);
  v = Math.min(100, v);
  return { valor: v, nivel: v >= 60 ? 'alta' : v >= 30 ? 'média' : 'baixa', partes: p, como: 'estimada pela fixação, tipo, uso, conexões e uso recente' };
}
function confiancaDe(m) {
  let v = m.status === 'hipotese' ? .5 : m.status === 'desatualizado' ? .3 : m.status === 'arquivado' ? .3 : .9;
  const motivos = [m.status === 'hipotese' ? 'marcada como hipótese' : m.status === 'desatualizado' ? 'marcada como desatualizada' : m.status === 'arquivado' ? 'arquivada' : 'confirmada'];
  if (m.derivada) { v = Math.min(v, .5); motivos.push('deduzida pela NOVA (não foi dita por você)'); }
  if (m.revisar_em && m.revisar_em <= agora()) { v -= .2; motivos.push('passou da data de revisar'); }
  if (m.origem && m.origem.tipo === 'manual') { v = Math.min(1, v + .05); motivos.push('cadastrada por você'); }
  return { valor: +Math.max(0, v).toFixed(2), motivos };
}
const ORIGEM_TXT = { conversa: 'conversa com a NOVA', manual: 'cadastrada por você', trabalho: 'tarefa do modo trabalho', claude_code: 'trabalho do Claude Code', estudo: 'modo estudo', analise_projeto: 'análise de projeto',
  consolidacao: 'consolidação neural', sonho: 'Neural Dreaming', pesquisa: 'modo Pesquisa', diario: 'resumo do dia', importado: 'importada', antiga: 'anterior ao cérebro neural' };
async function cerebro_neuronio({ id } = {}) {
  const mm = mapaMem(), m = mm.get(id); if (!m) throw new Error('Memória não encontrada.');
  const con = conexoesDe(id);
  const org = m.origem || { tipo: 'antiga' };
  return {
    id, texto: m.texto, titulo: curtoTxt(m.texto.split(/[.!?\n]/)[0], 80), categoria: m.categoria, categoria_nome: NOME_CAT[m.categoria] || m.categoria, regiao: regiaoDe(m), regiao_propria: m.regiao || null,
    projeto: m.projeto || null, status: m.status || 'confirmado', fixada: !!m.fixada, derivada: !!m.derivada, privada: M.privada(m),
    criado: m.criado, atualizado: m.atualizado || null, ultimo_uso: m.ultimo_uso || null, acessos: m.usos || 0, revisar_em: m.revisar_em || null, tem_significado: M.validVec(m.vec),
    importancia: importancia(m, con.filter(c => c.status !== 'sugerida').length), confianca: confiancaDe(m),
    origem: { ...org, texto: ORIGEM_TXT[org.tipo] || org.tipo },
    conexoes: con.map(c => { const o = mm.get(c.outra); return { ...c, tipo_nome: TIPOS[c.tipo].nome, cor: TIPOS[c.tipo].cor, outra_texto: curtoTxt(o.texto, 140), outra_projeto: o.projeto || null, outra_categoria: o.categoria }; })
      .sort((x, y) => (y.status === 'ativa') - (x.status === 'ativa') || y.forca - x.forca),
    historico: (m.historico || []).slice().reverse(),
  };
}

/* ---------------- memória associativa ---------------- */
const INTENCAO = [
  [/\b(decis\w*|decidi\w*|escolh\w*|optamos|por que (usamos|escolhemos)|motivo)/, ['decisao_tecnica'], 'decisão'],
  [/\b(problema|erro|bug|falh\w*|resolv\w*|consert\w*|corrig\w*|semelhante|parecido|ja aconteceu)/, ['problema_resolvido'], 'experiência'],
  [/\b(prefer\w*|gosto|gosta|jeito que|como eu gosto)/, ['preferencia'], 'preferência'],
  [/\b(tecnologia|biblioteca|framework|linguagem|stack|versao)/, ['tecnologia'], 'tecnologia'],
  [/\b(meta|objetivo|plano|quero chegar)/, ['objetivo'], 'objetivo'],
  [/\b(estudei|aprendi|aprendizado|curso|aula)/, ['aprendizado', 'conhecimento'], 'aprendizado'],
  [/\b(rotina|todo dia|toda semana|procedimento|passo a passo)/, ['rotina'], 'rotina'],
];
// tipos que podem vir de OUTRO projeto como "experiência parecida" (nunca regra de negócio, dado do projeto ou pessoal)
const CAT_REUSO = new Set(['problema_resolvido', 'decisao_tecnica', 'tecnologia', 'conhecimento', 'aprendizado']);
let ultimasFontes = { quando: null, pergunta: '', ids: [] };
const VAZIAS = new Set('qual quais foi foram aquela aquele aquilo sobre tomamos tomou tomei lembra lembrar lembro voce vc nos tinha tinhamos falamos falei disse alguma algum alguem coisa isso ja tem teve quando onde porque por ainda mesmo nossa nosso tipo era sera seria ele ela eles elas esta este estava fiz fez feito'.split(' '));
async function memoria_lembrar({ pergunta = '', projeto = '', vetor = null, max = 8, outros_projetos = true, automatico = false } = {}) {
  ler();
  const q = String(pergunta || '').trim(); if (!q && !projeto) throw new Error('Diga o que procurar.');
  const nq = N(q), np = N(projeto), mm = mapaMem();
  const intencoes = INTENCAO.filter(([re]) => re.test(nq));
  const catsInt = new Map(); intencoes.forEach((x, k) => x[1].forEach((c, j) => { if (!catsInt.has(c)) catsInt.set(c, k === 0 && j === 0 ? .35 : .15); }));
  // palavras de pergunta ("qual foi aquela… que tomamos sobre…") não ajudam a achar: saem da busca por palavra
  const termo = M.tokens(q).filter(w => !VAZIAS.has(w)).join(' ') || q;
  // 1) sementes: significado + palavras (a busca de sempre), sem limitar ao projeto (o filtro de projeto vem depois)
  const sementes = M.buscar(termo, projeto, 20, vetor, {});
  const pontos = new Map();   // id → { s, porque, via }
  const pontua = (m, s, porque, via) => {
    if (M.fora(m)) return;
    const mesmoProj = np && N(m.projeto) === np, outroProj = np && m.projeto && N(m.projeto) !== np;
    if (outroProj && (!outros_projetos || !CAT_REUSO.has(m.categoria) || M.privada(m))) return;   // isolamento entre projetos
    let v = s;
    if (mesmoProj) v += .35; else if (outroProj) v *= .55;
    v += catsInt.get(m.categoria) || 0;
    if (m.fixada) v += .12;
    const c = confiancaDe(m).valor; v *= .6 + .4 * c;
    const idade = (Date.now() - Date.parse(m.atualizado || m.criado)) / 864e5; v += Math.max(0, .1 - idade / 3650);
    const p = pontos.get(m.id);
    if (!p || p.s < v) pontos.set(m.id, { s: v, porque, via, outro_projeto: outroProj || undefined });
  };
  sementes.forEach((m, i) => pontua(m, 1 / (1 + i * .18), 'parecida com a pergunta', null));
  // 2) segue as sinapses a partir das melhores (1 passo): decisões levam aos motivos, problemas às soluções…
  const top = [...pontos.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 6);
  for (const [id, p] of top) {
    for (const c of conexoesDe(id)) {
      if (c.status === 'sugerida' || c.status === 'rejeitada') continue;
      const o = mm.get(c.outra); if (!o) continue;
      const peso = c.status === 'calculada' ? c.forca * .55 : (c.forca * .5 + c.confianca * .3);
      pontua(o, p.s * peso, `ligada a "${curtoTxt(mm.get(id).texto, 60)}" (${TIPOS[c.tipo].nome.toLowerCase()})`, { de: id, tipo: c.tipo, sinapse: c.id });
    }
  }
  let lista = [...pontos.entries()].sort((a, b) => b[1].s - a[1].s).filter(([, p]) => p.s >= .25).slice(0, Math.max(1, Math.min(20, +max || 8)));
  // curto prazo: anotações temporárias que batem com a pergunta
  const tq = M.tokens(q), curto = limparCurto().filter(c => (!np || !c.projeto || N(c.projeto) === np) && tq.some(w => M.tokens(c.texto).includes(w))).slice(0, 3);
  for (const c of curto) c.usos = (c.usos || 0) + 1;
  if (curto.length) gravarLogo();
  const ids = lista.map(([id]) => id);
  if (ids.length) M.marcarUso(ids);
  else if (!curto.length && !automatico) { marcar('falhas'); D.falhas.push({ quando: agora(), termo: curtoTxt(q, 120), projeto: projeto || undefined }); if (D.falhas.length > 60) D.falhas.shift(); gravarLogo(); }
  ultimasFontes = { quando: agora(), pergunta: curtoTxt(q, 200), ids };
  const memorias = lista.map(([id, p]) => { const m = mm.get(id); return { id, texto: m.texto, categoria: m.categoria, projeto: m.projeto || undefined, data: (m.atualizado || m.criado).slice(0, 10), status: m.status !== 'confirmado' ? m.status : undefined,
    derivada: m.derivada || undefined, porque: p.porque, outro_projeto: p.outro_projeto, aviso: p.outro_projeto ? `É do projeto ${m.projeto}: confira se vale para ${projeto} antes de aplicar.` : undefined, relevancia: +p.s.toFixed(2) }; });
  return { encontradas: memorias.length, intencao: intencoes.map(x => x[2]), memorias, curto_prazo: curto.length ? curto.map(c => ({ texto: c.texto, expira: c.expira })) : undefined,
    instrucao: memorias.length || curto.length ? 'Responda com base nestas memórias. Hipóteses/deduzidas: diga que são hipóteses. De outro projeto: diga de qual e que precisa conferir se se aplica. Se ele perguntar de onde tirou, mostre as fontes (memoria_fontes).' : 'Não há memória sobre isso. Diga que não lembra/não tem registro; NÃO invente.' };
}
async function memoria_fontes() {
  const mm = mapaMem();
  return { pergunta: ultimasFontes.pergunta, quando: ultimasFontes.quando, fontes: ultimasFontes.ids.map(id => mm.get(id)).filter(Boolean).map(m => ({ id: m.id, texto: m.texto, categoria: m.categoria, projeto: m.projeto || undefined, data: m.criado.slice(0, 10), origem: (m.origem || { tipo: 'antiga' }).tipo })) };
}

/* ---------------- curto prazo (camada 1) ---------------- */
function limparCurto() { ler(); const a = agora(), n = D.curto.length; D.curto = D.curto.filter(c => c.expira > a); if (D.curto.length !== n) gravarLogo(); return D.curto; }
async function memoria_temporaria({ texto, projeto = '', horas = 72 } = {}) {
  const t = String(texto || '').trim().slice(0, 600); if (!t) throw new Error('Nada para anotar.');
  if (M.temSegredo(t)) throw new Error('Credenciais não entram na memória.');
  limparCurto();
  const c = { id: novoId('C'), texto: t, projeto: String(projeto || '').slice(0, 80), criado: agora(), expira: new Date(Date.now() + Math.max(1, Math.min(24 * 14, +horas || 72)) * 36e5).toISOString(), usos: 0 };
  D.curto.push(c); if (D.curto.length > 80) D.curto.shift(); gravar();
  return { anotado: true, id: c.id, expira: c.expira };
}
async function memoria_promover({ id, categoria = 'outro' } = {}) {
  ler(); const c = D.curto.find(x => x.id === id); if (!c) throw new Error('Anotação temporária não encontrada (pode ter expirado).');
  const r = await M.TOOLS.memoria_salvar({ texto: c.texto, categoria, projeto: c.projeto, origem: { tipo: 'manual', nota: 'promovida do curto prazo' } });
  D.curto = D.curto.filter(x => x !== c); gravar();
  return { promovida: true, ...r };
}
async function cerebro_camadas() {
  const l = M.todas();
  let tarefas = 0; try { tarefas = (await require('./trabalho-fluxo').TOOLS.tarefa_listar({ limite: 100 })).tarefas.filter(t => !['COMPLETED', 'FAILED'].includes(t.estado)).length; } catch (_) {}
  const calc = (() => { let n = 0; const com = l.filter(m => M.validVec(m.vec) && !M.fora(m)).slice(-800); for (const m of com) n += vizinhosPorSignificado(m, com, .7, 3).length; return Math.round(n / 2); })();
  return {
    curto_prazo: { anotacoes: limparCurto().map(c => ({ id: c.id, texto: c.texto, projeto: c.projeto || undefined, expira: c.expira, usos: c.usos })), tarefas_em_andamento: tarefas, retencao: 'expira sozinha (padrão 3 dias); o que for útil você promove para o longo prazo' },
    longo_prazo: { memorias: l.length, ativas: l.filter(m => !M.fora(m)).length, arquivadas: l.filter(M.fora).length, fixadas: l.filter(m => m.fixada).length },
    associativa: { sinapses_guardadas: ler().sinapses.filter(ativa).length, sugeridas: D.sinapses.filter(s => s.status === 'sugerida').length, relacoes_por_significado: calc },
  };
}

/* ---------------- regiões ---------------- */
async function cerebro_regioes() {
  ler(); const l = M.todas(), grupos = new Map();
  for (const m of l) { const r = regiaoDe(m); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(m); }
  const sin = D.sinapses.filter(ativa), mm = mapaMem();
  const dias30 = Object.entries(D.dias).filter(([d]) => d >= diaDe(Date.now() - 30 * 864e5));
  return { regioes: [...grupos.entries()].map(([nome, ms]) => {
    const ids = new Set(ms.map(m => m.id));
    const meses = {}; for (const m of ms) { const k = (m.criado || '').slice(0, 7); meses[k] = (meses[k] || 0) + 1; }
    const usos30 = dias30.reduce((n, [, x]) => n + ((x.regioes || {})[nome] || 0), 0);
    return { nome, tipo: ms[0].regiao ? 'propria' : ms[0].projeto ? 'projeto' : 'categoria', memorias: ms.length, ativas: ms.filter(m => !M.fora(m)).length,
      sinapses: sin.filter(s => ids.has(s.a) || ids.has(s.b)).length, entre_regioes: sin.filter(s => ids.has(s.a) !== ids.has(s.b) && mm.has(s.a) && mm.has(s.b)).length,
      atividade_30d: usos30, nivel_atividade: usos30 >= 20 ? 'alta' : usos30 >= 5 ? 'média' : usos30 ? 'baixa' : 'parada',
      ultima_atualizacao: ms.map(m => m.atualizado || m.criado).sort().pop(), crescimento: Object.entries(meses).sort().slice(-6).map(([mes, n]) => ({ mes, novas: n })),
      categorias: [...new Set(ms.map(m => m.categoria))] };
  }).sort((a, b) => b.memorias - a.memorias) };
}

/* ---------------- saúde (Neural Health) ---------------- */
const numeros = t => (String(t).match(/\d+([.,]\d+)?/g) || []).sort().join(' ');
function jaccard(a, b) { const ta = new Set(M.tokens(a)), tb = new Set(M.tokens(b)); let c = 0; for (const w of ta) if (tb.has(w)) c++; return c / Math.max(1, ta.size + tb.size - c); }
function duplicadas(l) {
  const out = [];
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const a = l[i], b = l[j]; if (N(a.projeto) !== N(b.projeto)) continue;
    const c = M.validVec(a.vec) && M.validVec(b.vec) && a.vec.length === b.vec.length ? M.cos(a.vec, b.vec) : 0;
    const jac = jaccard(a.texto, b.texto);
    if ((jac >= .85 || c >= .96) && numeros(a.texto) === numeros(b.texto)) out.push([a, b, Math.max(jac, c)]);
  }
  return out;
}
async function nomesProjetos() { const s = new Set(M.todas().map(m => m.projeto).filter(Boolean)); try { for (const p of (await require('./dev').TOOLS.projeto_listar({})).projetos || []) if (p.nome) s.add(p.nome); } catch (_) {} return [...s]; }
async function cerebro_saude() {
  ler();
  const l = M.todas().filter(m => m.categoria !== 'diario'), at = l.filter(m => !M.fora(m)), mm = mapaMem();
  if (!l.length) return { classificacao: 'Bom', nota: 'O cérebro ainda está vazio: não há o que avaliar.', total: 0, problemas: [], recomendacoes: [] };
  const sin = D.sinapses.filter(s => s.status !== 'rejeitada' && mm.has(s.a) && mm.has(s.b));
  const ligadas = new Set(sin.filter(ativa).flatMap(s => [s.a, s.b]));
  const comVec = at.filter(m => M.validVec(m.vec));
  const semCon = at.filter(m => !ligadas.has(m.id) && M.validVec(m.vec) && !vizinhosPorSignificado(m, comVec, .7, 1).length);
  const semVec = at.filter(m => !M.validVec(m.vec) && !M.privada(m)).length;
  const nomes = await nomesProjetos();
  const semProj = at.filter(m => !m.projeto && nomes.some(n => n.length >= 3 && ` ${N(m.texto)} `.includes(` ${N(n)} `)));
  const dups = duplicadas(at.slice(-600));
  const baixa = sin.filter(s => s.status === 'sugerida' || s.confianca < .5);
  const contr = sin.filter(s => s.tipo === 'contradicao' && ativa(s));
  const vencidas = at.filter(m => m.revisar_em && m.revisar_em <= agora());
  const falhas = D.falhas.filter(f => f.quando >= new Date(Date.now() - 30 * 864e5).toISOString());
  // regiões fragmentadas: nomes de projeto quase iguais (GSM / gsm erp / Gsm-Erp) e muitas regiões com 1 memória só
  const pj = [...new Set(l.map(m => m.projeto).filter(Boolean))];
  const variantes = []; for (let i = 0; i < pj.length; i++) for (let j = i + 1; j < pj.length; j++) { const a = N(pj[i]).replace(/[^a-z0-9]/g, ''), b = N(pj[j]).replace(/[^a-z0-9]/g, ''); if (a && b && (a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a))))) variantes.push([pj[i], pj[j]]); }
  const porReg = {}; for (const m of at) porReg[regiaoDe(m)] = (porReg[regiaoDe(m)] || 0) + 1;
  const sozinhas = Object.entries(porReg).filter(([, n]) => n === 1).map(([r]) => r);
  const outros = at.filter(m => m.categoria === 'outro');
  // projetos com decisões que não estão ligadas a nenhuma experiência
  const insights = [];
  for (const p of pj) {
    const ms = at.filter(m => m.projeto === p); if (ms.length < 5) continue;
    const dec = ms.filter(m => m.categoria === 'decisao_tecnica'), exps = new Set(ms.filter(m => m.categoria === 'problema_resolvido').map(m => m.id));
    const soltas = dec.filter(d => !sin.some(s => ativa(s) && ((s.a === d.id && exps.has(s.b)) || (s.b === d.id && exps.has(s.a)))));
    if (dec.length >= 2 && exps.size && soltas.length >= 2) insights.push(`O ${p} tem ${ms.length} memórias, mas ${soltas.length} decisões técnicas ainda não estão ligadas às experiências (problemas resolvidos) do projeto.`);
    if (!ms.some(m => ['tecnologia', 'decisao_tecnica'].includes(m.categoria))) insights.push(`O ${p} tem ${ms.length} memórias, mas nenhuma sobre as tecnologias ou decisões técnicas dele.`);
  }
  const P = (id, n, titulo, peso, exemplos, rec) => n ? { id, quantidade: n, titulo, peso, exemplos: (exemplos || []).slice(0, 5), recomendacao: rec } : null;
  const problemas = [
    P('contradicoes', contr.length, 'Contradições em aberto', 3, contr.map(s => `${curtoTxt(mm.get(s.a).texto, 60)} × ${curtoTxt(mm.get(s.b).texto, 60)}`), 'Veja as duas e marque a que não vale mais como desatualizada (a NOVA não escolhe sozinha).'),
    P('duplicadas', dups.length, 'Possíveis duplicadas', 2, dups.map(([a, b]) => `${curtoTxt(a.texto, 60)} ≈ ${curtoTxt(b.texto, 60)}`), 'Rode a Consolidação e aprove a junção (as repetidas ficam arquivadas, nada é apagado).'),
    P('vencidas', vencidas.length, 'Passaram da data de revisar ("ainda vale?")', 2, vencidas.map(m => curtoTxt(m.texto, 80)), 'Confirme ou marque como desatualizada.'),
    P('sem_conexoes', semCon.length, 'Sem nenhuma conexão', 1, semCon.map(m => curtoTxt(m.texto, 80)), 'A Consolidação sugere ligações; você também pode conectar à mão no painel do neurônio.'),
    P('sem_categoria', outros.length, 'Sem classificação (tipo "outro")', 1, outros.map(m => curtoTxt(m.texto, 80)), 'A Consolidação sugere o tipo certo de cada uma.'),
    P('sem_projeto', semProj.length, 'Citam um projeto mas não estão ligadas a ele', 1, semProj.map(m => curtoTxt(m.texto, 80)), 'Edite e escolha o projeto (no painel do neurônio).'),
    P('baixa_confianca', baixa.length, 'Conexões sugeridas ou de baixa confiança esperando você', 1, [], 'Aceite ou rejeite na Consolidação ou no painel do neurônio.'),
    P('falhas', falhas.length, 'Buscas que não acharam nada (30 dias)', 1, falhas.slice(-5).map(f => f.termo), 'Se eram coisas que você já tinha contado, vale salvar de novo com mais detalhes.'),
    P('fragmentacao', variantes.length + (sozinhas.length >= 6 ? 1 : 0), 'Regiões fragmentadas', 1, [...variantes.map(([a, b]) => `"${a}" e "${b}" parecem o mesmo projeto`), ...(sozinhas.length >= 6 ? [`${sozinhas.length} regiões com uma memória só`] : [])], 'A Consolidação sugere unificar os nomes de projeto.'),
  ].filter(Boolean);
  const leves = problemas.filter(p => p.peso === 1).reduce((n, p) => n + p.quantidade, 0);
  let classificacao;
  if (contr.length || dups.length > 3) classificacao = 'Problemas identificados';
  else if (vencidas.length && vencidas.length / at.length > .08) classificacao = 'Necessita atualização';
  else if (leves / at.length > .3) classificacao = 'Necessita organização';
  else if (problemas.length) classificacao = 'Bom';
  else classificacao = 'Excelente';
  return { classificacao, total: l.length, ativas: at.length, sem_significado_ainda: semVec, sinapses_ativas: sin.filter(ativa).length, problemas, insights,
    nota: at.length < 8 ? 'Ainda há poucas memórias: a avaliação vai ficando mais precisa com o uso.' : undefined,
    recomendacoes: [...insights.slice(0, 3), ...problemas.sort((a, b) => b.peso - a.peso || b.quantidade - a.quantidade).slice(0, 4).map(p => p.recomendacao)] };
}

/* ---------------- consolidação neural ---------------- */
const REGRAS_CAT = [
  [/\b(decid\w*|escolh\w*|vamos usar|optamos|ficou definido|padrao (do|da) projeto)/, 'decisao_tecnica'],
  [/\b(resolv\w*|corrig\w*|consert\w*|o erro|o bug|deu problema|solucao foi|funcionou quando)/, 'problema_resolvido'],
  [/\b(prefiro|gosto de|nao gosto|odeio|sempre quero|prefere)/, 'preferencia'],
  [/\b(todo dia|toda semana|todo mes|sempre que|rotina|toda segunda|toda manha)/, 'rotina'],
  [/\b(ideia|seria legal|poderia(mos)?|futuramente|um dia quero)/, 'ideia'],
  [/\b(meta|objetivo|quero (ter|chegar|conseguir|terminar)|ate (o fim|dezembro|janeiro))/, 'objetivo'],
  [/\b(aprendi|estudei|entendi que|aula de|curso de)/, 'aprendizado'],
  [/\b(versao|biblioteca|framework|linguagem|banco de dados|api do|usa (o|a) [a-z])/, 'tecnologia'],
];
function catPorRegras(t) { const n = N(t); for (const [re, c] of REGRAS_CAT) if (re.test(n)) return c; return null; }
function addSug(s) {
  ler();
  const chave = s.tipo + ':' + (s.ids || []).slice().sort().join(',') + ':' + (s.tipo_sinapse || s.categoria || s.regiao || s.projeto || '');
  if (D.sugestoes.some(x => x.chave === chave && x.status !== 'pendente')) return null;   // já decidida antes: não repete
  const ex = D.sugestoes.find(x => x.chave === chave && x.status === 'pendente'); if (ex) return ex;
  const n = { sid: novoId('S'), chave, criado: agora(), status: 'pendente', ...s };
  D.sugestoes.push(n); return n;
}
const LIM = { consolidar_ia_dia: 4, sonhar_manual_dia: 3, sonhar_auto_dias: 7, sonho_memorias: 150 };
function podeUsar(chave, max) { ler(); const d = hoje(), x = (D.limites[chave] ||= { dia: d, n: 0 }); if (x.dia !== d) { x.dia = d; x.n = 0; } return x.n < max; }
function usar(chave) { const x = D.limites[chave]; x.n++; gravarLogo(); }
async function iaJson(prompt) { const t = await require('./memoria-mapa')._t.ia(prompt); if (!t) return null; try { const s = String(t).replace(/^```(json)?|```$/gm, ''); return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); } catch (_) { return null; } }
const linhaMem = m => `${m.id} | ${m.categoria} | ${m.projeto || '-'} | ${(m.atualizado || m.criado).slice(0, 10)} | ${curtoTxt(m.texto.replace(/\s+/g, ' '), 240)}`;
const sanit = t => { try { return require('./trabalho-fluxo')._t.sanitizar(t).texto; } catch (_) { return t; } };

async function cerebro_consolidar({ com_ia = true, automatica = false } = {}) {
  ler();
  const l = M.todas().filter(m => m.categoria !== 'diario'), at = l.filter(m => !M.fora(m)), mm = mapaMem();
  const antes = new Set(D.sugestoes.filter(s => s.status === 'pendente').map(s => s.sid));
  const cont = { sem_classificacao: 0, duplicadas: 0, conexoes: 0, contradicoes: 0, desatualizadas: 0, importantes_sem_conexao: 0, regioes: 0, nomes_de_projeto: 0 };
  // 1) sem classificação → tipo pelas regras (determinístico)
  for (const m of at.filter(m => m.categoria === 'outro')) { cont.sem_classificacao++; const c = catPorRegras(m.texto); if (c) addSug({ tipo: 'categoria', ids: [m.id], categoria: c, motivo: `Pelo texto, parece ${NOME_CAT[c].toLowerCase()}.`, fonte: 'regras' }); }
  // 2) duplicadas → junção SEM apagar (as outras ficam arquivadas, ligadas por "evolução")
  for (const [a, b] of duplicadas(at.slice(-600))) { cont.duplicadas++; addSug({ tipo: 'juntar', ids: [a.id, b.id], motivo: 'Dizem praticamente a mesma coisa (mesmo projeto, mesmos números).', fonte: 'regras' }); }
  // 3) conexões com tipo (regras): evolução, experiência, aprendizado
  const ja = new Set(D.sinapses.map(s => parKey(s.a, s.b) + ':' + s.tipo));
  const comVec = at.filter(m => M.validVec(m.vec)).slice(-800);
  const pares = [];
  for (let i = 0; i < comVec.length; i++) for (let j = i + 1; j < comVec.length; j++) {
    const a = comVec[i], b = comVec[j]; if (a.vec.length !== b.vec.length) continue;
    const c = M.cos(a.vec, b.vec); if (c < .72) continue; pares.push([a, b, c]);
  }
  pares.sort((x, y) => y[2] - x[2]);
  let nCon = 0; const MAX_CON = 25;   // poucas e boas por rodada (as mais parecidas primeiro)
  const sugConexao = (a, b, tipo, motivo, conf) => { if (ja.has(parKey(a.id, b.id) + ':' + tipo) || nCon >= MAX_CON) return; nCon++; const s = addSug({ tipo: 'conexao', ids: [a.id, b.id], tipo_sinapse: tipo, motivo, confianca: conf, fonte: 'regras' }); if (s) cont.conexoes++; };
  for (const [a, b, c] of pares.slice(0, 300)) {
    const mesmoP = N(a.projeto) === N(b.projeto);
    if (mesmoP && a.categoria === b.categoria && c >= .85 && numeros(a.texto) !== numeros(b.texto)) { const [v, n] = (a.atualizado || a.criado) < (b.atualizado || b.criado) ? [a, b] : [b, a]; sugConexao(v, n, 'evolucao', `Mesmo assunto${a.projeto ? ' no ' + a.projeto : ''}, mas a mais nova (${(n.atualizado || n.criado).slice(0, 10)}) traz números/versões diferentes: parece uma atualização da anterior.`, .6); }
    const e = [a, b].find(x => x.categoria === 'problema_resolvido'), d = [a, b].find(x => x !== e && ['decisao_tecnica', 'tecnologia'].includes(x.categoria));
    if (mesmoP && e && d) sugConexao(e, d, 'experiencia', `Um problema resolvido e uma ${NOME_CAT[d.categoria] === 'Decisões' ? 'decisão' : 'tecnologia'} do mesmo projeto, com significado próximo (${Math.round(c * 100)}%).`, .55);
    const ap = [a, b].find(x => ['aprendizado', 'conhecimento'].includes(x.categoria)), pr = [a, b].find(x => x !== ap && ['problema_resolvido', 'decisao_tecnica'].includes(x.categoria));
    if (ap && pr) sugConexao(pr, ap, 'aprendizado', `O que foi estudado/aprendido tem a ver com esta ${pr.categoria === 'problema_resolvido' ? 'experiência' : 'decisão'} (${Math.round(c * 100)}%).`, .5);
  }
  // 4) desatualizadas: passaram da data de revisar
  for (const m of at.filter(m => m.revisar_em && m.revisar_em <= agora())) { cont.desatualizadas++; addSug({ tipo: 'revisar', ids: [m.id], motivo: `Era temporária e passou da data de revisar (${m.revisar_em.slice(0, 10)}). Aplicar = marcar como desatualizada.`, fonte: 'regras' }); }
  // 5) importantes sem conexão → a mais parecida
  const ligadas = new Set(D.sinapses.filter(ativa).flatMap(s => [s.a, s.b]));
  for (const m of at.filter(m => (m.fixada || (m.usos || 0) >= 3) && !ligadas.has(m.id))) {
    const v = vizinhosPorSignificado(m, comVec, .62, 1)[0]; if (!v) continue;
    cont.importantes_sem_conexao++;
    if (N(v[0].projeto) === N(m.projeto) || !v[0].projeto || !m.projeto) sugConexao(m, v[0], 'relacionada', `Memória importante (${m.fixada ? 'fixada' : 'usada ' + m.usos + ' vezes'}) sem conexões; a mais parecida é esta (${Math.round(v[1] * 100)}%).`, .5);
  }
  // 6) novas regiões: assunto que se acumula (volume + diversidade) dentro de um projeto ou entre as sem projeto
  const grupos = new Map(); for (const m of at.filter(m => !m.regiao)) { const k = m.projeto || ''; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(m); }
  for (const [proj, ms] of grupos) {
    if (ms.length < (proj ? 12 : 8)) continue;
    const df = new Map(); for (const m of ms) for (const w of new Set(M.tokens(m.texto).filter(w => w.length >= 4 && !/^\d+$/.test(w) && N(proj).indexOf(w) < 0))) df.set(w, (df.get(w) || 0) + 1);
    for (const [w, n] of [...df.entries()].filter(([, n]) => n >= 5 && n <= ms.length * .6).sort((a, b) => b[1] - a[1]).slice(0, 2)) {
      const sel = ms.filter(m => M.tokens(m.texto).includes(w)); const cats = new Set(sel.map(m => m.categoria));
      if (cats.size < 2 && sel.length < 8) continue;
      const nome = (proj ? proj + ' · ' : '') + w.charAt(0).toUpperCase() + w.slice(1);
      if (addSug({ tipo: 'regiao', ids: sel.slice(0, 40).map(m => m.id), regiao: nome, motivo: `${sel.length} memórias${proj ? ' do ' + proj : ''} falam de "${w}" (${cats.size} tipos diferentes): dá para agrupar numa região própria. O projeto continua o mesmo.`, fonte: 'regras' })) cont.regioes++;
    }
  }
  // 7) nomes de projeto quase iguais → unificar
  const pj = [...new Set(l.map(m => m.projeto).filter(Boolean))];
  for (let i = 0; i < pj.length; i++) for (let j = i + 1; j < pj.length; j++) {
    const a = N(pj[i]).replace(/[^a-z0-9]/g, ''), b = N(pj[j]).replace(/[^a-z0-9]/g, '');
    if (!(a && b && (a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)))))) continue;
    const na = l.filter(m => m.projeto === pj[i]).length, nb = l.filter(m => m.projeto === pj[j]).length;
    const [fica, sai] = na >= nb ? [pj[i], pj[j]] : [pj[j], pj[i]];
    if (addSug({ tipo: 'projeto_nome', ids: l.filter(m => m.projeto === sai).map(m => m.id).slice(0, 200), projeto: fica, de: sai, motivo: `"${sai}" e "${fica}" parecem o mesmo projeto. Aplicar = as memórias de "${sai}" passam para "${fica}".`, fonte: 'regras' })) cont.nomes_de_projeto++;
  }
  // 8) com IA (opcional, com limite diário): classificar o TIPO das relações mais fortes e achar contradições
  let ia = 'nao_usada';
  if (com_ia && !automatica && pares.length) {
    if (!podeUsar('consolidar_ia', LIM.consolidar_ia_dia)) ia = 'limite_do_dia';
    else {
      const cand = pares.filter(([a, b]) => !M.privada(a) && !M.privada(b) && !D.sinapses.some(s => parKey(s.a, s.b) === parKey(a.id, b.id) && s.tipo !== 'relacionada')).slice(0, 30);
      if (cand.length) {
        usar('consolidar_ia');
        const j = await iaJson(sanit(`Você analisa a memória de longo prazo de um assistente. Para cada PAR abaixo, diga qual é a RELAÇÃO entre as duas memórias, olhando o significado e o contexto (não só palavras parecidas).
Tipos: dependencia (A depende de B para ser entendida), causa_efeito (A causa B), contradicao (podem ser incompatíveis — NÃO diga qual vale), evolucao (B atualiza A), experiencia (A é problema/solução anterior ligado a B), aprendizado (B foi aprendido a partir de A), relacionada (só assunto parecido), nenhuma.
Na dúvida, "relacionada" ou "nenhuma". Nunca invente fatos. Motivo em 1 frase em português. Confiança de 0 a 1.
Responda SÓ JSON: {"relacoes":[{"a":"id","b":"id","tipo":"…","motivo":"…","confianca":0.0}]}
MEMÓRIAS (id | tipo | projeto | data | texto):
${[...new Set(cand.flatMap(([a, b]) => [a, b]))].map(linhaMem).join('\n')}
PARES:
${cand.map(([a, b]) => a.id + ' ~ ' + b.id).join('\n')}`));
        if (j && Array.isArray(j.relacoes)) {
          ia = 'usada';
          for (const r of j.relacoes.slice(0, 40)) {
            if (!TIPOS[r.tipo] || r.tipo === 'relacionada' || !mm.has(r.a) || !mm.has(r.b) || r.a === r.b) continue;
            if (!cand.some(([a, b]) => parKey(a.id, b.id) === parKey(r.a, r.b))) continue;   // só pares que eu mandei
            const conf = Math.max(.2, Math.min(.85, +r.confianca || .5));
            if (r.tipo === 'contradicao') cont.contradicoes++;
            if (addSug({ tipo: 'conexao', ids: [r.a, r.b], tipo_sinapse: r.tipo, motivo: String(r.motivo || TIPOS[r.tipo].desc).slice(0, 300), confianca: +conf.toFixed(2), fonte: 'ia' })) cont.conexoes++;
          }
        } else ia = 'sem_resposta';
      } else ia = 'nada_para_analisar';
    }
  }
  // consistência: relações guardadas que continuam fazendo sentido (as duas memórias ativas e ainda parecidas) ficam um pouco mais fortes
  let reforcadas = 0;
  for (const s of D.sinapses.filter(ativa)) { const a = mm.get(s.a), b = mm.get(s.b); if (!a || !b || M.fora(a) || M.fora(b)) continue; const c = M.cos(a.vec, b.vec); if (c != null && c >= .75 && s.forca < .95) { s.forca = +Math.min(.95, s.forca + .02).toFixed(2); reforcadas++; } }
  const novas = D.sugestoes.filter(s => s.status === 'pendente' && !antes.has(s.sid));
  const rel = { id: novoId('R'), quando: agora(), automatica, ia, analisadas: l.length, contagens: cont, novas_sugestoes: novas.length, pendentes: D.sugestoes.filter(s => s.status === 'pendente').length, reforcadas,
    resumo: `Analisei ${l.length} memórias: ${novas.length} sugestão(ões) nova(s)${cont.sem_classificacao ? `, ${cont.sem_classificacao} sem classificação` : ''}${cont.duplicadas ? `, ${cont.duplicadas} possível(is) duplicada(s)` : ''}${cont.conexoes ? `, ${cont.conexoes} conexão(ões) proposta(s)` : ''}${cont.contradicoes ? `, ${cont.contradicoes} possível(is) contradição(ões)` : ''}${cont.desatualizadas ? `, ${cont.desatualizadas} para revisar` : ''}${cont.regioes ? `, ${cont.regioes} região(ões) nova(s)` : ''}. Nada foi alterado: tudo espera a sua aprovação.` };
  D.relatorios.unshift(rel); D.relatorios = D.relatorios.slice(0, 20);
  D.ultimaConsolidacao = rel.quando; marcar('consolidacoes', 1, rel.resumo);
  gravar();
  return { ...rel, sugestoes: vistasSug(D.sugestoes.filter(s => s.status === 'pendente')) };
}
function vistasSug(l) { const mm = mapaMem(); return l.map(s => ({ ...s, textos: (s.ids || []).slice(0, 6).map(id => { const m = mm.get(id); return m ? curtoTxt(m.texto, 200) : '(já não existe)'; }), total_ids: (s.ids || []).length, tipo_nome: s.tipo_sinapse ? TIPOS[s.tipo_sinapse].nome : undefined })); }
async function cerebro_sugestoes({ status = 'pendente' } = {}) { ler(); return { sugestoes: vistasSug(D.sugestoes.filter(s => s.status === status).slice(-200)), relatorio: D.relatorios[0] || null }; }
function idsDaSugestao(sids) { ler(); return [...new Set([].concat(sids || []).flatMap(sid => (D.sugestoes.find(x => x.sid === sid) || {}).ids || []))]; }
function aplicarUma(s) {
  const mm = mapaMem(), pega = id => { const m = mm.get(id); if (!m) throw new Error('Uma das memórias já não existe; rode a Consolidação de novo.'); return m; };
  if (s.tipo === 'categoria') { const m = pega(s.ids[0]); M.hist(m, 'consolidacao', { campos: { categoria: [m.categoria, s.categoria] } }); m.categoria = s.categoria; m.atualizado = agora(); M.repor([m]); }
  else if (s.tipo === 'revisar') { const m = pega(s.ids[0]); M.hist(m, 'consolidacao', { campos: { status: [m.status || 'confirmado', 'desatualizado'] } }); m.status = 'desatualizado'; m.atualizado = agora(); M.repor([m]); }
  else if (s.tipo === 'regiao') { const ms = s.ids.map(id => mm.get(id)).filter(Boolean); for (const m of ms) { M.hist(m, 'consolidacao', { campos: { regiao: [m.regiao || null, s.regiao] } }); m.regiao = s.regiao; } M.repor(ms); }
  else if (s.tipo === 'projeto_nome') { const ms = s.ids.map(id => mm.get(id)).filter(Boolean); for (const m of ms) { M.hist(m, 'consolidacao', { campos: { projeto: [m.projeto, s.projeto] } }); m.projeto = s.projeto; } M.repor(ms); }
  else if (s.tipo === 'conexao') { pega(s.ids[0]); pega(s.ids[1]); addSinapse({ a: s.ids[0], b: s.ids[1], tipo: s.tipo_sinapse, motivo: s.motivo, origem: s.fonte === 'sonho' ? 'sonho' : 'consolidacao', confianca: Math.max(.6, s.confianca || .6), forca: .6 }); }
  else if (s.tipo === 'juntar') {
    // nunca apaga: a que fica é a mais usada (ou a mais antiga); as outras ficam ARQUIVADAS e ligadas por "evolução"
    const ms = s.ids.map(pega), fica = ms.slice().sort((a, b) => (b.usos || 0) - (a.usos || 0) || a.criado.localeCompare(b.criado))[0];
    for (const m of ms.filter(x => x !== fica)) { M.hist(m, 'consolidacao', { campos: { status: [m.status || 'confirmado', 'arquivado'] }, nota: 'repetida de ' + fica.id }); m.status = 'arquivado'; m.atualizado = agora(); addSinapse({ a: m.id, b: fica.id, tipo: 'evolucao', motivo: 'Repetida: juntada nesta memória na consolidação.', origem: 'consolidacao', confianca: .9, forca: .6 }); }
    fica.usos = ms.reduce((n, m) => n + (m.usos || 0), 0); fica.atualizado = agora(); M.repor(ms);
  }
  else if (s.tipo === 'ideia') { M.TOOLS.memoria_salvar({ texto: s.texto, categoria: 'ideia', projeto: s.projeto || '', origem: { tipo: 'sonho', ref: s.sonho }, derivada: true }).catch(() => {}); }
  else throw new Error('Tipo de sugestão desconhecido.');
  s.status = 'aplicada'; s.decidido = agora();
}
async function cerebro_sugestao({ sid, acao = 'aplicar' } = {}) {
  ler(); const s = D.sugestoes.find(x => x.sid === sid && x.status === 'pendente'); if (!s) throw new Error('Essa sugestão já não está pendente.');
  if (acao === 'rejeitar') { s.status = 'rejeitada'; s.decidido = agora(); if (s.tipo === 'conexao') addSinapse({ a: s.ids[0], b: s.ids[1], tipo: s.tipo_sinapse, motivo: 'Rejeitada por você.', origem: 'consolidacao', status: 'rejeitada', confianca: 0, forca: 0 }); gravar(); return { ok: true, rejeitada: true }; }
  aplicarUma(s); gravar();
  return { ok: true, aplicada: s.tipo, resumo: resumoSug(s) };
}
const resumoSug = s => ({ categoria: 'mudança de tipo', revisar: 'memória marcada como desatualizada', regiao: `região "${s.regiao}" (${(s.ids || []).length} memórias)`, projeto_nome: `projeto "${s.de}" → "${s.projeto}"`, conexao: `conexão ${s.tipo_sinapse ? TIPOS[s.tipo_sinapse].nome.toLowerCase() : ''}`, juntar: `junção de ${(s.ids || []).length} memórias (as repetidas ficam arquivadas)`, ideia: 'ideia guardada como hipótese' }[s.tipo] || s.tipo);
async function cerebro_aplicar_lote({ sids } = {}) {
  ler(); const l = [].concat(sids || []).map(sid => D.sugestoes.find(x => x.sid === sid && x.status === 'pendente')).filter(Boolean);
  if (!l.length) throw new Error('Nenhuma sugestão pendente selecionada.');
  const copia = backup('antes-de-aplicar-' + l.length + '-sugestoes');
  const feitas = [], erros = [];
  for (const s of l) { try { aplicarUma(s); feitas.push(resumoSug(s)); } catch (e) { erros.push(e.message); } }
  gravar();
  return { aplicadas: feitas.length, erros: erros.length ? erros : undefined, copia_de_seguranca: copia, resumo: `${feitas.length} sugestão(ões) aplicada(s)` };
}

/* ---------------- Neural Dreaming ---------------- */
const STOPX = new Set(['projeto', 'sistema', 'usar', 'usamos', 'quando', 'sobre', 'porque', 'pelo', 'pela', 'para', 'ainda', 'sempre', 'agora', 'depois', 'tambem', 'muito', 'fazer', 'feito', 'todos', 'todas', 'cada', 'entre', 'mesmo', 'mesma', 'outro', 'outra', 'esta', 'este', 'tudo', 'nada', 'algo', 'onde', 'qual', 'quais', 'versao', 'usuario', 'gustavo']);
function sonhoPorRegras(l) {
  const out = [], pj = [...new Set(l.map(m => m.projeto).filter(Boolean))];
  // assuntos recorrentes entre projetos
  const porTok = new Map();
  for (const m of l.filter(m => m.projeto)) for (const w of new Set(M.tokens(m.texto).filter(w => w.length >= 4 && !STOPX.has(w) && !/^\d/.test(w) && !pj.some(p => N(p).includes(w))))) { if (!porTok.has(w)) porTok.set(w, []); porTok.get(w).push(m); }
  for (const [w, ms] of [...porTok.entries()].filter(([, ms]) => ms.length >= 3 && new Set(ms.map(m => m.projeto)).size >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 4)) {
    const ps = [...new Set(ms.map(m => m.projeto))];
    const sol = ms.filter(m => m.categoria === 'problema_resolvido');
    out.push({ tipo: sol.length ? 'solucao_reutilizavel' : 'assunto_recorrente', titulo: `"${w}" aparece em ${ps.length} projetos`, texto: sol.length ? `Há experiência resolvida sobre "${w}" no ${sol[0].projeto}, e o assunto também aparece em ${ps.filter(p => p !== sol[0].projeto).join(', ')}. Pode haver uma solução reutilizável (confira se as regras de cada projeto permitem).` : `O assunto "${w}" se repete em ${ps.join(', ')} (${ms.length} memórias). Pode valer um módulo ou procedimento comum.`, base: ms.slice(0, 8).map(m => m.id), confianca: .4, via: 'regras' });
  }
  // lacunas: projeto sem tecnologia/decisão registrada
  for (const p of pj) { const ms = l.filter(m => m.projeto === p); if (ms.length >= 4 && !ms.some(m => ['tecnologia', 'decisao_tecnica'].includes(m.categoria))) out.push({ tipo: 'lacuna', titulo: `Falta registrar as tecnologias do ${p}`, texto: `O ${p} tem ${ms.length} memórias, mas nenhuma diz que tecnologias ou decisões técnicas ele usa.`, base: ms.slice(0, 5).map(m => m.id), confianca: .7, via: 'regras' }); }
  // possíveis contradições: mesmo projeto e tipo, significado muito parecido, números diferentes
  const cv = l.filter(m => M.validVec(m.vec));
  for (let i = 0; i < cv.length && out.length < 14; i++) for (let j = i + 1; j < cv.length; j++) { const a = cv[i], b = cv[j]; if (a.categoria !== b.categoria || N(a.projeto) !== N(b.projeto) || a.vec.length !== b.vec.length) continue; const c = M.cos(a.vec, b.vec); if (c >= .88 && numeros(a.texto) && numeros(b.texto) && numeros(a.texto) !== numeros(b.texto)) { out.push({ tipo: 'contradicao', titulo: 'Possível contradição', texto: `"${curtoTxt(a.texto, 80)}" e "${curtoTxt(b.texto, 80)}" falam do mesmo assunto com números diferentes.`, base: [a.id, b.id], confianca: .4, via: 'regras', sinapse: { a: a.id, b: b.id, tipo: 'contradicao', motivo: 'Mesmo assunto com números diferentes (achado no Neural Dreaming).' } }); break; } }
  return out;
}
async function cerebro_sonhar({ automatico = false } = {}) {
  ler();
  if (automatico) { if (D.ultimoSonho && Date.now() - Date.parse(D.ultimoSonho) < LIM.sonhar_auto_dias * 864e5) return { pulado: true, motivo: 'já sonhou nesta semana' }; }
  else if (!podeUsar('sonhar', LIM.sonhar_manual_dia)) throw new Error(`Limite de ${LIM.sonhar_manual_dia} sonhos por dia atingido (para não gastar a cota das IAs). Amanhã dá de novo.`);
  else usar('sonhar');
  const l = M.todas().filter(m => !M.fora(m) && m.categoria !== 'diario' && !M.privada(m)).sort((a, b) => (b.usos || 0) - (a.usos || 0) || (b.atualizado || b.criado).localeCompare(a.atualizado || a.criado)).slice(0, LIM.sonho_memorias);
  if (l.length < 4) return { descobertas: [], aviso: 'Ainda há poucas memórias para sonhar.' };
  let descobertas = sonhoPorRegras(l), via = 'regras';
  const j = await iaJson(sanit(`Você é o "sonho" de um assistente pessoal: reexamina a memória de longo prazo com calma, procurando o que não foi percebido nas conversas.
Procure: relações entre projetos, assuntos recorrentes, conhecimentos que se complementam, contradições, informações que FALTAM, soluções reutilizáveis e ideias de melhoria.
Regras: baseie TUDO em memórias reais (cite os ids em "base"); são HIPÓTESES, não fatos; não misture regras de negócio ou dados privados de projetos diferentes; nada de óbvio; no máximo 10.
Responda SÓ JSON: {"descobertas":[{"tipo":"relacao_projetos|assunto_recorrente|conhecimento_complementar|contradicao|lacuna|solucao_reutilizavel|ideia","titulo":"…","texto":"1-3 frases em português","base":["id"],"confianca":0.0,"sinapse":{"a":"id","b":"id","tipo":"dependencia|causa_efeito|contradicao|evolucao|experiencia|aprendizado|relacionada","motivo":"…"}}]}
("sinapse" só quando a descoberta for uma ligação clara entre duas memórias.)
MEMÓRIAS (id | tipo | projeto | data | texto):
${l.map(linhaMem).join('\n')}`));
  const mm = mapaMem();
  if (j && Array.isArray(j.descobertas)) {
    via = 'ia + regras';
    for (const d of j.descobertas.slice(0, 10)) {
      const base = (Array.isArray(d.base) ? d.base : []).filter(id => mm.has(id)).slice(0, 10);
      if (!base.length || !String(d.texto || '').trim()) continue;   // sem base real = descartada
      const x = { tipo: String(d.tipo || 'ideia').slice(0, 30), titulo: curtoTxt(d.titulo || 'Descoberta', 90), texto: String(d.texto).slice(0, 500), base, confianca: +Math.max(.1, Math.min(.8, +d.confianca || .4)).toFixed(2), via: 'ia' };
      if (d.sinapse && TIPOS[d.sinapse.tipo] && mm.has(d.sinapse.a) && mm.has(d.sinapse.b) && d.sinapse.a !== d.sinapse.b && base.includes(d.sinapse.a) && base.includes(d.sinapse.b)) x.sinapse = { a: d.sinapse.a, b: d.sinapse.b, tipo: d.sinapse.tipo, motivo: String(d.sinapse.motivo || x.texto).slice(0, 300) };
      descobertas.push(x);
    }
  }
  const sonho = { id: novoId('D'), quando: agora(), automatico, via, memorias_analisadas: l.length, descobertas: descobertas.map(d => ({ ...d, status: 'hipotese' })) };
  // as ligações e as ideias viram SUGESTÕES (nada muda sozinho)
  for (const d of sonho.descobertas) {
    if (d.sinapse) { const s = addSug({ tipo: 'conexao', ids: [d.sinapse.a, d.sinapse.b], tipo_sinapse: d.sinapse.tipo, motivo: d.sinapse.motivo, confianca: Math.min(.6, d.confianca), fonte: 'sonho', sonho: sonho.id }); if (s) d.sugestao = s.sid; }
    else if (['ideia', 'solucao_reutilizavel', 'conhecimento_complementar', 'relacao_projetos'].includes(d.tipo)) { const s = addSug({ tipo: 'ideia', ids: d.base, texto: `${d.titulo}: ${d.texto}`, motivo: 'Hipótese do Neural Dreaming. Aplicar = guardar como ideia (marcada como hipótese).', fonte: 'sonho', sonho: sonho.id }); if (s) d.sugestao = s.sid; }
  }
  D.sonhos.unshift(sonho); D.sonhos = D.sonhos.slice(0, 10); D.ultimoSonho = sonho.quando;
  marcar('consolidacoes', 0, `Neural Dreaming: ${sonho.descobertas.length} descoberta(s)`);
  gravar();
  return { ...sonho, aviso: 'Tudo aqui são hipóteses (possíveis descobertas), não fatos confirmados. Nada foi alterado.' + (via === 'regras' ? ' (Sem IA disponível agora: usei só regras.)' : '') };
}
async function cerebro_sonhos() { ler(); return { sonhos: D.sonhos, ultimo: D.ultimoSonho || null }; }

/* ---------------- Neural Evolution ---------------- */
async function cerebro_evolucao({ de, ate } = {}) {
  ler(); fotoDoDia();
  const l = M.todas();
  const fim = ate || hoje(), ini = de || diaDe(Date.now() - 90 * 864e5);
  // série: total por dia reconstruído das datas de criação (memórias apagadas não aparecem) + o que foi registrado no dia
  const criadasAte = d => l.filter(m => diaDe(m.criado) <= d).length;
  const dias = []; for (let t = Date.parse(ini + 'T12:00:00'); diaDe(t) <= fim; t += 864e5) dias.push(diaDe(t));
  const serie = dias.map(d => { const x = D.dias[d] || {}; return { dia: d, total: x.foto ? x.foto.total : criadasAte(d), total_reconstruido: !x.foto || undefined, sinapses: x.foto ? x.foto.sinapses : undefined, novas: x.novas != null ? x.novas : l.filter(m => diaDe(m.criado) === d).length, editadas: x.editadas || 0, usadas: x.usadas || 0, arquivadas: x.arquivadas || 0, apagadas: x.apagadas || 0, sinapses_novas: x.sinapses || 0, consolidacoes: x.consolidacoes || 0, eventos: x.eventos || [] }; });
  const soma = (k, ds = serie) => ds.reduce((n, x) => n + (x[k] || 0), 0);
  const ponto = d => { const x = (D.dias[d] || {}).foto; return x ? { dia: d, ...x } : { dia: d, total: criadasAte(d), reconstruido: true }; };
  const regs = {}, cats = {};
  for (const d of dias) { const x = D.dias[d]; if (!x) continue; for (const [r, n] of Object.entries(x.regioes || {})) regs[r] = (regs[r] || 0) + n; for (const [c, n] of Object.entries(x.cats || {})) cats[c] = (cats[c] || 0) + n; }
  for (const m of l) { const d = diaDe(m.criado); if (d >= ini && d <= fim && !(D.dias[d] && D.dias[d].cats)) cats[m.categoria] = (cats[m.categoria] || 0) + 1; }
  const a = ponto(ini), b = ponto(fim);
  return {
    de: ini, ate: fim, serie, registro_desde: D.desde,
    comparacao: { inicio: a, fim: b, memorias: b.total - a.total, sinapses: a.sinapses != null && b.sinapses != null ? b.sinapses - a.sinapses : null },
    indicadores: {
      novas: soma('novas'), editadas: soma('editadas'), usadas: soma('usadas'), arquivadas: soma('arquivadas'), apagadas: soma('apagadas'), sinapses_novas: soma('sinapses_novas'), consolidacoes: soma('consolidacoes'),
      regioes_mais_ativas: Object.entries(regs).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([nome, n]) => ({ nome, atividade: n })),
      categorias_que_mais_cresceram: Object.entries(cats).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([c, n]) => ({ categoria: c, nome: NOME_CAT[c] || c, novas: n })),
      mais_usadas: l.filter(m => !M.fora(m)).sort((x, y) => (y.usos || 0) - (x.usos || 0)).slice(0, 6).filter(m => m.usos).map(m => ({ id: m.id, texto: curtoTxt(m.texto, 100), usos: m.usos })),
      regioes_novas: Object.keys(b.por_regiao || {}).filter(r => a.por_regiao && !(r in a.por_regiao)),
    },
    nota: 'Os números mostram atividade real (memórias guardadas, usadas, editadas e conexões), não "inteligência". Antes do cérebro neural, o total é reconstruído pelas datas de criação.',
  };
}

/* ---------------- configuração e rotina automática ---------------- */
async function cerebro_config({ consolidar_auto, sonhar_auto, sonhar_ocioso, auto_bloqueadas } = {}) {
  const c = cfg();
  if (consolidar_auto != null) c.consolidarAuto = ['desligado', 'diario', 'semanal'].includes(consolidar_auto) ? consolidar_auto : 'desligado';
  if (sonhar_auto != null) c.sonharAuto = !!sonhar_auto;
  if (sonhar_ocioso != null) c.sonharOcioso = !!sonhar_ocioso;
  if (Array.isArray(auto_bloqueadas)) { require('./tools').getConfig().memoriaAutoBloqueadas = auto_bloqueadas.filter(x => M.CATS.includes(x)); }
  salvarCfg();
  ler();
  return { consolidar_auto: c.consolidarAuto || 'desligado', sonhar_auto: !!c.sonharAuto, sonhar_ocioso: !!c.sonharOcioso, auto_bloqueadas: (require('./tools').getConfig().memoriaAutoBloqueadas || []),
    ultima_consolidacao: D.ultimaConsolidacao || null, ultimo_sonho: D.ultimoSonho || null, limites: { ia_na_consolidacao_por_dia: LIM.consolidar_ia_dia, sonhos_manuais_por_dia: LIM.sonhar_manual_dia, sonho_automatico: 'no máximo 1 por semana', memorias_por_sonho: LIM.sonho_memorias },
    categorias: M.CATS.map(c => ({ id: c, nome: NOME_CAT[c] || c })) };
}
function ocioso() { try { return electron && electron.powerMonitor ? electron.powerMonitor.getSystemIdleTime() >= 15 * 60 : false; } catch (_) { return false; } }
async function rotina() {
  ler(); fotoDoDia(); limparCurto();
  const c = cfg();
  const desde = D.ultimaConsolidacao ? Date.now() - Date.parse(D.ultimaConsolidacao) : Infinity;
  if ((c.consolidarAuto === 'diario' && desde > 864e5) || (c.consolidarAuto === 'semanal' && desde > 7 * 864e5)) {
    const r = await cerebro_consolidar({ com_ia: false, automatica: true });   // automática: só regras, sem gastar IA
    if (r.novas_sugestoes) try { require('./tools').pushEvent('cerebro_consolidacao', `Consolidação da memória: ${r.novas_sugestoes} sugestão(ões) nova(s) esperando você no cérebro (nada foi alterado).`); } catch (_) {}
  }
  if (c.sonharAuto && (!c.sonharOcioso || ocioso())) {
    const r = await cerebro_sonhar({ automatico: true }).catch(() => null);
    if (r && !r.pulado && r.descobertas && r.descobertas.length) try { require('./tools').pushEvent('cerebro_sonho', `Neural Dreaming: ${r.descobertas.length} possível(is) descoberta(s) na memória (hipóteses, nada foi alterado).`); } catch (_) {}
  }
}
let timer = null;
function iniciar() { if (timer) return; try { ler(); } catch (_) {} setTimeout(() => rotina().catch(() => {}), 60e3).unref?.(); timer = setInterval(() => rotina().catch(() => {}), 30 * 60e3); if (timer.unref) timer.unref(); }

/* ---------------- exportar ---------------- */
async function cerebro_exportar({ pasta } = {}) {
  const tools = require('./tools'); ler();
  const d0 = tools.checkAllowed(tools.resolvePath(pasta || 'documentos')); fs.mkdirSync(d0, { recursive: true });
  let f = path.join(d0, `NOVA - cerebro ${hoje()}.json`); for (let i = 2; fs.existsSync(f); i++) f = path.join(d0, `NOVA - cerebro ${hoje()} (${i}).json`);
  const mem = M.todas().filter(m => !M.privada(m)).map(m => { const c = { ...m }; delete c.vec; return c; });
  fs.writeFileSync(f, JSON.stringify({ exportado: agora(), aviso: 'Memórias pessoais/sensíveis ficaram de fora.', memorias: mem, sinapses: D.sinapses.filter(s => s.status !== 'rejeitada' && mem.some(m => m.id === s.a) && mem.some(m => m.id === s.b)) }, null, 1));
  return { salvo: f, memorias: mem.length, fora: M.todas().length - mem.length };
}

// desfazer: foto das memórias envolvidas + todas as sinapses/sugestões (são pequenas) para repor exatamente
function foto(ids) { ler(); return { memorias: M.copiaDe(ids || []).map(m => { const c = { ...m }; delete c.vec; return c; }), sinapses: JSON.parse(JSON.stringify(D.sinapses)), sugestoes: JSON.parse(JSON.stringify(D.sugestoes)) }; }
function reporFoto(f) { ler(); if (f.memorias && f.memorias.length) M.repor(f.memorias); if (Array.isArray(f.sinapses)) D.sinapses = f.sinapses; if (Array.isArray(f.sugestoes)) D.sugestoes = f.sugestoes; gravar(); return { repostas: (f.memorias || []).length }; }

async function cerebro_status() { ler(); return { versao, sinapses: D.sinapses.filter(ativa).length, sugeridas: D.sinapses.filter(s => s.status === 'sugerida').length, sugestoes_pendentes: D.sugestoes.filter(s => s.status === 'pendente').length, ultima_consolidacao: D.ultimaConsolidacao || null, ultimo_sonho: D.ultimoSonho || null, tipos: TIPOS, categorias: NOME_CAT }; }

const TOOLS = { cerebro_neuronio, cerebro_conectar, cerebro_sinapse, memoria_lembrar, memoria_fontes, memoria_temporaria, memoria_promover, cerebro_camadas, cerebro_regioes, cerebro_saude, cerebro_consolidar, cerebro_sugestoes,
  cerebro_sugestao, cerebro_aplicar_lote, cerebro_sonhar, cerebro_sonhos, cerebro_evolucao, cerebro_config, cerebro_backups, cerebro_restaurar, cerebro_exportar, cerebro_status };
module.exports = { TOOLS, TIPOS, NOME_CAT, regiaoDe, sinapsesVisiveis, idsDaSugestao, foto, reporFoto, iniciar, versaoCerebro: () => versao,
  _t: { setDir: d => { DIR = d; D = null; }, rotina, backup, catPorRegras, sonhoPorRegras, LIM, fotoDoDia, recarregar: () => { D = null; } } };

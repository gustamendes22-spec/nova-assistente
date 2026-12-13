// NOVA — habilidades em arquivo: cada habilidade é um texto simples (.md) numa pasta, escrito por você (ou pela NOVA, a seu pedido).
// Formato:
//   # Modo estudo
//   quando eu disser: modo estudo; hora de estudar
//   ---
//   Abre o Notion, toca a playlist "Lofi" no Spotify e me lembra de beber água daqui a 1 hora.
// Diferente das rotinas (sequência fixa de ações), aqui a IA lê as instruções e decide como cumprir — dá para pedir coisas como
// "se for depois das 18h, …", "resume meus e-mails e…". As ações perigosas continuam pedindo confirmação como sempre.
const fs = require('fs');
const path = require('path');
const os = require('os');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
let DIR = null;
function dir() {
  if (!DIR) DIR = path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'habilidades');
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (_) {}
  const leia = path.join(DIR, 'LEIA-ME.txt');
  if (!fs.existsSync(leia)) try {
    fs.writeFileSync(leia, [
      'HABILIDADES DA NOVA',
      '',
      'Cada arquivo .md nesta pasta é uma habilidade. Escreva assim:',
      '',
      '# Modo estudo',
      'quando eu disser: modo estudo; hora de estudar',
      '---',
      'Abre o Notion, toca a playlist "Lofi" no Spotify e me lembra de beber água daqui a 1 hora.',
      '',
      'Depois é só dizer "Nova, modo estudo". Várias frases: separe com ponto e vírgula.',
      'Você também pode pedir por voz: "Nova, cria uma habilidade chamada modo estudo: quando eu disser ..., faça ...".',
      'As instruções são lidas pela IA; ações arriscadas continuam pedindo confirmação.',
    ].join('\r\n'));
  } catch (_) {}
  return DIR;
}
function setDir(d) { DIR = d; }
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[?.!,;:"“”]+/g, ' ').replace(/\s+/g, ' ').trim();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'habilidade';

// nível de pesquisa do especialista: rápida (uma busca), profunda (investigação) ou exaustiva (investigação maior)
// motor do especialista: as IAs grátis da NOVA (padrão), o Claude Code ou o Codex — com o modelo escolhido
function motorDe(v) { const x = norm(v); return /claude|anthropic/.test(x) ? 'claude' : /codex|gpt|openai|chatgpt/.test(x) ? 'codex' : 'nova'; }
const modeloDe = v => { const m = String(v || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9.\-]{1,40}$/.test(m) ? m : ''; };
// "usa o haiku", "passa pro luna": descobre o motor pelo modelo e troca o apelido pelo nome configurado
function resolverModelo(motor, modelo) {
  let m = String(modelo || '').trim().toLowerCase().replace(/^(o|a)\s+/, '').replace(/\s+/g, '-');
  let mt = motor ? motorDe(motor) : '';
  let cat = null; try { cat = require('./sistema-novo').modelos(); } catch (_) {}
  const ap = { luna: ['codex', 'leve'], terra: ['codex', 'rapido'], sol: ['codex', 'forte'], astra: ['codex', 'topo'], opus: ['claude', 'forte'], sonnet: ['claude', 'medio'], haiku: ['claude', 'leve'] };
  const k = Object.keys(ap).find(x => m === x || m.endsWith('-' + x) && !/\d/.test(m));
  if (k) { if (!mt) mt = ap[k][0]; if (mt === ap[k][0]) m = (cat && cat[mt] && cat[mt][ap[k][1]]) || (mt === 'claude' ? k : m === k ? { luna: 'gpt-6-luna', terra: 'gpt-6.1-terra', sol: 'gpt-6.2-sol', astra: 'gpt-6.2-astra' }[k] : m); }
  if (!mt && m) mt = /^claude-/.test(m) ? 'claude' : /^(gpt|o\d|codex)/.test(m) ? 'codex' : '';
  mt = mt || 'nova';
  const md = mt === 'nova' ? '' : modeloDe(m);
  if (mt !== 'nova' && m && !md) throw new Error(`Nome de modelo inválido: "${modelo}".`);
  return { mt, md };
}
function nivelDe(v) { const x = norm(v); return /exaust/.test(x) ? 'exaustiva' : /^(profunda|aprofundada|completa|sim)/.test(x) ? 'profunda' : 'rapida'; }
function ler(arquivo) {
  const txt = fs.readFileSync(path.join(dir(), arquivo), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const [cab, ...resto] = txt.split(/\n-{3,}\s*\n/);
  const nome = ((cab.match(/^#\s*(.+)$/m) || [])[1] || arquivo.replace(/\.md$/i, '')).trim();
  const fr = (cab.match(/^\s*(?:quando eu (?:disser|falar)|frases?|gatilhos?)\s*:\s*(.+)$/im) || [])[1] || nome;
  const frases = fr.split(/[;|]/).map(x => x.trim()).filter(Boolean).slice(0, 8);
  const campo = re => ((cab.match(new RegExp('^\\s*(?:' + re + ')\\s*:\\s*(.+)$', 'im')) || [])[1] || '').trim();
  const instrucoes = (resto.join('\n---\n') || cab.replace(/^#.*$/m, '').replace(/^\s*(?:quando eu (?:disser|falar)|frases?|gatilhos?)\s*:.*$/im, '')).trim();
  const h = { arquivo, nome, frases, instrucoes: instrucoes.slice(0, 4000) };
  // ESPECIALISTA: uma habilidade com identidade (função, agenda, ferramentas permitidas, limite por dia)
  if (/^(especialista|agente)$/i.test(campo('tipo'))) Object.assign(h, { tipo: 'especialista', funcao: campo('fun[cç][aã]o').slice(0, 200), agenda: campo('agenda').slice(0, 80),
    ferramentas: campo('ferramentas').split(/[,;]/).map(x => x.trim()).filter(x => /^[a-z0-9_]+$/.test(x)).slice(0, 30), limite_dia: Math.max(1, Math.min(48, +campo('limite(?: por| ao)? dia') || 6)),
    nivel: nivelDe(campo('pesquisa')), motor: motorDe(campo('motor')), modelo: modeloDe(campo('modelo')), limite_buscas: Math.max(0, Math.min(40, +campo('limite de buscas') || 0)) || null, fontes: campo('fontes(?: priorit[aá]rias)?').slice(0, 300) });
  if (h.tipo === 'especialista') h.profundo = h.nivel !== 'rapida';
  return h;
}
async function habilidades_listar() {
  let fsx = []; try { fsx = fs.readdirSync(dir()).filter(f => /\.md$/i.test(f)); } catch (_) {}
  const lista = [];
  for (const f of fsx) { try { const h = ler(f); if (h.instrucoes) lista.push(h); } catch (_) {} }
  return { pasta: dir(), habilidades: lista };
}
async function habilidade_salvar({ nome, frases, instrucoes } = {}) {
  nome = String(nome || '').replace(/[\r\n#]/g, ' ').trim().slice(0, 60);
  instrucoes = String(instrucoes || '').trim().slice(0, 4000);
  if (!nome) throw new Error('Diga o nome da habilidade.');
  if (instrucoes.length < 5) throw new Error('Diga o que a habilidade deve fazer.');
  const fr = (Array.isArray(frases) ? frases : String(frases || nome).split(/[;|]/)).map(x => String(x).replace(/[\r\n]/g, ' ').trim()).filter(Boolean).slice(0, 8);
  // frase repetida em outra habilidade confundiria qual executar
  const existentes = (await habilidades_listar()).habilidades;
  for (const h of existentes) for (const f of h.frases) if (fr.some(x => norm(x) === norm(f))) throw new Error(`A frase "${f}" já é usada pela habilidade "${h.nome}".`);
  // nunca sobrescreve: se o nome já existe, cria "nome-2.md"
  let base = slug(nome), arq = base + '.md', i = 2;
  while (fs.existsSync(path.join(dir(), arq))) arq = `${base}-${i++}.md`;
  fs.writeFileSync(path.join(dir(), arq), `# ${nome}\r\nquando eu disser: ${fr.join('; ')}\r\n---\r\n${instrucoes.replace(/\r?\n/g, '\r\n')}\r\n`, { flag: 'wx' });
  return { salva: nome, arquivo: arq, frases: fr, pasta: dir() };
}
const acha = async a => { const l = (await habilidades_listar()).habilidades; return l.find(h => h.arquivo === a.arquivo) || l.find(h => norm(h.nome) === norm(a.nome)) || l.find(h => a.nome && norm(h.nome).includes(norm(a.nome))); };
async function habilidade_apagar(a = {}) {
  const h = await acha(a); if (!h) throw new Error('Habilidade não encontrada.');
  const alvo = path.join(dir(), path.basename(h.arquivo));
  if (!(electron && electron.shell)) throw new Error('Só funciona dentro do app.');
  await electron.shell.trashItem(alvo);   // vai para a Lixeira (dá para recuperar); só arquivos da pasta de habilidades
  return { apagada: h.nome, para: 'Lixeira' };
}
async function habilidades_pasta() {
  const d = dir();
  if (electron && electron.shell) { await electron.shell.openPath(d); return { aberta: d }; }
  return { pasta: d };
}
const TOOLS = { habilidades_listar, habilidade_salvar, habilidade_apagar, habilidades_pasta };
// especialista: grava o arquivo com os campos extras (nunca sobrescreve; o usuário pode editar à mão depois)
async function especialista_salvar({ nome, funcao = '', frases, instrucoes, agenda = '', ferramentas = [], limite_dia = 6, profundo = false, nivel, limite_buscas, fontes, motor, modelo } = {}) {
  const { mt, md } = resolverModelo(motor, modelo);
  const nv = nivel ? nivelDe(nivel) : profundo ? 'profunda' : 'rapida';
  nome = String(nome || '').replace(/[\r\n#]/g, ' ').trim().slice(0, 60);
  instrucoes = String(instrucoes || '').trim().slice(0, 4000);
  if (!nome) throw new Error('Diga o nome do especialista.');
  if (instrucoes.length < 5) throw new Error('Diga o que o especialista deve fazer.');
  let ag = String(agenda || '').replace(/[\r\n]/g, ' ').trim().slice(0, 80);
  // só o horário ("08:00", "8h", "às 8 horas") = todo dia, escrito do jeito claro
  { const so = ag.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/^(?:(?:a|as) )?(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|hrs?|horas?)?$/); if (so && +so[1] < 24 && +(so[2] || 0) < 60) ag = `todo dia ${String(so[1]).padStart(2, '0')}:${so[2] || '00'}`; }
  if (ag && !require('./especialistas')._t.proxima(ag, Date.now())) throw new Error(`Não entendi a agenda "${ag}". Exemplos: "todo dia 08:00", "dias úteis 07:30", "toda segunda 09:00", "a cada 3 horas".`);
  const fe = (Array.isArray(ferramentas) ? ferramentas : String(ferramentas || '').split(/[,;]/)).map(x => String(x).trim()).filter(x => /^[a-z0-9_]+$/.test(x)).slice(0, 30);
  const fr = (Array.isArray(frases) ? frases : String(frases || nome).split(/[;|]/)).map(x => String(x).replace(/[\r\n]/g, ' ').trim()).filter(Boolean).slice(0, 8);
  const existentes = (await habilidades_listar()).habilidades;
  for (const h of existentes) for (const f of h.frases) if (fr.some(x => norm(x) === norm(f))) throw new Error(`A frase "${f}" já é usada por "${h.nome}".`);
  let base = 'especialista-' + slug(nome), arq = base + '.md', i = 2;
  while (fs.existsSync(path.join(dir(), arq))) arq = `${base}-${i++}.md`;
  const lim = Math.max(1, Math.min(48, +limite_dia || 6));
  fs.writeFileSync(path.join(dir(), arq), [`# ${nome}`, 'tipo: especialista', `função: ${String(funcao || '').replace(/[\r\n]/g, ' ').slice(0, 200)}`, `quando eu disser: ${fr.join('; ')}`,
    ...(ag ? [`agenda: ${ag}`] : []), ...(fe.length ? [`ferramentas: ${fe.join(', ')}`] : []), `limite por dia: ${lim}`, ...(nv !== 'rapida' ? ['pesquisa: ' + nv] : []), ...(+limite_buscas ? [`limite de buscas: ${Math.max(3, Math.min(40, +limite_buscas))}`] : []), ...(fontes ? [`fontes prioritárias: ${String(fontes).replace(/[\r\n]/g, ' ').slice(0, 300)}`] : []), ...(mt !== 'nova' ? [`motor: ${mt}`, ...(md ? [`modelo: ${md}`] : [])] : []), '---', instrucoes.replace(/\r?\n/g, '\r\n'), ''].join('\r\n'), { flag: 'wx' });
  return { salvo: nome, arquivo: arq, frases: fr, agenda: ag || null, ferramentas: fe, limite_dia: lim, profundo: nv !== 'rapida', nivel: nv, motor: mt, modelo: md || null };
}
TOOLS.especialista_salvar = especialista_salvar;
// muda agenda / pesquisa profunda / limite de um especialista já criado. Mexe só nessas linhas do cabeçalho;
// a versão anterior do arquivo fica guardada ao lado (.anterior) para dar para voltar.
async function especialista_ajustar({ arquivo, nome, agenda, profundo, limite_dia, nivel, limite_buscas, fontes, motor, modelo } = {}) {
  if (nivel === undefined && profundo !== undefined) nivel = profundo ? 'profunda' : 'rapida';
  const l = (await habilidades_listar()).habilidades.filter(h => h.tipo === 'especialista');
  const e = l.find(x => x.arquivo === arquivo) || l.find(x => norm(x.nome) === norm(nome)) || l.find(x => nome && norm(x.nome).includes(norm(nome)));
  if (!e) throw new Error('Especialista não encontrado.');
  const f = path.join(dir(), e.arquivo);
  const txt = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const i = txt.search(/\n-{3,}\s*\n/); if (i < 0) throw new Error('O arquivo do especialista está num formato que não reconheço.');
  let cab = txt.slice(0, i).split('\n'); const resto = txt.slice(i);
  const troca = (re, linha) => { const k = cab.findIndex(x => re.test(x)); if (linha == null) { if (k >= 0) cab.splice(k, 1); } else if (k >= 0) cab[k] = linha; else cab.push(linha); };
  const mud = {};
  if (agenda !== undefined) {
    let ag = String(agenda || '').replace(/[\r\n]/g, ' ').trim().slice(0, 80);
    const so = norm(ag).match(/^(?:(?:a|as) )?(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|hrs?|horas?)?$/); if (so && +so[1] < 24 && +(so[2] || 0) < 60) ag = `todo dia ${String(so[1]).padStart(2, '0')}:${so[2] || '00'}`;
    if (ag && !require('./especialistas')._t.proxima(ag, Date.now())) throw new Error(`Não entendi a agenda "${ag}". Exemplos: "todo dia 08:00", "dias úteis 07:30", "toda segunda 09:00", "a cada 3 horas".`);
    troca(/^\s*agenda\s*:/i, ag ? `agenda: ${ag}` : null); mud.agenda = ag || null;
  }
  if (nivel !== undefined) { const nv = nivelDe(nivel); troca(/^\s*pesquisa\s*:/i, nv !== 'rapida' ? 'pesquisa: ' + nv : null); mud.nivel = nv; mud.profundo = nv !== 'rapida'; }
  if (limite_buscas !== undefined) { const lb = +limite_buscas ? Math.max(3, Math.min(40, +limite_buscas)) : 0; troca(/^\s*limite de buscas\s*:/i, lb ? `limite de buscas: ${lb}` : null); mud.limite_buscas = lb || null; }
  if (fontes !== undefined) { const ft = String(fontes || '').replace(/[\r\n]/g, ' ').trim().slice(0, 300); troca(/^\s*fontes(?: priorit[aá]rias)?\s*:/i, ft ? `fontes prioritárias: ${ft}` : null); mud.fontes = ft; }
  if (motor !== undefined || modelo !== undefined) {
    const { mt, md } = modelo !== undefined && modelo !== '' ? resolverModelo(motor, modelo) : { mt: motor !== undefined ? motorDe(motor) : (e.motor || 'nova'), md: (motor === undefined || motorDe(motor) === e.motor) ? (e.modelo || '') : '' };
    troca(/^\s*motor\s*:/i, mt !== 'nova' ? 'motor: ' + mt : null); troca(/^\s*modelo\s*:/i, md ? 'modelo: ' + md : null); mud.motor = mt; mud.modelo = md || null;
  }
  if (limite_dia !== undefined) { const lim = Math.max(1, Math.min(48, +limite_dia || 6)); troca(/^\s*limite(?: por| ao)? dia\s*:/i, `limite por dia: ${lim}`); mud.limite_dia = lim; }
  if (!Object.keys(mud).length) throw new Error('Diga o que mudar: agenda, nível da pesquisa, motor/modelo, limite de buscas, fontes ou limite por dia.');
  fs.writeFileSync(f + '.anterior', txt.replace(/\n/g, '\r\n'));
  fs.writeFileSync(f, (cab.join('\n') + resto).replace(/\n/g, '\r\n'));
  return { nome: e.nome, arquivo: e.arquivo, ...mud };
}
TOOLS.especialista_ajustar = especialista_ajustar;
module.exports = { TOOLS, setDir, motorDe, modeloDe, resolverModelo, _t: { ler, norm, dir } };

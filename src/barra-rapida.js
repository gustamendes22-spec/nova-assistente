// NOVA — BARRA RÁPIDA: um atalho abre a barra por cima de qualquer programa e ele digita o que quer abrir ou fazer.
// Quem acha é o código, sem IA: programas, arquivos, pastas, sites, telas da NOVA, espaços, comandos, tarefas ensinadas, conta e lembrete.
// A IA só entra no último item ("Perguntar à NOVA"), se ele escolher. Janela e atalho: src/main.js; tela: public/barra.*
const fs = require('fs'), path = require('path');
const tools = require('./tools'), B = require('./pessoal-base');
const cfg = () => tools.getConfig(), T = (n, a) => tools.runTool(n, a);
let hooks = { pedir: null, copiar: null, atalho: null, abrirTela: null };
const setHooks = h => { hooks = { ...hooks, ...h }; };
const limpo = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const travada = () => { try { return require('./security').isLocked(); } catch (_) { return false; } };

/* ---------- o que existe para achar ---------- */
// mesmas telas do menu (AREAS do nova-cavalo.js; há teste que confere)
const TELAS = [['vitrine', 'Vitrine GSM', 'anuncio'], ['tecnico', 'Técnico', 'consertar'], ['placa', 'Reparo de placa', 'boardview esquema curto'], ['montador', 'Montar PC', 'orcamento'], ['cotacao', 'Cotação', 'preco'], ['operador', 'Operador', ''], ['trabalho', 'Modo trabalho', 'sistema'], ['especialistas', 'Especialistas', ''],
  ['pesquisa', 'Pesquisa', ''], ['autopilot', 'Autopilot', 'rotinas vigias'], ['controle', 'Central de Controle', ''], ['navegando', 'Navegando', ''], ['agenda', 'Agenda', 'compromissos'], ['comunicacoes', 'Mensagens', 'email'], ['ideias', 'Ideias', ''], ['compras', 'Listas de compras', 'mercado'],
  ['precos', 'Preços vigiados', ''], ['viagens', 'Viagens', ''], ['diario', 'Diário', ''], ['plano', 'Modo estudo', 'aulas'], ['cartoes', 'Revisar cartões', ''], ['configurar', 'Configurar a NOVA', 'ajustes'], ['memoria', 'Memória', ''], ['registro', 'Registro', ''], ['automacao', 'Automação', 'regras espacos comandos']];
const WINDOWS = [['Bloquear a tela', 'bloquear'], ['Esvaziar a Lixeira', 'lixeira', 'apagar'], ['Configurações do Windows', 'ms-settings:', 'painel de controle'], ['Wi-Fi', 'ms-settings:network-wifi', 'internet rede'], ['Bluetooth', 'ms-settings:bluetooth'], ['Som', 'ms-settings:sound', 'volume audio'], ['Tela e brilho', 'ms-settings:display', 'monitor resolucao'],
  ['Impressoras', 'ms-settings:printers', 'scanner'], ['Aplicativos instalados', 'ms-settings:appsfeatures', 'desinstalar'], ['Windows Update', 'ms-settings:windowsupdate', 'atualizar'], ['Recortar a tela', 'ms-screenclip:', 'print captura'], ['Gerenciador de Tarefas', 'taskmgr', 'processos']];
const SITES = [['YouTube', 'https://www.youtube.com'], ['Gmail', 'https://mail.google.com'], ['Google Drive', 'https://drive.google.com'], ['Mercado Livre', 'https://www.mercadolivre.com.br'], ['WhatsApp Web', 'https://web.whatsapp.com'], ['Google Tradutor', 'https://translate.google.com'], ['Google Maps', 'https://www.google.com/maps'], ['ChatGPT', 'https://chatgpt.com'], ['Claude', 'https://claude.ai'], ['GitHub', 'https://github.com'], ['Instagram', 'https://www.instagram.com']];
const PASTAS = [['Área de Trabalho', 'desktop'], ['Documentos', 'documentos'], ['Downloads', 'downloads'], ['Imagens', 'imagens'], ['Músicas', 'musicas'], ['Vídeos', 'videos']];

// arquivos e pastas dele: uma lista em memória, refeita de vez em quando (nunca lê o conteúdo)
const FORA = /^(node_modules|appdata|\$recycle\.bin|system volume information|__pycache__|venv|\.git|dist|build|cache)$/i, TETO = 60000;
let indice = { lista: [], quando: 0 }, lendo = null;
function reler(max = 180e3) {
  if (lendo || Date.now() - indice.quando < max) return lendo || Promise.resolve();
  return lendo = (async () => {
    const k = tools.knownFolders(), fila = ['desktop', 'documentos', 'downloads', 'imagens', 'videos', 'musicas'].map(x => [k[x], 0]), vi = new Set(), L = [];
    for (const r of cfg().allowedRoots || []) if (r !== k.home) fila.push([r, 0]);
    while (fila.length && L.length < TETO) {
      const [dir, f] = fila.shift(); if (!dir || vi.has(dir.toLowerCase())) continue; vi.add(dir.toLowerCase());
      let es; try { es = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (_) { continue; }
      for (const e of es) { if (/^[.~$]/.test(e.name) || /^(desktop\.ini|thumbs\.db)$/i.test(e.name) || /\.(crdownload|part|tmp)$/i.test(e.name)) continue; const d = e.isDirectory(); if (d && FORA.test(e.name)) continue;
        const p = path.join(dir, e.name); L.push({ n: e.name, b: limpo(e.name), p, d }); if (d && f < 5) fila.push([p, f + 1]); if (L.length >= TETO) break; }
    }
    indice = { lista: L, quando: Date.now() };
  })().finally(() => { lendo = null; });
}

/* ---------- conta e lembrete ---------- */
// "129,90 x 3", "1.299,90 / 12", "15% de 200", "(10+5)*2". Só contas: qualquer letra fora de "x" e "de" devolve null.
function conta(txt) {
  let s = limpo(txt).replace(/^quanto e |^=/, '').replace(/r\$/g, '').replace(/\?$/, '').replace(/(\d)\s*[x×]\s*(?=[\d(])/g, '$1*').replace(/÷| dividido por /g, '/').replace(/ vezes /g, '*').replace(/ mais /g, '+').replace(/ menos /g, '-').replace(/ por cento/g, '%').replace(/%\s*(?:de)\s*/g, '%*').replace(/\s/g, '');
  if (!/^[\d.,+\-*/()%]+$/.test(s) || !/\d[%)]*[+\-*/]/.test(s)) return null;
  const P = s.match(/\d[\d.,]*|[+\-*/()%]/g); let i = 0;
  const num = t => { if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); if (!/^\d+(\.\d+)?$/.test(t)) throw 0; return +t; };
  const atomo = () => { let v; const t = P[i++]; if (t === '(') { v = soma(); if (P[i++] !== ')') throw 0; } else if (t === '-') return -atomo(); else v = num(t || ''); while (P[i] === '%') { i++; v /= 100; } return v; };
  const vezes = () => { let v = atomo(); while (P[i] === '*' || P[i] === '/') { const o = P[i++], b = atomo(); v = o === '*' ? v * b : v / b; } return v; };
  // "200 + 10%" é 220: a porcentagem é do que veio antes
  const soma = () => { let v = vezes(); while (P[i] === '+' || P[i] === '-') { const o = P[i++], j = i, b0 = vezes(), b = i === j + 2 && P[j + 1] === '%' ? v * b0 : b0; v = o === '+' ? v + b : v - b; } return v; };
  try { const v = soma(); if (i < P.length || !isFinite(v)) return null; const r = Math.round(v * 1e6) / 1e6, c = Math.round(r * 100) / 100 === r; return r.toLocaleString('pt-BR', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: c ? 2 : 6 }); } catch (_) { return null; }
}
// "lembra de ligar amanhã às 9h", "lembrete pagar a conta dia 10", "lembra em 20 minutos de ver o forno" → { texto, data_hora | em_minutos, repetir, quando } | { texto, falta }
function lembrete(txt, agora = new Date()) {
  const m = String(txt || '').trim().match(/^(?:me\s+)?(?:lembra(?:r|-me)?|lembre(?:-me)?|lembrete)(?:\s+me)?(?:\s+(?:de|para|pra|que|:))?\s+(.{3,})$/i); if (!m) return null; let t = m[1].trim();
  const r = /\b(?:daqui a|em|daqui)\s+(\d{1,3}|uma?|duas|meia)\s*(min(?:uto)?s?|h(?:oras?)?)\b/i, x = t.match(r), M = s => s.replace(/[\s,]+/g, ' ').trim().replace(/^(?:de|para|pra|que)\s+/i, '').replace(/^\p{Ll}/u, c => c.toUpperCase());
  if (x) { const q = { um: 1, uma: 1, duas: 2, meia: .5 }[x[1].toLowerCase()] || +x[1], min = Math.round(/^h/i.test(x[2]) ? q * 60 : q), texto = M(t.replace(r, ' ')); return texto && min ? { texto, em_minutos: min, quando: `daqui a ${min} min` } : null; }
  const hoje = B.dia(agora), f = require('../public/agenda-frase').agendaFrase(t, hoje), texto = M(f.titulo || t); if (!f.data && !f.hora) return { texto, falta: true };
  let data = f.data || hoje; const hora = f.hora || '09:00'; if (!f.data && new Date(`${data}T${hora}:00`) <= agora) data = B.somaDias(data, 1); if (new Date(`${data}T${hora}:00`) <= agora) return { texto, falta: true };
  const so = f.repetir === 'mensal' ? ', só desta vez' : '', rep = { diario: 'diario', semanal: 'semanal', dias_uteis: 'dias_uteis' }[f.repetir]; return { texto, data_hora: `${data}T${hora}:00`, repetir: rep, quando: `${data === hoje ? 'hoje' : data === B.somaDias(hoje, 1) ? 'amanhã' : B.doDia(data).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })} às ${hora}${so}` };
}

/* ---------- achar ---------- */
const dados = () => { const d = B.ler('barra', { usos: {} }); d.usos ||= {}; return d; };
const chave = i => i.acao + '|' + limpo(i.alvo || i.nome);
function usar(i) { if (!/^(abrir|site|programa|tela|windows|espaco|comando|ensinada)$/.test(i.acao)) return; const d = dados(), k = chave(i), u = d.usos[k] || { n: 0 }; d.usos[k] = { n: u.n + 1, t: Date.now(), i: { nome: i.nome, tipo: i.tipo, acao: i.acao, alvo: i.alvo } };
  const ks = Object.keys(d.usos); if (ks.length > 150) delete d.usos[ks.sort((a, b) => d.usos[a].t - d.usos[b].t)[0]]; B.gravar('barra', d); }
// usado muito e há pouco vale mais; em 30 dias sem usar, vale a metade
const peso = u => u ? u.n * Math.pow(.5, (Date.now() - u.t) / 2592e6) : 0;
// 0 começa igual, 1 uma palavra começa, 2 as iniciais, 3 está no meio, 4 todas as palavras soltas, 9 nada
function nota(nome, f) { const a = limpo(nome); if (a.startsWith(f)) return 0; if (f.length > 3 && a.replace(/[\s-]/g, '').startsWith(f.replace(/[\s-]/g, ''))) return 0;   // "corel draw" é o CorelDRAW
  const p = a.split(/[\s._\-()]+/).filter(Boolean); if (p.some(x => x.startsWith(f)) || a.includes(' ' + f)) return 1; if (f.length > 1 && p.map(x => x[0]).join('').startsWith(f)) return 2; if (f.length > 1 && a.includes(f)) return 3; const q = f.split(' '); return q.length > 1 && q.every(w => a.includes(w)) ? 4 : 9; }
const tenta = (m, f) => { try { return f(require(m)) || []; } catch (_) { return []; } };
async function fixos() {
  const k = tools.knownFolders(), L = [], poe = (nome, tipo, acao, alvo, mais = '') => L.push({ nome, tipo, acao, alvo, mais: limpo(mais) });
  for (const a of await tools.programas()) poe(a.Name, 'Programa', 'programa', a.Name);
  for (const a of (cfg().robo || {}).atalhos || []) { const u = /^https?:/i.test(a.alvo); poe(a.nome, u ? 'Site' : 'Atalho do robô', u ? 'site' : 'atalho', u ? a.alvo : a.nome); }
  for (const [n, u] of SITES) poe(n, 'Site', 'site', u); for (const [id, n, m] of TELAS) poe(n, 'Tela da NOVA', 'tela', id, m); for (const [n, a, m] of WINDOWS) poe(n, a === 'lixeira' ? 'Windows, pergunta antes' : 'Windows', 'windows', a, m); for (const [n, id] of PASTAS) poe(n, 'Pasta', 'abrir', k[id]);
  for (const e of tenta('./espacos', x => x.nomes())) poe('Espaço ' + e, 'Espaço de trabalho', 'espaco', e, 'modo ' + e);
  for (const c of tenta('./comandos', x => x.nomes())) poe(c, 'Meu comando', 'comando', c); for (const n of tenta('./aprender', x => x.nomes())) poe(n, 'Tarefa ensinada', 'ensinada', n);
  for (const r of tenta('./regras', x => x.paraBarra())) poe(r.nome, 'Regra', 'regra', r.alvo);
  return L;
}
const SITE = /^(?:https?:\/\/)?(?:[\w-]+\.)+(?:com|br|net|org|io|dev|app|ai|gov|edu|me|tv)(?:\/\S*)?$/i;
let ultimos = new Map(), nId = 0;
const devolve = l => { ultimos = new Map(); return l.map(i => { const id = 'b' + ++nId; ultimos.set(id, i); return { id, nome: i.nome, tipo: i.tipo, ...(i.onde ? { onde: i.onde } : {}) }; }); };
// o que ajuda quem transcreve a escrever certo: os programas dele, os que mais usa primeiro
async function dicas() { const d = dados(), u = Object.values(d.usos).sort((a, b) => peso(b) - peso(a)).map(x => x.i.nome), p = (await tools.programas()).map(a => a.Name).filter(n => n.length < 28 && !/uninstall|desinstalar|readme|help|ajuda/i.test(n)); return 'Abre o ' + [...new Set([...u.slice(0, 15), ...p])].join(', ').slice(0, 560) + '.'; }
// falado: sem "abre o", sem ponto no fim, e com erro pequeno de transcrição ("espotifai", "fotoshop")
const daFala = t => String(t).replace(/^(?:(?:ei|oi|ok|nova|por favor)[, ]+)+/i, '').replace(/^(?:(?:eu )?(?:quero|queria)(?: que (?:voc[êe] )?)?|pode)\s+/i, '').replace(/^(?:abr[aei]r?|inici[ae]|entr[ae] n?[oa]?|mostra|procura|acha|vai (?:no|na|para o|pro))\s+(?:(?:o|a|os|as|no|na|um|uma)\s+)?(?:(?:programa|aplicativo|app|arquivo|site|pasta (?:de |do |da )?)\s*)?/i, '').replace(/[.!?,\s]+$/, '').trim();
async function barra_buscar({ texto = '', voz = false } = {}) {
  if (travada()) throw new Error('A NOVA está bloqueada.');
  const dito = String(texto).trim().slice(0, 300), q = voz && !conta(dito) && !lembrete(dito) ? daFala(dito) || dito : dito, f = limpo(q).replace(/^(?:abr[ea]|abrir|ir para)\s+(?:[oa]s?\s+)?/, ''); reler().catch(() => {}); const d = dados(), L = await fixos();
  if (!f) {
    const u = Object.values(d.usos).sort((a, b) => peso(b) - peso(a)).map(x => x.i).filter(i => !/^(espaco|comando|ensinada|programa)$/.test(i.acao) || L.some(x => x.acao === i.acao && x.alvo === i.alvo)).slice(0, 6), tem = new Set(u.map(chave));
    for (const n of ['WhatsApp', 'Google Chrome', 'Spotify', 'Excel', 'Agenda', 'Downloads', 'Automação']) { if (u.length >= 5) break; const i = L.find(x => limpo(x.nome) === limpo(n)) || (L.find(x => x.acao === 'programa' && limpo(x.nome).startsWith(limpo(n)))); if (i && !tem.has(chave(i))) { u.push(i); tem.add(chave(i)); } }
    return { titulo: Object.keys(d.usos).length ? 'O que você mais usa' : 'Para começar', itens: devolve(u) };
  }
  const r = [], c = conta(q), l = lembrete(q);
  if (c) r.push({ nome: c, tipo: 'Conta: Enter copia', acao: 'copiar', alvo: c });
  if (l) r.push(l.falta ? { nome: l.texto, tipo: 'Lembrete: diga também o dia ou a hora', acao: 'nada', alvo: 'Diga também o dia ou a hora. Por exemplo: lembra de ligar amanhã às 9h.' } : { nome: `${l.texto}, ${l.quando}`, tipo: 'Criar lembrete', acao: 'lembrete', alvo: l });
  if (SITE.test(q)) r.push({ nome: q, tipo: 'Abrir o site', acao: 'site', alvo: /^https?:/i.test(q) ? q : 'https://' + q });
  if (!c && !l) {
    const P = L.map(i => { let p = nota(i.nome, f); if (p > 3 && i.mais && nota(i.mais, f) < 2) p = 3; return { i, p, u: peso(d.usos[chave(i)]), k: 0 }; }).filter(x => x.p < 9);
    const dw = tools.knownFolders().downloads;
    for (const a of indice.lista) { const p = nota(a.n, f); if (p < 9 && (f.length > 1 || p === 0)) { const i = { nome: a.n, tipo: a.d ? 'Pasta' : 'Arquivo', acao: 'abrir', alvo: a.p, onde: path.basename(path.dirname(a.p)) }; P.push({ i, p, u: peso(d.usos[chave(i)]), k: a.d ? 1 : path.dirname(a.p) === dw ? 2 : 3 }); } }
    // o que ele usa sobe um degrau; depois programa e tela antes de arquivo; depois o nome mais curto
    P.sort((a, b) => (a.p - Math.min(2.5, a.u)) - (b.p - Math.min(2.5, b.u)) || b.u - a.u || Math.min(1, a.k) - Math.min(1, b.k) || a.i.nome.length - b.i.nome.length || a.k - b.k || a.i.nome.localeCompare(b.i.nome));
    if (voz && !P.some(x => x.p < 3)) for (const i of L) { const s = tools._notaPrograma(limpo(i.nome), f); if (s >= 30 && !P.some(x => x.i === i)) P.unshift({ i, p: 2, u: 0, k: 0 }); }
    const vi = new Set(); for (const x of P) { if (r.length >= 6) break; const k = chave(x.i); if (vi.has(k)) continue; vi.add(k); r.push(x.i); }
  }
  r.push({ nome: 'Perguntar à NOVA: ' + q, tipo: 'Usa IA', acao: 'perguntar', alvo: voz ? dito : q });
  // falou o nome certo de algo que só abre: a tela abre sozinha depois de um instante. Mais de um igual, ou algo que muda o PC, espera ele
  const s0 = r[0], certo = voz && !c && !l && /^(?:programa|site|tela|espaco)$/.test(s0.acao) && nota(s0.nome.replace(/^Espaço /, ''), f) === 0 && !r.slice(1).some(x => x.acao === s0.acao && nota(x.nome, f) === 0);
  return { ...(voz ? { entendi: q, sozinho: certo } : {}), titulo: r.length > 1 ? 'Encontrei' : lendo && !indice.quando ? 'Ainda estou lendo as suas pastas' : 'Não achei no computador', itens: devolve(r) };
}

/* ---------- fazer ---------- */
const recado = (texto, botoes) => require('./aviso-robo').mostrar({ texto, botoes });
async function fazer(i) {
  const a = i.alvo;
  switch (i.acao) {
    case 'programa': { const r = await T('abrir_programa', { nome: a }); return 'Abri ' + (r.aberto || a); }
    case 'abrir': await T('abrir', { caminho: a }); return 'Abri ' + path.basename(a);
    case 'site': await T('abrir_site', { url: a }); return 'Abri ' + i.nome;
    case 'atalho': await T('robo_atalho_abrir', { nome: a }); return 'Abri ' + i.nome;
    case 'tela': if (a === 'montador') await T('montador_abrir', {}); else if (a === 'operador') await T('operador_iniciar', { pedido: 'Operador' }); else await T('ui_comando', { cmd: 'tela', dados: { id: a } }); return 'Abrindo ' + i.nome;
    case 'copiar': if (!hooks.copiar) throw new Error('Só funciona no aplicativo da NOVA.'); hooks.copiar(a); return 'Copiei ' + a;
    case 'lembrete': { const r = await T('criar_lembrete', { texto: a.texto, data_hora: a.data_hora, em_minutos: a.em_minutos, repetir: a.repetir }); recado(`Lembrete criado: ${i.nome}`, [{ r: 'Desfazer', f: async () => { await T('cancelar_lembrete', { id: r.id }); return 'Tirei o lembrete.'; } }]); return ''; }
    case 'windows': if (a === 'bloquear') await bloquear(); else if (a === 'lixeira') { recado2('Esvaziar a Lixeira? O que está nela some de vez.', [{ r: 'Esvaziar', f: async () => { await esvaziar(); return 'Esvaziei a Lixeira.'; } }, { r: 'Não', pri: 1, f: async () => 'Deixei como estava.' }]); return ''; } else await ajuste(a); return a === 'bloquear' ? '' : 'Abri ' + i.nome;
    case 'espaco': await T('espaco_abrir', { nome: a }); return '';   // o próprio espaço avisa no robô
    case 'comando': await T('ui_comando', { cmd: 'automacao', dados: { aba: 'comandos', comando: a } }); return 'Escolha a pasta para ' + i.nome;
    case 'ensinada': await T('operador_iniciar', { pedido: 'faz ' + a }); return 'Comecei: ' + i.nome;
    case 'regra': return (await T('regras_pausar', { tudo: a === 'pausar' })).resposta;
    case 'perguntar': if (!hooks.pedir) throw new Error('Só funciona no aplicativo da NOVA.'); hooks.pedir(a); return '';
  }
  return '';
}
const recado2 = (texto, botoes) => require('./aviso-robo').mostrar({ texto, botoes, pergunta: true, segundos: 60, chave: 'lixeira' });
async function barra_fazer({ id } = {}) {
  if (travada()) throw new Error('A NOVA está bloqueada.'); const i = ultimos.get(id); if (!i) throw new Error('Essa lista já mudou. Digite de novo.');
  if (i.acao === 'nada') return { fica: true, aviso: i.alvo };
  const feito = await fazer(i); usar(i); if (feito) recado(feito); return { ok: true, feito };
}
async function barra_falhou({ texto } = {}) { recado('Não consegui: ' + String(texto || '').slice(0, 200)); return { ok: true }; }   // a barra já fechou: quem avisa é o robô
async function barra_esquecer() { B.gravar('barra', { usos: {} }); return { ok: true }; }

/* ---------- Windows: três coisas fechadas, sem comando livre ---------- */
const ps = (cmd, ms = 60000) => new Promise((ok, no) => require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: ms }, e => e ? no(new Error('O Windows não deixou.')) : ok()));
const soWin = () => { if (process.platform !== 'win32') throw new Error('Só no Windows.'); };
async function bloquear() { soWin(); require('child_process').spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, stdio: 'ignore' }).unref(); return { ok: true }; }
async function esvaziar() { soWin(); await ps('Clear-RecycleBin -Force -ErrorAction SilentlyContinue'); return { ok: true }; }
async function ajuste(qual) { if (!WINDOWS.some(w => w[1] === qual) || /^(bloquear|lixeira)$/.test(qual)) throw new Error('Não conheço esse ajuste.'); soWin(); if (qual === 'taskmgr') { require('child_process').spawn('cmd.exe', ['/c', 'start', '', 'taskmgr.exe'], { windowsHide: true, detached: true, stdio: 'ignore' }).unref(); } else await require('electron').shell.openExternal(qual); return { ok: true }; }

/* ---------- atalho do teclado ---------- */
const ATALHOS = { 'Control+Space': 'Ctrl + Espaço', 'Alt+Space': 'Alt + Espaço', 'Control+Shift+Space': 'Ctrl + Shift + Espaço', 'Control+Alt+B': 'Ctrl + Alt + B' };
const C = () => { const c = cfg().barraRapida ||= {}; return { ligada: c.ligada !== false, atalho: ATALHOS[c.atalho] ? c.atalho : 'Control+Space' }; };
async function barra_config({ ligada, atalho } = {}) {
  const c = cfg().barraRapida ||= {}, antes = { ...c }; if (typeof ligada === 'boolean') c.ligada = ligada; if (atalho !== undefined) { if (!ATALHOS[atalho]) throw new Error('Não conheço esse atalho.'); c.atalho = atalho; }
  let livre = true; if (hooks.atalho) livre = hooks.atalho(); if (!livre && atalho !== undefined) { cfg().barraRapida = antes; hooks.atalho(); throw new Error(`Outro programa já usa ${ATALHOS[atalho]}. Escolha outro.`); }
  tools.saveConfig(); return { ...C(), livre, atalhos: Object.entries(ATALHOS).map(([k, n]) => ({ k, n })) };
}
module.exports = { dicas, setHooks, reler, bloquear, config: C, nomeAtalho: () => ATALHOS[C().atalho], TELAS, TOOLS: { barra_buscar, barra_fazer, barra_config, barra_falhou, barra_esquecer }, _t: { conta, lembrete, nota, limpo, zerar: () => { indice = { lista: [], quando: 0 }; ultimos.clear(); } } };

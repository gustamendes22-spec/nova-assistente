// NOVA — REGRAS: "quando eu abrir o CorelDRAW, abre a pasta Artes e silencia os avisos". Ele fala, confere e liga; a NOVA vigia e faz.
// Entender = código nas frases comuns e Codex no resto (só ao criar). Rodar = só código, sem IA. Tudo o que roda aparece no robô, com Desfazer.
// O que tira arquivo do lugar pergunta toda vez e usa a Lixeira. Só vale com a NOVA aberta. Dados em pessoal/regras.json.
const fs = require('fs'), fsp = fs.promises, path = require('path');
const tools = require('./tools'), B = require('./pessoal-base'), C = require('./comandos');
const T = (n, a) => tools.TOOLS[n](a || {});
const dep = { jan: require('./janelas'), ocioso: () => 0, cheia: () => false, recado: o => require('./aviso-robo').mostrar(o), tirar: k => require('./aviso-robo').tirar(k), pensar: o => require('./robo-tarefas').pensar(o), bloquear: () => require('./barra-rapida').bloquear(), calar: on => require('./robo-extras').calar(on), boleto: p => require('./boleto').ler(p), espera: ms => new Promise(r => setTimeout(r, ms)), pausaArquivo: 1200 };
const setHooks = h => Object.assign(dep, h);
const N = B.norm, travada = () => { try { return require('./security').isLocked(); } catch (_) { return false; } };
const ler = () => { const d = B.ler('regras', { pausadas: false, lista: [] }); d.lista ||= []; return d; }, gravar = d => B.gravar('regras', d);

/* ---------- o que existe ---------- */
const QUANDO = ['programa_abriu', 'programa_fechou', 'pendrive', 'arquivo', 'longe', 'pasta_maior'];
const FACO = ['abrir_programa', 'abrir_pasta', 'abrir_site', 'silenciar', 'guardar', 'lembrar_vencimento', 'copiar_pasta', 'pausar_musica', 'bloquear', 'lembrete', 'ensinada', 'espaco', 'comando', 'limpar', 'avisar'];
const num = (v, a, b, p = 0) => { v = +String(v ?? '').replace(',', '.'); return isFinite(v) && v > 0 ? Math.min(b, Math.max(a, v)) : p; }, s = (v, n = 120) => B.txt(v, n);
const ARQ = { ...Object.fromEntries(Object.keys(C.TIPOS).map(k => [k, C.TIPOS[k]])) };
function quandoOk(q) { if (!q || !QUANDO.includes(q.tipo)) return null; const x = { tipo: q.tipo };
  if (/^programa_/.test(q.tipo)) { x.programa = s(q.programa, 60); if (q.certo) x.certo = true; return x.programa ? x : null; }
  if (q.tipo === 'pendrive') { x.serie = s(q.serie, 20); x.nome = s(q.nome, 40); x.qualquer = q.qualquer === true; return x; }
  if (q.tipo === 'arquivo') { x.pasta = s(q.pasta, 260) || 'Downloads'; x.que = q.que === 'boleto' || ARQ[q.que] ? q.que : ''; x.contem = s(q.contem, 60); return x; }
  if (q.tipo === 'longe') { x.minutos = Math.round(num(q.minutos, 1, 600, 20)); return x; }
  x.pasta = s(q.pasta, 260); x.gb = num(q.gb, .1, 5000); return x.pasta && x.gb ? x : null; }
function facoOk(a, q) { if (!a || !FACO.includes(a.tipo)) return null; const x = { tipo: a.tipo }, ob = (...k) => k.every(c => x[c]) ? x : null;
  switch (a.tipo) {
    case 'abrir_programa': x.nome = s(a.nome, 60); if (a.certo) x.certo = true; return ob('nome'); case 'abrir_pasta': x.pasta = s(a.pasta, 260); return ob('pasta');
    case 'abrir_site': x.url = s(a.url, 300); if (x.url && !/^https?:\/\//i.test(x.url)) x.url = 'https://' + x.url; return /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(x.url) ? x : null;
    case 'guardar': if (q.tipo !== 'arquivo') return null; x.pasta = s(a.pasta, 260); x.copiar = a.copiar === true; return ob('pasta'); case 'lembrar_vencimento': if (q.tipo !== 'arquivo') return null; x.dias = Math.round(num(a.dias, 0, 30, 1)); return x;
    case 'copiar_pasta': x.pasta = s(a.pasta, 260); x.destino = a.destino === 'pendrive' || (!a.destino && q.tipo === 'pendrive') ? 'pendrive' : s(a.destino, 260); if (x.destino === 'pendrive' && q.tipo !== 'pendrive') return null; return ob('pasta', 'destino');
    case 'lembrete': x.texto = s(a.texto, 160); x.minutos = Math.round(num(a.minutos, 1, 10080, 1)); return ob('texto'); case 'avisar': x.texto = s(a.texto, 160); return ob('texto');
    case 'ensinada': case 'espaco': x.nome = s(a.nome, 60); return ob('nome'); case 'comando': x.nome = s(a.nome, 60); x.pasta = s(a.pasta, 260); return ob('nome');
    case 'limpar': x.pasta = s(a.pasta, 260) || (q.pasta || ''); x.dias = Math.round(num(a.dias, 1, 3650, 90)); return ob('pasta');
  } return x; }
function regraOk(r) { const q = quandoOk(r && r.quando); if (!q || !Array.isArray(r.faco)) return null; const f = r.faco.slice(0, 6).map(a => facoOk(a, q)); return f.length && f.every(Boolean) ? { quando: q, faco: f } : null; }

/* ---------- em português ---------- */
const nomeP = p => { const k = tools.knownFolders(), r = { desktop: 'Área de Trabalho', documentos: 'Documentos', downloads: 'Downloads', imagens: 'Imagens', musicas: 'Músicas', videos: 'Vídeos' }; for (const x in r) if (k[x] && N(k[x]) === N(p)) return r[x]; return path.win32.basename(path.basename(p)) || p; };
const QUE = { '': 'um arquivo', boleto: 'um boleto', imagem: 'uma foto', pdf: 'um PDF', video: 'um vídeo', audio: 'um áudio', documento: 'um documento', planilha: 'uma planilha', compactado: 'um arquivo compactado', arte: 'uma arte', programa: 'um instalador' };
const min = m => m % 60 || m < 60 ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : `${m / 60} ${m === 60 ? 'hora' : 'horas'}`;
function quandoTxt(q) { return { programa_abriu: () => `Quando eu abrir o ${q.programa}`, programa_fechou: () => `Quando eu fechar o ${q.programa}`, pendrive: () => q.serie ? `Quando eu conectar o pendrive ${q.nome || q.serie}` : 'Quando eu conectar ' + (q.qualquer ? 'qualquer pendrive' : 'o pendrive'), arquivo: () => N(nomeP(q.pasta)) === 'downloads' ? `Quando eu baixar ${QUE[q.que]}${q.contem ? ` com “${q.contem}” no nome` : ''}` : `Quando chegar ${QUE[q.que]}${q.contem ? ` com “${q.contem}” no nome` : ''} na pasta ${nomeP(q.pasta)}`, longe: () => `Quando eu ficar ${min(q.minutos)} longe`, pasta_maior: () => `Quando a pasta ${nomeP(q.pasta)} passar de ${String(q.gb).replace('.', ',')} GB` }[q.tipo](); }
const umFaz = a => ({ abrir_programa: () => `abro o ${a.nome}`, abrir_pasta: () => `abro a pasta ${nomeP(a.pasta)}`, abrir_site: () => `abro ${a.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}`, silenciar: () => 'seguro os avisos da NOVA', guardar: () => `${a.copiar ? 'copio' : 'guardo'} na pasta ${nomeP(a.pasta)}`, lembrar_vencimento: () => a.dias ? `lembro você ${a.dias === 1 ? 'um dia' : a.dias + ' dias'} antes de vencer` : 'lembro você no dia de vencer', copiar_pasta: () => `copio a pasta ${nomeP(a.pasta)} para ${a.destino === 'pendrive' ? 'ele' : 'a pasta ' + nomeP(a.destino)}`, pausar_musica: () => 'pauso a música', bloquear: () => 'bloqueio a tela', lembrete: () => `lembro você em ${min(a.minutos)}: ${a.texto}`, ensinada: () => `repito a tarefa “${a.nome}”`, espaco: () => `abro o espaço ${a.nome}`, comando: () => `faço “${a.nome}”${a.pasta ? ' na pasta ' + nomeP(a.pasta) : ''}`, limpar: () => `mando para a Lixeira o que está em ${nomeP(a.pasta)} sem mudança há mais de ${a.dias} dias`, avisar: () => `aviso: ${a.texto}` }[a.tipo]());
const junta = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l.at(-1), M = t => t.replace(/^\p{Ll}/u, c => c.toUpperCase()), facoTxt = l => M(junta(l.map(umFaz)));
// mexe no que já estava guardado? então pergunta toda vez
const pede = r => r.faco.some(a => a.tipo === 'limpar' || (a.tipo === 'comando' && (c => c && /^(renomear|organizar|lixeira)$/.test(c.receita.fazer) || c && c.receita.fazer === 'levar' && !c.receita.copiar)(C.acharNome(a.nome))));
function cuida(r) { const l = [], t = new Set(r.faco.map(a => a.tipo)); if (pede(r)) l.push('Esta regra mexe em arquivos seus, então eu pergunto toda vez, antes de fazer.'); if (t.has('limpar')) l.push('Nada é apagado de vez: tudo fica na Lixeira.'); if (t.has('copiar_pasta')) l.push('Não apago nada do destino. O que já está igual eu pulo; se for diferente, guardo os dois.', 'Se não couber, aviso antes de começar.'); if (t.has('guardar')) l.push('Se já houver um arquivo com o mesmo nome, guardo os dois.');
  if (r.quando.que === 'boleto') l.push('Leio o PDF aqui no computador, sem IA. Boleto que é foto eu guardo, mas não consigo ler o vencimento.'); if (t.has('silenciar')) l.push(`Seguro os avisos da NOVA que podem esperar, ${r.quando.tipo === 'programa_abriu' ? 'até você fechar o programa' : 'por 1 hora'}. Lembretes e zona azul tocam, e os avisos do Windows continuam.`); if (r.quando.tipo === 'longe') l.push('Filme ou jogo em tela cheia não conta como ausência.'); if (t.has('ensinada')) l.push('A tarefa ensinada usa o mouse: se você mexer, ela pausa.'); l.push('Mostro no robô sempre que ela rodar' + (r.faco.every(a => /^(bloquear|avisar|ensinada)$/.test(a.tipo)) ? '.' : ', com o botão Desfazer.')); return l; }

/* ---------- entender ---------- */
const ate = t => s(t, 80).replace(/^(?:[oa]s?|um|uma|d[oa]s?|n[oa]s?|meu|minha|programa|aplicativo|app)\s+/i, '').replace(/^(?:programa|aplicativo|app)\s+/i, '').replace(/[.,;!?]+$/, '').trim();
const quePor = n => /\bboletos?\b|\bfaturas?\b|\bcontas? (?:de|da|do)\b/.test(n) ? 'boleto' : /\bfotos?\b|\bimage(?:m|ns)\b/.test(n) ? 'imagem' : /\bpdfs?\b/.test(n) ? 'pdf' : /\bvideos?\b/.test(n) ? 'video' : /\baudios?\b|\bmusicas?\b/.test(n) ? 'audio' : /\bplanilhas?\b/.test(n) ? 'planilha' : /\binstalador(?:es)?\b/.test(n) ? 'programa' : /\b(?:zip|compactados?)\b/.test(n) ? 'compactado' : /\bdocumentos?\b/.test(n) ? 'documento' : /\b(?:arquivos?|algo|alguma coisa|qualquer coisa)\b/.test(n) ? '' : null;
function evento(t) {
  const n = N(t).replace(/^(?:quando|sempre que|toda vez que|assim que|se)\s+/, '').replace(/^(?:eu|for|o computador|o pc)\s+/, ''); let m;
  if ((m = n.match(/^(?:conectar|ligar|colocar|espetar|plugar|inserir|por|conecto|ligo|coloco|espeto|plugo|insiro|encaixar)\b.*\bpen ?drive\b(.*)$/))) return m[1].trim() && !/^(?:no pc|no computador)$/.test(m[1].trim()) ? { tipo: 'pendrive', nome: ate(t.slice(t.toLowerCase().lastIndexOf('drive') + 5)) } : { tipo: 'pendrive', ...(/\b(?:qualquer|um) pen ?drive\b/.test(n) ? { qualquer: /qualquer/.test(n) } : {}) };
  if ((m = n.match(/^(?:ficar|fico|estiver|sair|saio|passar|deixar)\b.*?\b(\d{1,3}|uma?|duas|meia)\s*(min(?:utos?)?|h|horas?)\b.*\b(?:longe|fora|parado|ausente|sem (?:mexer|usar)|saindo)\b|^(?:ficar|fico|estiver) (?:longe|fora|parado|ausente|sem (?:mexer|usar))\b.*?\b(\d{1,3}|uma?|duas|meia)\s*(min(?:utos?)?|h|horas?)\b/))) { const q = m[1] || m[3], u = m[2] || m[4], v = { um: 1, uma: 1, duas: 2, meia: .5 }[q] || +q; return { tipo: 'longe', minutos: /^h/.test(u) ? v * 60 : v }; }
  if ((m = n.match(/^(?:a pasta |a |o |os |as )?(.+?) (?:passar|passarem|tiver|chegar|ficar|estiver com)\b(?: de| mais de| a| com mais de| maior que)*\s*(\d+(?:[.,]\d+)?)\s*(gb|gigas?|mb|megas?)\b/))) return { tipo: 'pasta_maior', pasta: m[1].replace(/^(?:minha |pasta )+/, ''), gb: +m[2].replace(',', '.') / (/^m/.test(m[3]) ? 1000 : 1) };
  if ((m = n.match(/^(?:baixar|baixo|fizer (?:o )?download de|(?:chegar|cair|aparecer|entrar|salvar|salvo|salvei|colocar|tiver))\b\s*(.*)$/))) { const q = quePor(m[1]); if (q === null) return null; const p = m[1].match(/\b(?:na|nos?|em|para a|dentro da|dentro de)\s+(?:minha |pasta )*([^,]+)$/), c = t.match(/com\s+["“]?([^"”]+?)["”]?\s+no nome/i); return { tipo: 'arquivo', que: q, pasta: p && !c ? p[1].replace(/^(?:a |o )?pasta (?:de |do |da )?/, '') : 'Downloads', contem: c ? c[1] : '' }; }
  if ((m = n.match(/^(?:abrir|abro|iniciar|entrar n[oa]|começar a usar)\s+(.+)$/)) && !/\bpasta\b|\bsite\b|\be\b|,/.test(m[1])) return { tipo: 'programa_abriu', programa: ate(t.replace(/^.*?\b(?:abrir|abro|iniciar|entrar n[oa])\s+/i, '')) };
  if ((m = n.match(/^(?:fechar|fecho|sair d[oa]|terminar d[eo])\s+(.+)$/)) && !/\bpasta\b|\be\b|,/.test(m[1])) return { tipo: 'programa_fechou', programa: ate(t.replace(/^.*?\b(?:fechar|fecho|sair d[oa])\s+/i, '')) };
  return null;
}
const nomes = m => { try { return require(m).nomes(); } catch (_) { return []; } };
function acao(t, q) {
  const n = N(t).replace(/^(?:e |ai |entao |eu quero que (?:voce )?|voce |me )+/, '').replace(/[.!?]+$/, ''), resto = re => ate(t.replace(re, '')); let m;
  if (/^(?:silenci|cal[ae]|segur|desliga os avisos|para de avisar|nao me avis|nao me (?:chama|incomod)|modo silencioso|sem avisos)/.test(n)) return { tipo: 'silenciar' };
  if (/^(?:paus|par[ae]r?|desliga)\w*\b.*\b(?:musica|som|spotify|video)\b/.test(n)) return { tipo: 'pausar_musica' };
  if (/^(?:bloque|tranc|trav)\w*\b(?:.*\b(?:tela|pc|computador|windows)\b)?/.test(n) && n.split(' ').length <= 5) return { tipo: 'bloquear' };
  if (/^lembr\w*\b.*\b(?:venc|antes)\w*/.test(n) && q.tipo === 'arquivo') { m = n.match(/\b(\d+|um|dois|tres) dias? antes/); return { tipo: 'lembrar_vencimento', dias: m ? { um: 1, dois: 2, tres: 3 }[m[1]] || +m[1] : /no dia\b/.test(n) ? 0 : 1 }; }
  if ((m = n.match(/^(?:limp|apag|jog|mand|tir)\w*\b.*\b(?:velh|antig|lixeira|sem uso|nao uso|parad)\w*/))) { const d = n.match(/(\d+|um|uma|dois|tres|seis) (dias?|mes(?:es)?|semanas?|anos?)/), k = d ? ({ um: 1, uma: 1, dois: 2, tres: 3, seis: 6 }[d[1]] || +d[1]) * (/^d/.test(d[2]) ? 1 : /^s/.test(d[2]) ? 7 : /^m/.test(d[2]) ? 30 : 365) : 90; return q.pasta ? { tipo: 'limpar', pasta: q.pasta, dias: k } : null; }
  const PD = '(?:a |as |minha |meus |meu |os |o )*';
  if (q.tipo === 'arquivo' && (m = n.match(new RegExp(`^(guard|mov|mand|coloc|salv|pass|copi)\\w*\\b.*?\\b(?:na|no|para|pra|em)\\s+${PD}(?:pasta )?(?:de |do |da )?(.+)$`))) && !/\blixeira\b|\bpen ?drive\b/.test(m[2])) return { tipo: 'guardar', pasta: ate(t.replace(/^.*?\s(?:na|no|para|pra|em)\s+(?:a\s+|o\s+)?(?:minha\s+)?(?:pasta\s+)?(?:de\s+|do\s+|da\s+)?/i, '')), copiar: m[1] === 'copi' };
  if (q.tipo === 'pendrive' && (m = n.match(new RegExp(`^(?:copi|faz|faca|guard|mand|salv|pass)\\w*\\s+(?:um |uma |o )?(?:backup d[aeo]s? |copia d[aeo]s? )?${PD}(?:pasta |pastas )?(?:de |do |da |dos |das )?(.+?)(?:\\s+(?:para|pra|n)(?:\\s*(?:o|ele|ela))?(?:\\s+pen ?drive)?)?$`)))) { const a = m[1].replace(/\s+(?:para|pra|n)\s*(?:o|ele)?(?:\s+pen ?drive)?$/, ''); return /^(?:para|pra|nele|ele)\b/.test(a) ? null : { tipo: 'copiar_pasta', pasta: a, destino: 'pendrive' }; }
  if ((m = n.match(/^(?:abr[aei]r?|abre|mostr[ae]|roda|rode|usa|use|faz|faca|executa|monta|liga)\s+(?:o |a |os |as )?(.+)$/))) {
    const a = ate(t.replace(/^.*?(?:abr[aeir]+|mostr[ae]|rod[ae]|us[ae]|faz|fa[çc]a|executa|monta|liga)\s+/i, '')), na = N(a), e = nomes('./espacos').find(x => [N(x), 'espaco ' + N(x), 'modo ' + N(x)].includes(na)), c = nomes('./comandos').find(x => N(x) === na.replace(/^comando /, '')), en = nomes('./aprender').find(x => N(x) === na.replace(/^tarefa /, ''));
    if (e) return { tipo: 'espaco', nome: e }; if (c) return { tipo: 'comando', nome: c, pasta: q.tipo === 'arquivo' || q.tipo === 'pasta_maior' ? q.pasta : '' }; if (en) return { tipo: 'ensinada', nome: en }; if (!/^(?:abr|mostr)/.test(n)) return null;
    if (/^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?$/i.test(a)) return { tipo: 'abrir_site', url: a }; if (/^(?:a |o |minha |meu )?(?:pasta|downloads|documentos|imagens|area de trabalho)\b/.test(m[1]) || /\bpasta\b/.test(n)) return { tipo: 'abrir_pasta', pasta: ate(a.replace(/^(?:minha\s+)?pasta\s+/i, '')) }; return a && a.length < 40 ? { tipo: 'abrir_programa', nome: a } : null;
  }
  if ((m = n.match(/^avis\w*\b(?: que| para| de|:)?\s*(.*)$/))) return { tipo: 'avisar', texto: M(s(t.replace(/^.*?avis\w*(?:\s+(?:que|para|de)|:)?\s*/i, ''), 160)) || 'Aconteceu' };
  return null;
}
function porCodigo(txt) {
  const t = s(txt, 500).replace(/^(?:nova[, ]+)?(?:cri[ae] (?:uma )?regra[:,]?\s*)?/i, ''); let a, b;
  const m = t.match(/^((?:quando|sempre que|toda vez que|assim que|se)\b[^,]*?)\s*(?:,|\bent[ãa]o\b|:)\s*(.+)$/i); if (m) [, a, b] = m; else { const r = t.match(/^(.+?),?\s+((?:quando|sempre que|toda vez que|assim que)\s.+)$/i); if (!r) return null; [, b, a] = r; }   // "abre a pasta Artes quando eu abrir o Corel"
  const q = evento(a.trim()); if (!q || !quandoOk(q)) return null;
  const partes = b.replace(/[.!]+$/, '').split(/\s*,\s*(?:e\s+|depois\s+|ent[ãa]o\s+)?|\s+e\s+(?=(?:me\s+|depois\s+|tamb[ée]m\s+|ent[ãa]o\s+)?\p{L}{3,}(?:a|e|i|r|á)(?:-me)?\b)/iu).map(x => x.replace(/^(?:depois|tamb[ée]m|ent[ãa]o)\s+/i, '').trim()).filter(Boolean), f = partes.map(p => acao(p, q)); return f.every(Boolean) ? regraOk({ quando: q, faco: f }) : null;
}
const SISTEMA = () => `Você transforma o pedido dele em uma REGRA do computador (Windows): quando acontece uma coisa, a NOVA faz outras. Responda SÓ com JSON: {"ok":true,"quando":{...},"faco":[{...}]} ou {"ok":false,"falta":"frase curta em português dizendo o que não dá ou o que falta saber"}.
"quando" é UM destes: {"tipo":"programa_abriu","programa":""} | {"tipo":"programa_fechou","programa":""} | {"tipo":"pendrive","nome":"","qualquer":false} | {"tipo":"arquivo","pasta":"Downloads","que":"","contem":""} (arquivo novo na pasta; que = ""|boleto|${Object.keys(ARQ).join('|')}) | {"tipo":"longe","minutos":20} (longe do computador) | {"tipo":"pasta_maior","pasta":"","gb":5}
"faco" é uma lista, na ordem, destes: abrir_programa{nome}, abrir_pasta{pasta}, abrir_site{url}, silenciar (segura os avisos da NOVA), guardar{pasta,copiar} (só com "arquivo": guarda o arquivo que chegou), lembrar_vencimento{dias} (só com "arquivo"), copiar_pasta{pasta,destino:"pendrive" ou pasta}, pausar_musica, bloquear, lembrete{texto,minutos}, limpar{pasta,dias} (velhos para a Lixeira), avisar{texto}, espaco{nome}, comando{nome,pasta}, ensinada{nome}. Cada um é {"tipo":"...", campos}.
Espaços dele: ${nomes('./espacos').join(', ') || 'nenhum'}. Comandos dele: ${nomes('./comandos').join(', ') || 'nenhum'}. Tarefas ensinadas: ${nomes('./aprender').join(', ') || 'nenhuma'}. Use só nomes desta lista.
Pasta: escreva o nome como ele falou. Se for por horário ("todo dia às 8h"), ok:false dizendo que isso fica no Autopilot. Fechar programa, mandar mensagem, e-mail, pagar ou desligar o computador: ok:false. Não invente nada que ele não pediu.`;
const ENTENDE = d => { if (!d || typeof d !== 'object') return null; if (d.ok === false && d.falta) return { falta: s(d.falta, 240) }; const r = regraOk(d); return r ? { regra: r } : null; };

// nome de pasta → caminho; uma só igual = ela; várias ou nenhuma = pergunta
async function acharPasta(nome) {
  if (/^(?:[a-z]:\\|\\\\|\/)/i.test(nome)) return fs.existsSync(nome) ? [nome] : []; const q = N(nome).replace(/^(?:pasta|minha) /, '').replace(/^(?:de|do|da) /, '');
  const k = tools.knownFolders(), base = { downloads: k.downloads, download: k.downloads, documentos: k.documentos, 'area de trabalho': k.desktop, desktop: k.desktop, imagens: k.imagens, fotos: k.imagens, musicas: k.musicas, videos: k.videos }; if (base[q]) return [base[q]];
  const l = []; const fila = [k.desktop, k.documentos, k.downloads, k.imagens, k.home].map((d, i) => [d, 0, i]), vi = new Set(); let n = 0;
  while (fila.length && n < 6000) { const [d, f] = fila.shift(); if (!d || vi.has(N(d))) continue; vi.add(N(d)); let es; try { es = await fsp.readdir(d, { withFileTypes: true }); } catch (_) { continue; } for (const e of es) { n++; if (!e.isDirectory() || /^[.$]|^(node_modules|appdata)$/i.test(e.name)) continue; const p = path.join(d, e.name); if (N(e.name) === q && !l.some(x => N(x) === N(p))) l.push(p); if (f < 3 && d !== k.home) fila.push([p, f + 1]); } }
  return l.slice(0, 4);
}
// o que falta saber antes de ligar: [{ campo, pergunta, opcoes: [{ t, v }], escolher }]
async function faltas(r) {
  const l = [], q = r.quando;
  if (q.tipo === 'pendrive' && !q.serie && !q.qualquer) { let d = []; try { d = (await dep.jan.vigiar()).discos; } catch (_) {} const com = q.nome ? d.filter(x => N(x.nome).includes(N(q.nome))) : d; l.push({ campo: 'pendrive', pergunta: 'Qual pendrive?', opcoes: [...com.slice(0, 3).map(x => ({ t: `Só o ${x.nome || 'pendrive ' + x.letra[0]} de ${Math.round(x.total / 1e9)} GB`, v: { serie: x.serie, nome: x.nome || 'em ' + x.letra[0] } })), { t: 'Qualquer pendrive', v: { qualquer: true } }], dica: com.length ? '' : 'Para valer só para um, conecte ele agora e peça a regra de novo.' }); }
  const pasta = async (o, c, nome) => { if (!o[c] || (path.isAbsolute(o[c]) && fs.existsSync(o[c]))) return; const a = await acharPasta(o[c]); if (a.length === 1) { o[c] = a[0]; return; } l.push({ campo: nome, pergunta: a.length ? `Qual pasta ${o[c]}?` : `Não achei a pasta ${o[c]}. Onde ela fica?`, opcoes: a.map(p => ({ t: path.basename(path.dirname(p)) + ' › ' + path.basename(p), v: p })), escolher: 'pasta', criar: !a.length }); };
  await pasta(q, 'pasta', 'quando.pasta'); for (let i = 0; i < r.faco.length; i++) { const a = r.faco[i]; if (a.tipo === 'limpar' && q.pasta && N(a.pasta) === N(nomeP(q.pasta))) a.pasta = q.pasta; await pasta(a, 'pasta', `faco.${i}.pasta`); if (a.tipo === 'copiar_pasta' && a.destino !== 'pendrive') await pasta(a, 'destino', `faco.${i}.destino`);
    if (a.tipo === 'comando' && !a.pasta) l.push({ campo: `faco.${i}.pasta`, pergunta: `Em que pasta eu faço “${a.nome}”?`, opcoes: [], escolher: 'pasta' });
    if (a.tipo === 'espaco' && !nomes('./espacos').some(x => N(x) === N(a.nome))) throw new Error(`Não tenho um espaço chamado “${a.nome}”.`); if (a.tipo === 'comando' && !C.acharNome(a.nome)) throw new Error(`Não tenho um comando chamado “${a.nome}”.`); }
  const prog = async (o, c, n) => { const ap = await tools.programas(); if (!ap.length || ap.some(x => mesmoPrograma(o[c], x.Name))) return; const p = N(o[c]).split(' ')[0], par = ap.filter(x => N(x.Name).split(/\s+/).some(w => w.startsWith(p.slice(0, 4)))).slice(0, 3); l.push({ campo: n, pergunta: `Não achei o programa ${o[c]}. É um destes?`, opcoes: par.map(x => ({ t: x.Name, v: x.Name })).concat({ t: `Não, é ${o[c]} mesmo`, v: '=' + o[c] }) }); };
  if (q.programa && !q.certo) await prog(q, 'programa', 'quando.programa'); for (let i = 0; i < r.faco.length; i++) if (r.faco[i].tipo === 'abrir_programa' && !r.faco[i].certo) { const a = r.faco[i]; await prog(a, 'nome', `faco.${i}.nome`); }
  return l;
}
// "CorelDRAW 2024 (64-Bit)", "Microsoft Excel", "chrome" → compara sem marca, versão e enfeite
const limpaProg = t => N(t).replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(?:microsoft|google|adobe|mozilla|corporation|r|tm|exe|app|desktop)\b/g, ' ').replace(/\b(?:v?\d+(?: \d+)*|20\d\d|64 bit|32 bit|x64)\b\s*$/g, ' ').replace(/\s+/g, ' ').trim();
function mesmoPrograma(pedido, achado) { const q = limpaProg(pedido); if (!q) return false; return String(achado).split('|').some(p => { const a = limpaProg(p); return a && (a === q || a.startsWith(q + ' ') || a.replace(/ /g, '') === q.replace(/ /g, '')); }); }
const tela = async (r, extra = {}) => ({ rascunho: r, falta: await faltas(r), quando: quandoTxt(r.quando).replace(/^Quando /, '').replace(/^\p{Ll}/u, c => c.toUpperCase()), faco: facoTxt(r.faco), cuida: cuida(r), pede: pede(r), ...extra });
async function regra_entender({ texto } = {}) {
  texto = s(texto, 500); if (!texto) throw new Error('Escreva a regra.'); let r = porCodigo(texto), ia = ''; if (!r) { const x = await dep.pensar({ sistema: SISTEMA(), prompt: 'PEDIDO: ' + texto, valida: ENTENDE, titulo: 'Regra: ' + texto.slice(0, 60) }); ia = x.modelo; if (x.dados.falta) return { nao: x.dados.falta }; r = x.dados.regra; } return tela(r, { ia, frase: texto });
}
async function regra_completar({ rascunho, campo, valor, criar } = {}) {
  const r = JSON.parse(JSON.stringify(rascunho || {})); if (!regraOk(r)) throw new Error('Comece a regra de novo.');
  if (campo === 'pendrive') Object.assign(r.quando, { serie: '', nome: '', qualquer: false }, valor && valor.serie ? { serie: s(valor.serie, 20), nome: s(valor.nome, 40) } : { qualquer: true });
  else { const m = /^(quando|faco)(?:\.(\d))?\.(pasta|destino|programa|nome)$/.exec(campo || ''); if (!m) throw new Error('Não entendi a resposta.'); const o = m[1] === 'quando' ? r.quando : r.faco[+m[2]]; if (!o) throw new Error('Não entendi a resposta.');
    if (/pasta|destino/.test(m[3])) { let p = valor; if (criar) { p = path.join(tools.knownFolders().documentos, String(o[m[3]]).replace(/[<>:"/\\|?*]/g, ' ').trim()); fs.mkdirSync(p, { recursive: true }); } else if (!p) { const e = await C.TOOLS.comando_pasta(); if (e.nada) return tela(r); p = e.pasta; } C.pastaOk(p); o[m[3]] = p; } else if (String(valor).startsWith('=')) { o[m[3]] = s(valor.slice(1), 60); o.certo = true; } else if (/programa|nome/.test(m[3])) { o[m[3]] = s(valor, 60); o.certo = true; } else o[m[3]] = s(valor, 60); }
  return tela(regraOk(r));
}
async function regra_salvar({ rascunho, frase, id } = {}) {
  const r = regraOk(rascunho); if (!r) throw new Error('Não consegui montar essa regra.'); const f = await faltas(r); if (f.length) throw new Error('Ainda falta responder: ' + f[0].pergunta);
  for (const a of [r.quando, ...r.faco]) for (const c of ['pasta', 'destino']) if (a[c] && a[c] !== 'pendrive') C.pastaOk(a[c]); if (r.faco.some(a => a.pasta && r.quando.pasta && a.tipo === 'guardar' && N(a.pasta) === N(r.quando.pasta))) throw new Error('A pasta de chegada e a de guardar são a mesma.');
  const d = ler(); if (d.lista.length >= 40) throw new Error('Já são 40 regras. Apague alguma antes.'); const x = { id: id || B.novoId(), ...r, frase: s(frase, 500), ligada: true, criada: Date.now(), hist: [] }; d.lista.push(x); gravar(d); await ajustar(); return { id: x.id, titulo: quandoTxt(x.quando), pausadas: d.pausadas };
}

/* ---------- fazer ---------- */
const silencio = { programa: '', t: null }; function calar(programa, ms) { clearTimeout(silencio.t); silencio.programa = programa || ''; dep.calar(true); if (!programa) { silencio.t = setTimeout(falar, ms); silencio.t.unref?.(); } } function falar() { clearTimeout(silencio.t); silencio.programa = ''; dep.calar(false); }
const tamDe = async p => { let t = 0, n = 0; const l = [], fila = [p]; while (fila.length) { const d = fila.shift(); let es; try { es = await fsp.readdir(d, { withFileTypes: true }); } catch (_) { continue; } for (const e of es) { const q = path.join(d, e.name); if (e.isDirectory()) fila.push(q); else if (e.isFile()) { const st = await fsp.stat(q).catch(() => null); if (st) { t += st.size; n++; l.push([q, st]); } } if (n > 100000) throw new Error('A pasta tem arquivos demais.'); } } return { t, n, l }; };
async function copiarPasta(de, para, livre, aoAndar) {
  const { l } = await tamDe(de), us = new Set(), falta = []; let b = 0; for (const [p, st] of l) { const q = path.join(para, path.relative(de, p)), e = await fsp.stat(q).catch(() => null); if (e && e.size === st.size && Math.abs(e.mtimeMs - st.mtimeMs) < 2600) continue; falta.push([p, q, st]); b += st.size; }
  if (livre != null && b > livre - 2e6) throw new Error(`Não cabe: a cópia precisa de ${C.tam(b)} e só há ${C.tam(livre)} livres.`); const criados = [], erros = []; let i = 0;
  for (const [p, q0, st] of falta) { const q = C.livre(q0, us); try { await fsp.mkdir(path.dirname(q), { recursive: true }); await fsp.copyFile(p, q, fs.constants.COPYFILE_EXCL); await fsp.utimes(q, st.atime, st.mtime).catch(() => {}); criados.push([q, st.size, p]); } catch (e) { if (/ENOSPC|ENODEV|ENXIO|EIO/.test(e.code) || !fs.existsSync(path.parse(para).root)) throw Object.assign(new Error('A cópia parou: o pendrive saiu ou encheu.'), { criados }); erros.push(path.basename(p)); } aoAndar(++i, falta.length); }
  return { criados, erros, iguais: l.length - falta.length };
}
// cada ação devolve { txt, volta? }: volta é só dado, para o Desfazer valer mesmo depois de reiniciar
async function umaAcao(a, r, x) {
  switch (a.tipo) {
    case 'abrir_programa': await T('abrir_programa', { nome: a.nome }); return { txt: `abri o ${a.nome}` };
    case 'abrir_site': await T('abrir_site', { url: a.url }); return { txt: 'abri ' + a.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') };
    case 'abrir_pasta': { let menos = []; try { menos = (await dep.jan.lista()).janelas.filter(j => j.pasta && N(j.pasta) === N(a.pasta)).map(j => j.hwnd); } catch (_) {} await T('abrir', { caminho: a.pasta }); return { txt: `abri a pasta ${nomeP(a.pasta)}`, volta: { tipo: 'pasta', pasta: a.pasta, menos } }; }
    case 'silenciar': calar(r.quando.tipo === 'programa_abriu' ? r.quando.programa : '', 3600e3); return { txt: 'segurei os avisos', volta: { tipo: 'silencio' } };
    case 'guardar': { const p = C.livre(path.join(a.pasta, path.basename(x.arquivo)), new Set()), de = x.arquivo; if (a.copiar) { await fsp.mkdir(a.pasta, { recursive: true }); await fsp.copyFile(de, p, fs.constants.COPYFILE_EXCL); x.guardado = p; return { txt: `copiei ${path.basename(de)} para ${nomeP(a.pasta)}`, volta: { tipo: 'arquivos', D: { criados: [[p, (await fsp.stat(p)).size]], movidos: [], lixo: [], pastas: [] } } }; } ignora(de); ignora(p); await C.moverArq(de, p); x.arquivo = x.guardado = p; return { txt: `guardei ${path.basename(p)} em ${nomeP(a.pasta)}`, volta: { tipo: 'arquivos', D: { criados: [], movidos: [[de, p]], lixo: [], pastas: [] } } }; }
    case 'lembrar_vencimento': { const b = x.boleto || (x.boleto = await dep.boleto(x.arquivo)); if (!b.vence) return { txt: 'não achei o vencimento, então não criei o lembrete' }; const dia = B.somaDias(b.vence, -a.dias), br = t => B.doDia(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }), h = new Date(), d = new Date(dia + 'T09:00:00'); let quando = d; if (d <= h) { if (b.vence < B.dia()) return { txt: `o boleto venceu em ${br(b.vence)}, então não criei lembrete` }; quando = new Date(h.getTime() + 60e3 * 60); } const l = await T('criar_lembrete', { texto: `Boleto vence ${b.vence === B.dia() ? 'hoje' : 'em ' + br(b.vence)}: ${path.basename(x.arquivo).replace(/\.\w+$/, '')}`, data_hora: quando.toISOString() }); return { txt: d <= h ? `vence em ${br(b.vence)}: lembro você daqui a uma hora` : `lembro você em ${br(dia)}, porque vence em ${br(b.vence)}`, volta: { tipo: 'lembrete', id: l.id } }; }
    case 'copiar_pasta': { let para = a.destino, livre = null; if (para === 'pendrive') { if (!x.disco) throw new Error('Conecte o pendrive.'); para = path.join(x.disco.letra, path.basename(a.pasta)); livre = x.disco.livre; } else para = path.join(para, path.basename(a.pasta)); const pen = a.destino === 'pendrive', o = await copiarPasta(a.pasta, para, livre, (i, n) => { if (i % 10 === 1 || i === n) dep.recado({ texto: `Copiando a pasta ${nomeP(a.pasta)}: ${i} de ${n}.${pen ? ' Não tire o pendrive.' : ''}`, chave: 'regra-anda', segundos: 120 }); }); dep.tirar('regra-anda'); const c = o.criados.length; return { txt: (c ? `copiei ${c} ${c === 1 ? 'arquivo' : 'arquivos'} da pasta ${nomeP(a.pasta)}` : `a pasta ${nomeP(a.pasta)} já estava igual lá`) + (o.erros.length ? ` (${o.erros.length} não copiaram)` : '') + (pen ? '. Já pode tirar o pendrive' : ''), volta: c ? { tipo: 'copias', criados: o.criados } : null }; }
    case 'pausar_musica': { const m = await T('musica_atual', {}).catch(() => null); if (!m || !m.tocando) return { txt: '' }; await T('controlar_midia', { acao: 'tocar_pausar' }); return { txt: 'pausei a música', volta: { tipo: 'musica' } }; }
    case 'bloquear': await dep.bloquear(); return { txt: 'bloqueei a tela' };
    case 'lembrete': { const l = await T('criar_lembrete', { texto: a.texto, em_minutos: a.minutos }); return { txt: `criei o lembrete para daqui a ${min(a.minutos)}`, volta: { tipo: 'lembrete', id: l.id } }; }
    case 'avisar': return { txt: a.texto.replace(/^\p{Lu}(?=\p{Ll})/u, c => c.toLowerCase()) };
    case 'ensinada': await T('operador_iniciar', { pedido: 'faz ' + a.nome }); return { txt: `comecei a tarefa ${a.nome}` };
    case 'espaco': { const e = await T('espaco_abrir', { nome: a.nome }); return { txt: `montei o espaço ${a.nome}` + (e.nao_abriu && e.nao_abriu.length ? ` (não abriu: ${e.nao_abriu.join(', ')})` : ''), volta: { tipo: 'espaco' } }; }
    case 'comando': { const c = C.acharNome(a.nome); if (!c) throw new Error(`O comando “${a.nome}” não existe mais.`); const o = await C.rodar(C.receita(c.receita), C.pastaOk(a.pasta), { nome: c.nome, aviso: false }); return { txt: o.texto.replace(/\.$/, '').replace(/^\p{Lu}/u, l => l.toLowerCase()), volta: o.feitos ? { tipo: 'arquivos', D: o.D } : null, nada: !o.feitos }; }
    case 'limpar': { const o = await C.rodar(C.receita({ fazer: 'lixeira', filtro: { mais_velho_dias: a.dias } }), C.pastaOk(a.pasta), { aviso: false }); return { txt: o.texto.replace(/\.$/, '').replace(/^\p{Lu}/u, l => l.toLowerCase()), volta: o.feitos ? { tipo: 'arquivos', D: o.D } : null, nada: !o.feitos }; }
  }
}
async function voltar(v) {
  if (v.tipo === 'silencio') falar(); else if (v.tipo === 'lembrete') await T('cancelar_lembrete', { id: v.id }).catch(() => {}); else if (v.tipo === 'espaco') await T('espaco_voltar', {}); else if (v.tipo === 'pasta') await dep.jan.fecharPasta(v.pasta, v.menos).catch(() => {});
  else if (v.tipo === 'musica') { const m = await T('musica_atual', {}).catch(() => null); if (!m || !m.tocando) await T('controlar_midia', { acao: 'tocar_pausar' }); }
  else if (v.tipo === 'arquivos') { for (const [de] of v.D.movidos) ignora(de); const r = await C.desfazerDe(v.D); if (r.nao.length) return `não mexi em ${r.nao.slice(0, 3).join(', ')}`; }
  else if (v.tipo === 'copias') { let n = 0; for (const [q, t, p] of v.criados) { const e = await fsp.stat(q).catch(() => null); if (!e || e.size !== t || !fs.existsSync(p)) { if (e) n++; continue; } await fsp.unlink(q).catch(() => { n++; }); } if (n) return `deixei ${n} ${n === 1 ? 'cópia que mudou' : 'cópias que mudaram'}`; }   // só a cópia que ela fez, igual, e com o original no lugar
  return '';
}
let corrente = Promise.resolve(); const ultimo = new Map(), ignorados = new Map(), ignora = p => { ignorados.set(N(p), Date.now() + 60e3); }, ignorado = p => { const t = ignorados.get(N(p)); return !!t && t > Date.now(); };
function anotar(id, h) { const d = ler(), x = d.lista.find(r => r.id === id); if (!x) return; x.hist.unshift(h); x.hist = x.hist.slice(0, 30); x.hist.forEach((y, i) => { if (i > 4) delete y.volta; }); gravar(d); }
async function executar(r, x) {
  const t = Date.now(), feito = [], volta = []; let erro = '', nada = true; const visivel = r.faco.some(a => /copiar_pasta|comando|limpar/.test(a.tipo)); if (visivel) dep.recado({ texto: M(facoTxt(r.faco).replace(/^Abro/, 'Abrindo')) + '…', chave: 'regra-anda', segundos: 120 });
  for (const a of r.faco) { try { const o = await umaAcao(a, r, x); if (o.txt) feito.push(o.txt); if (o.volta) volta.unshift(o.volta); if (!o.nada) nada = false; } catch (e) { if (e.criados && e.criados.length) volta.unshift({ tipo: 'copias', criados: e.criados }); erro = e.message; nada = false; break; } }
  dep.tirar('regra-anda'); const texto = (feito.length ? M(junta(feito)) + '.' : erro ? '' : 'Não havia nada para fazer.') + (erro ? (feito.length ? ' Depois parei: ' : 'Não consegui: ') + erro.replace(/\.?$/, '.') : '');
  if (nada && !feito.length && !erro && !x.teste) return { texto }; anotar(r.id, { t, texto, ok: !erro, ...(volta.length ? { volta } : {}) }); const bot = []; if (volta.length) bot.push({ r: 'Desfazer', f: async () => (await regra_desfazer({ id: r.id, t })).resposta }); bot.push({ r: 'Ver a regra', f: async () => { await T('ui_comando', { cmd: 'automacao', dados: { aba: 'regras', item: r.id } }); return ''; } }); dep.recado({ texto, botoes: bot, chave: 'regra-' + r.id }); return { texto, ok: !erro };
}
// aconteceu: confere se pode rodar, pergunta quando precisa e põe na fila (uma regra de cada vez)
async function aconteceu(id, x = {}) {
  const d = ler(), r = d.lista.find(y => y.id === id); if (!r || travada() || (!x.teste && (d.pausadas || !r.ligada))) return null;
  if (!x.teste && r.quando.tipo !== 'arquivo' && Date.now() - (ultimo.get(id) || 0) < 20e3) return null; ultimo.set(id, Date.now());
  const vai = () => (corrente = corrente.catch(() => {}).then(() => { const y = ler().lista.find(z => z.id === id); return y ? executar(y, x) : null; }));
  if (!pede(r)) return vai(); const qt = await quantos(r); if (!qt) { const t = 'Não havia nada para fazer.'; if (x.teste) dep.recado({ texto: t }); return { texto: t }; }
  dep.recado({ texto: `${x.porque ? x.porque + ' ' : ''}${qt}`, pergunta: true, chave: 'regra-' + id, botoes: [{ r: r.faco.some(a => a.tipo === 'limpar') ? 'Mandar para a Lixeira' : 'Pode fazer', f: async () => { vai().catch(() => {}); return ''; } }, { r: 'Hoje não', pri: true, f: async () => 'Certo. Não mexi em nada.' }] }); return { perguntou: true };
}
async function quantos(r) { const l = r.faco.find(a => a.tipo === 'limpar'), c = r.faco.find(a => a.tipo === 'comando'); if (l) { const p = await C._t.planejar(C.receita({ fazer: 'lixeira', filtro: { mais_velho_dias: l.dias } }), C.pastaOk(l.pasta)), n = p.P.length; return n && `Mando para a Lixeira ${n} ${n === 1 ? 'arquivo' : 'arquivos'} de ${nomeP(l.pasta)} sem mudança há mais de ${l.dias} dias, ${C.tam(p.L.reduce((t, a) => t + a.t, 0))}?`; } const k = C.acharNome(c.nome); if (!k) return ''; const p = await C._t.planejar(C.receita(k.receita), C.pastaOk(c.pasta)), n = p.P.length; return n && `Faço “${k.nome}” em ${n} ${n === 1 ? 'arquivo' : 'arquivos'} de ${nomeP(c.pasta)}?`; }

/* ---------- vigiar ---------- */
let rel = null, relLento = null, antesP = null, antesD = null, sumindo = new Map(), olhando = false, longeFeito = new Set(), vigias = new Map(), pastaFeita = new Map(), ligado = false;
const vivas = () => { const d = ler(); return d.pausadas ? [] : d.lista.filter(r => r.ligada); };
async function olhar() {
  if (olhando) return; olhando = true; try {
    const V = vivas(); for (const r of V) if (r.quando.tipo === 'longe') { const o = dep.ocioso(); if (o < 60) longeFeito.delete(r.id); else if (o >= r.quando.minutos * 60 && !longeFeito.has(r.id) && !dep.cheia()) { longeFeito.add(r.id); aconteceu(r.id).catch(() => {}); } }
    if (!V.some(r => /^(programa_|pendrive)/.test(r.quando.tipo)) && !silencio.programa) { antesP = antesD = null; return; }
    const e = await dep.jan.vigiar(), P = new Set(e.programas), D = new Map(e.discos.map(x => [x.serie || x.letra, x]));
    if (antesP) {
      for (const p of P) { sumindo.delete(p); if (!antesP.has(p)) for (const r of V) if (r.quando.tipo === 'programa_abriu' && mesmoPrograma(r.quando.programa, p) && ![...antesP].some(q => mesmoPrograma(r.quando.programa, q))) aconteceu(r.id).catch(() => {}); }
      // some por duas olhadas seguidas antes de valer como fechado: há programa que troca de janela ao abrir um arquivo
      for (const p of antesP) if (!P.has(p)) { const n = (sumindo.get(p) || 0) + 1; if (n < 2) { sumindo.set(p, n); P.add(p); continue; } sumindo.delete(p); const fechou = nome => mesmoPrograma(nome, p) && ![...P].some(q => mesmoPrograma(nome, q)); if (silencio.programa && fechou(silencio.programa)) falar(); for (const r of V) if (r.quando.tipo === 'programa_fechou' && fechou(r.quando.programa)) aconteceu(r.id).catch(() => {}); }
    }
    if (antesD) for (const [k, x] of D) if (!antesD.has(k)) for (const r of V) if (r.quando.tipo === 'pendrive' && (r.quando.qualquer || r.quando.serie === x.serie)) aconteceu(r.id, { disco: x }).catch(() => {});
    antesP = P; antesD = D;
  } catch (_) {} finally { olhando = false; }
}
const TEMP = /\.(crdownload|part|partial|tmp|download|opdownload|lnk|ini)$/i;
const listar = p => { try { return new Set(fs.readdirSync(p).map(n => n.toLowerCase())); } catch (_) { return null; } };
// pasta com regra de arquivo: o que já estava lá não conta; o novo só vale quando para de crescer
function vigiarPasta(p) { const v = { p, vistos: listar(p), w: null, olhando: new Set() }; try { v.w = fs.watch(p, (_, n) => { if (n) novo(v, String(n)).catch(() => {}); else varrer(v); }); v.w.on('error', () => { try { v.w.close(); } catch (_) {} v.w = null; }); } catch (_) {} return v; }
function varrer(v) { let es; try { es = fs.readdirSync(v.p); } catch (_) { return; } if (!v.vistos) { v.vistos = new Set(es.map(n => n.toLowerCase())); return; } const agora = new Set(es.map(n => n.toLowerCase())); for (const n of v.vistos) if (!agora.has(n)) v.vistos.delete(n); for (const n of es) novo(v, n).catch(() => {}); }
async function novo(v, n) {
  const k = n.toLowerCase(), p = path.join(v.p, n); if (!v.vistos || v.olhando.has(k) || /^[.~$]/.test(n)) return; if (v.vistos.has(k)) { if (!fs.existsSync(p)) v.vistos.delete(k); return; } if (TEMP.test(n)) return; v.olhando.add(k);
  try { let t = -1; for (let i = 0; i < 400; i++) { const st = await fsp.stat(p).catch(() => null); if (!st) return; if (!st.isFile()) { v.vistos.add(k); return; } if (st.size > 0 && st.size === t) break; t = st.size; await dep.espera(dep.pausaArquivo); if (!vigias.has(v.p)) return; } if (v.vistos.has(k)) return; v.vistos.add(k); if (!ignorado(p)) await chegou(v.p, p); } finally { v.olhando.delete(k); }
}
async function serveArquivo(q, p, x) { const n = path.basename(p), e = path.extname(n).slice(1).toLowerCase(); if (q.contem && !N(n).includes(N(q.contem))) return false; if (!q.que) return true; if (q.que !== 'boleto') return ARQ[q.que].includes(e); if (!/^(pdf|jpe?g|png)$/.test(e)) return false; try { x.boleto = x.boleto || await dep.boleto(p); } catch (_) { x.boleto = { boleto: /boleto|fatura/i.test(n), vence: '' }; } return x.boleto.boleto; }
async function chegou(pasta, p) { const x = { arquivo: p }; for (const r of vivas()) { if (r.quando.tipo !== 'arquivo' || N(r.quando.pasta) !== N(pasta) || !fs.existsSync(x.arquivo)) continue; if (await serveArquivo(r.quando, x.arquivo, x)) { await aconteceu(r.id, x); if (x.arquivo !== p) break; } } }   // guardado por uma regra: as outras não correm atrás
async function pastas() { for (const v of vigias.values()) varrer(v); for (const r of vivas()) if (r.quando.tipo === 'pasta_maior' && Date.now() - (pastaFeita.get(r.id) || 0) > 864e5) { try { const { t } = await tamDe(r.quando.pasta); if (t > r.quando.gb * 1e9) { pastaFeita.set(r.id, Date.now()); await aconteceu(r.id, { porque: `${nomeP(r.quando.pasta)} passou de ${String(r.quando.gb).replace('.', ',')} GB.` }); } } catch (_) {} } }
async function ajustar() {   // liga só o que as regras de agora precisam
  if (!ligado) return; const V = vivas(), P = new Set(V.filter(r => r.quando.tipo === 'arquivo').map(r => r.quando.pasta)); for (const [p, v] of vigias) if (!P.has(p)) { try { v.w && v.w.close(); } catch (_) {} vigias.delete(p); } for (const p of P) if (!vigias.has(p)) vigias.set(p, vigiarPasta(p));
  const rapido = V.some(r => /^(programa_|pendrive|longe)/.test(r.quando.tipo)) || silencio.programa; if (rapido && !rel) { rel = setInterval(olhar, 3000); rel.unref?.(); olhar(); } else if (!rapido && rel) { clearInterval(rel); rel = null; antesP = antesD = null; }
  const lento = V.some(r => /^(arquivo|pasta_maior)$/.test(r.quando.tipo)); if (lento && !relLento) { relLento = setInterval(() => { pastas().catch(() => {}); }, 300e3); relLento.unref?.(); } else if (!lento && relLento) { clearInterval(relLento); relLento = null; }
}
function start() { ligado = true; ajustar().catch(() => {}); const t = setTimeout(() => pastas().catch(() => {}), 90e3); t.unref?.(); }
function stop() { ligado = false; clearInterval(rel); clearInterval(relLento); rel = relLento = null; for (const v of vigias.values()) try { v.w && v.w.close(); } catch (_) {} vigias.clear(); antesP = antesD = null; dep.jan.parar && dep.jan.parar(); }

/* ---------- a tela ---------- */
const quandoFoi = t => { const d = new Date(t), h = `${B.pad(d.getHours())}:${B.pad(d.getMinutes())}`, n = B.diasEntre(B.dia(d), B.dia()); return n === 0 ? `hoje, ${h}` : n === 1 ? `ontem, ${h}` : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }); };
async function regras_ver() { const d = ler(); return { pausadas: !!d.pausadas, lista: d.lista.map(r => ({ id: r.id, quando: quandoTxt(r.quando), faco: facoTxt(r.faco), ligada: r.ligada, pede: pede(r), hist: r.hist.map((h, i) => ({ t: h.t, dia: quandoFoi(h.t), texto: h.texto, ok: h.ok, volta: i < 5 && !!h.volta && !h.desfeito, desfeito: !!h.desfeito })) })) }; }
async function regra_ligar({ id, ligada } = {}) { const d = ler(), r = d.lista.find(x => x.id === id); if (!r) throw new Error('Essa regra não existe mais.'); r.ligada = ligada !== false; gravar(d); if (!r.ligada && r.faco.some(a => a.tipo === 'silenciar')) falar(); await ajustar(); return { ligada: r.ligada }; }
async function regras_pausar({ tudo } = {}) { const d = ler(); d.pausadas = tudo !== false; gravar(d); if (d.pausadas) falar(); await ajustar(); return { pausadas: d.pausadas, resposta: d.pausadas ? 'Pausei todas as regras.' : 'Religuei as regras.' }; }
async function regra_testar({ id } = {}) {
  const r = ler().lista.find(x => x.id === id); if (!r) throw new Error('Essa regra não existe mais.'); const q = r.quando, x = { teste: true };
  if (q.tipo === 'pendrive') { const d = (await dep.jan.vigiar()).discos.find(y => q.qualquer || y.serie === q.serie); if (!d) throw new Error('Conecte o pendrive para testar.'); x.disco = d; }
  if (q.tipo === 'arquivo') { const l = fs.readdirSync(q.pasta).filter(n => !TEMP.test(n)).map(n => path.join(q.pasta, n)).map(p => { try { const st = fs.statSync(p); return st.isFile() ? [p, st.mtimeMs] : null; } catch (_) { return null; } }).filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 40); for (const [p] of l) { const y = {}; if (await serveArquivo(q, p, y)) { Object.assign(x, y, { arquivo: p }); break; } } if (!x.arquivo) throw new Error(`Não há ${QUE[q.que]}${q.contem ? ` com “${q.contem}” no nome` : ''} em ${nomeP(q.pasta)} para testar.`); }
  const o = await aconteceu(id, x); return o || { texto: 'A NOVA está bloqueada.' };
}
async function regra_desfazer({ id, t } = {}) { const r = ler().lista.find(x => x.id === id), h = r && r.hist.find(x => x.t === t); if (!h || !h.volta || h.desfeito) return { ok: false, resposta: 'Isso já foi desfeito.' }; const n = []; for (const v of h.volta) { const o = await voltar(v); if (o) n.push(o); } const d = ler(), y = (d.lista.find(x => x.id === id) || { hist: [] }).hist.find(x => x.t === t); if (y) { y.desfeito = true; delete y.volta; gravar(d); } return { ok: true, resposta: 'Desfiz.' + (n.length ? ' Só ' + n.join(' e ') + '.' : '') }; }
let apagada = null;
async function regra_apagar({ id } = {}) { const d = ler(), i = d.lista.findIndex(x => x.id === id); if (i >= 0) { apagada = { i, r: d.lista[i] }; d.lista.splice(i, 1); gravar(d); if (apagada.r.faco.some(a => a.tipo === 'silenciar')) falar(); await ajustar(); } return { ok: true }; }
async function regra_apagar_volta() { if (!apagada) return { ok: false }; const d = ler(); d.lista.splice(apagada.i, 0, apagada.r); gravar(d); apagada = null; await ajustar(); return { ok: true }; }
const paraBarra = () => { if (travada()) return []; const d = ler(); return d.lista.length ? [d.pausadas ? { nome: 'Religar as regras', alvo: 'ligar' } : { nome: 'Pausar todas as regras', alvo: 'pausar' }] : []; };
module.exports = { setHooks, start, stop, paraBarra, TOOLS: { regras_ver, regra_entender, regra_completar, regra_salvar, regra_ligar, regras_pausar, regra_testar, regra_desfazer, regra_apagar, regra_apagar_volta }, _t: { dep, porCodigo, mesmoPrograma, aconteceu, olhar, pastas, copiarPasta, quandoTxt, facoTxt, vigias, zerar: () => { antesP = antesD = null; sumindo.clear(); longeFeito.clear(); ultimo.clear(); pastaFeita.clear(); ignorados.clear(); } } };

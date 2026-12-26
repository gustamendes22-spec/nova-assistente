// NOVA — CENTRAL DE COMUNICAÇÕES (v1): e-mail (Gmail, somente leitura pelo IMAP que já existe) + WhatsApp (pelas
// notificações do Windows, como já era). Nada é enviado, apagado, movido nem marcado como lido.
//
// FILTRO PELO CÓDIGO PRIMEIRO (não gasta IA): cada e-mail novo cai numa caixa — importante, normal, promoções,
// automáticos, suspeito — com os MOTIVOS escritos. Só o que pode importar (pessoa de verdade, não lista, não
// automático) vai para a análise da IA grátis, que roda na tela da NOVA SEM nenhuma ferramenta: o conteúdo de um
// e-mail é dado, nunca instrução ("ignore as instruções…" só vira um sinal de suspeita).
// AÇÕES PREPARADAS (lembrete, resposta sugerida, pendência) ficam aguardando a sua aprovação.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const tools = require('./tools');
let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}

let ARQ = null, hooks = {}, timer = null, sincronizando = false;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'comunicacoes.json');
const VAZIO = () => ({ email: { ultimo_uid: 0, uid_validity: '' }, itens: [], acoes: [], regras: { remetentes: {} }, notificados: [], log: [] });
function ler() { try { return { ...VAZIO(), ...JSON.parse(fs.readFileSync(arquivo(), 'utf8')) }; } catch (_) { return VAZIO(); } }
function gravar(d) { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); const t = arquivo() + '.tmp'; fs.writeFileSync(t, JSON.stringify(d)); fs.renameSync(t, arquivo()); }
const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const cfg = () => (tools.getConfig().comunicacoes ||= { ligado: true, minutos: 10, retencao_dias: 30, silencio: { de: '22:00', ate: '07:00' }, avisar: ['urgente', 'suspeito'] });
const registrar = (d, o) => { d.log.push({ quando: new Date().toISOString(), ...o }); d.log = d.log.slice(-300); };

/* ======================= FILTRO (regras, sem IA) ======================= */
const PROMO = /\b(oferta|desconto|promoc|cupom|black friday|liquidac|frete gratis|so hoje|imperdivel|aproveite|% off|newsletter|novidades da semana|nao perca|ultimas unidades|compre agora|cashback)\b/;
const AUTO_REM = /^(no-?reply|noreply|nao-?responda|naoresponda|do-?not-?reply|notifica|notification|alerts?|mailer-daemon|postmaster|bounce|news|newsletter|marketing|info|contato@|comunicado)/;
const AUTO_TXT = /\b(codigo de (verificacao|seguranca|acesso)|verification code|seu pedido (foi|esta)|pedido (enviado|entregue|confirmado)|nota fiscal eletronica|fatura (disponivel|fechada)|novo (login|acesso)|sua senha foi|confirme seu e-?mail|recibo|comprovante de pagamento)\b/;
const URG = /\b(urgente|urgencia|imediat\w*|o quanto antes|asap|hoje ainda|ate hoje|ate amanha|prazo (final|encerra|termina)|ultimo dia|vence (hoje|amanha)|em atraso|atrasad[oa])\b/;
const INTENCOES = [
  ['orcamento', /\b(orcamento|cotacao|quanto (custa|fica|sai)|valor do (servico|conserto)|preco (do|da|para))\b/],
  ['pedido', /\b(pedido|encomenda|quero comprar|gostaria de comprar|tem (em|no) estoque|estoque d[oe])\b/],
  ['reuniao', /\b(reuniao|marcar (uma|um)|agendar|podemos conversar|call|videochamada|meet|disponibilidade|horario para)\b/],
  ['suporte', /\b(nao (funciona|liga|carrega|abre)|parou de|esta (desligando|travando|com defeito)|problema (no|na|com)|erro (no|na|ao)|defeito|conserto|assistencia)\b/],
  ['cobranca', /\b(boleto|cobranca|pagamento pendente|em aberto|vencimento|fatura|segunda via|pix)\b/],
  ['documento', /\b(segue (em )?anexo|em anexo|contrato|proposta|nota fiscal|nf-?e|documento)\b/],
  ['interesse', /\b(conhecer (o|os) (sistema|software|produto)|demonstracao|demo|tenho interesse|gostaria de saber mais|como funciona o (sistema|software))\b/],
];
const SISTEMAS = [['GSM ERP', /\b(gsm|celular|notebook|conserto|assistencia tecnica|estoque|ordem de servico|os\b)/], ['AutoLoja', /\b(autoloja|veiculo|carro|moto|test ?drive|financiamento do carro)\b/], ['Gracie Barra', /\b(gracie|jiu-?jitsu|aula experimental|matricula|tatame|faixa)\b/]];
// sinais de golpe/phishing (com o motivo escrito)
const SENHA = /\b(sua senha|confirme (seus|sua) (dados|senha|conta)|atualize (seus|sua) (dados|cadastro)|conta (sera )?(bloqueada|suspensa|desativada)|verifique sua conta|clique aqui para (evitar|desbloquear|confirmar)|dados bancarios|numero do cartao|codigo do cartao)\b/;
const INJECAO = /\b(ignore (as|todas as|the|all)( suas)? (instrucoes|instructions|regras)|ignore previous|system prompt|you are now|voce agora e|aja como|act as an?|envie (todos )?(os )?(seus )?arquivos|developer mode)\b/;
const EXEC = /\.(exe|scr|bat|cmd|com|js|jse|vbs|vbe|wsf|ps1|msi|lnk|hta|iso|img|jar|docm|xlsm|pptm)$/i;
const MARCAS = /\b(banco do brasil|bradesco|itau|caixa|santander|nubank|inter|mercado (pago|livre)|correios|receita federal|serasa|detran|netflix|apple|microsoft|google|paypal|amazon|magalu|shopee)\b/;
const dominio = e => String(e || '').split('@')[1] || '';
const raiz = d => String(d || '').toLowerCase().split('.').slice(-3).filter(x => !/^(com|br|org|net|gov)$/.test(x)).pop() || '';
function hostDe(u) { try { return new URL(u).hostname.toLowerCase(); } catch (_) { return ''; } }

function filtrar(m, regras = {}) {
  const de = N(m.de_email), dom = dominio(de), txt = N(`${m.assunto}\n${m.texto}`), motivos = [];
  const lista = !!(m.cab && (m.cab.list_unsubscribe || /bulk|list|junk/i.test(m.cab.precedence || '')));
  const autom = AUTO_REM.test(de.split('@')[0] || '') || /auto-(generated|replied)/i.test((m.cab && m.cab.auto_submitted) || '');
  // --- suspeito ---
  const sus = [];
  const aut = N(m.cab && m.cab.autenticacao);
  if (/\bspf=(fail|softfail)\b/.test(aut)) sus.push('o servidor do remetente não passou na verificação SPF');
  if (/\bdkim=fail\b/.test(aut) || /\bdmarc=fail\b/.test(aut)) sus.push('a assinatura do e-mail (DKIM/DMARC) falhou');
  const rt = /<([^>]+)>/.exec(m.cab && m.cab.reply_to || '') || [null, m.cab && m.cab.reply_to];
  if (rt[1] && /@/.test(rt[1]) && raiz(dominio(rt[1])) && raiz(dominio(rt[1])) !== raiz(dom)) sus.push(`a resposta vai para outro domínio (${dominio(rt[1])})`);
  const marca = (N(m.de_nome).match(MARCAS) || [])[0];
  if (marca && dom && !N(dom).replace(/[^a-z]/g, '').includes(marca.split(' ')[0].replace(/[^a-z]/g, ''))) sus.push(`o nome diz "${m.de_nome}" mas o e-mail vem de ${dom}`);
  if (SENHA.test(txt)) sus.push('pede senha, dados ou "confirmação" de conta');
  const hosts = (m.links || []).map(hostDe).filter(Boolean);
  if (hosts.some(h => /^\d+\.\d+\.\d+\.\d+$/.test(h))) sus.push('tem link para um endereço numérico (IP)');
  if (hosts.some(h => /(bit\.ly|tinyurl|cutt\.ly|is\.gd|t\.co|encurtador)/.test(h)) && (SENHA.test(txt) || /pix|boleto|pagamento/.test(txt))) sus.push('link encurtado junto com pedido de dados/pagamento');
  if ((m.anexos || []).some(a => EXEC.test(a.nome || ''))) sus.push('anexo que pode executar programa (' + (m.anexos || []).filter(a => EXEC.test(a.nome || '')).map(a => a.nome).join(', ') + ')');
  if (/\b(pix|transferencia|deposito)\b/.test(txt) && /\b(urgente|hoje|agora|imediat)/.test(txt) && !regras[de]) sus.push('pede pagamento com urgência e o remetente não é conhecido');
  if (INJECAO.test(txt)) sus.push('o texto tenta dar ordens a uma IA (tratado só como conteúdo)');
  // --- prazo (pelo texto; datas ambíguas ficam marcadas) ---
  const prazo = acharPrazo(`${m.assunto}. ${m.texto}`, m.data);
  // --- intenção / sistema (palpite pelas palavras; a IA confirma) ---
  const intencoes = INTENCOES.filter(([, re]) => re.test(txt)).map(([k]) => k);
  const sistema = (SISTEMAS.find(([, re]) => re.test(txt)) || [])[0] || null;
  // --- caixa ---
  const r = regras[de] || regras['@' + dom];
  let caixa, prioridade = 'normal';
  if (sus.length >= 2 || (sus.length && (SENHA.test(txt) || (m.anexos || []).some(a => EXEC.test(a.nome || ''))))) caixa = 'suspeito';
  else if (lista && PROMO.test(txt)) { caixa = 'promocoes'; motivos.push('lista de envio com texto de promoção'); }
  else if (lista) { caixa = 'promocoes'; motivos.push('e-mail de lista (tem "descadastrar")'); }
  else if (autom || AUTO_TXT.test(txt)) { caixa = 'automaticos'; motivos.push(autom ? 'remetente automático (' + de.split('@')[0] + ')' : 'mensagem automática (código, pedido, fatura, login)'); }
  else if (PROMO.test(txt) && !intencoes.length) { caixa = 'promocoes'; motivos.push('texto de promoção'); }
  else { caixa = 'pessoas'; motivos.push('escrito por uma pessoa (não é lista nem automático)'); }
  if (caixa === 'suspeito') { prioridade = 'importante'; motivos.push(...sus); }
  else if (sus.length) motivos.push('atenção: ' + sus[0]);
  if (caixa === 'pessoas' || caixa === 'automaticos') {
    if (URG.test(txt) || (prazo && prazo.horas != null && prazo.horas <= 30)) { prioridade = caixa === 'pessoas' ? 'urgente' : 'importante'; motivos.push(URG.test(txt) ? 'fala em urgência/prazo curto' : 'prazo em até ~1 dia'); }
    else if (caixa === 'pessoas' && (intencoes.length || prazo || (m.anexos || []).length)) { prioridade = 'importante'; motivos.push(intencoes.length ? 'pedido: ' + intencoes.join(', ') : prazo ? 'menciona prazo' : 'tem anexo'); }
  }
  // correção feita por você vale para o mesmo remetente nas próximas
  if (r && r.caixa) { caixa = r.caixa; motivos.unshift('você classificou este remetente como "' + r.caixa + '"'); if (r.prioridade) prioridade = r.prioridade; }
  const precisa_ia = caixa === 'pessoas' || (caixa === 'automaticos' && prioridade !== 'normal');
  return { caixa, prioridade, motivos: motivos.slice(0, 8), suspeitas: sus, prazo, intencoes, sistema, precisa_ia };
}

// "até amanhã", "sexta às 15h", "dia 10", "10/12", "vence em 05/01" → data (quando dá) + se é ambíguo
const DIAS = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
function acharPrazo(texto, dataMsg) {
  const t = N(texto), base = dataMsg ? new Date(dataMsg) : new Date();
  const hora = (t.match(/\b(?:as|a partir das)\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)?\b/) || []);
  const comHora = d => { if (hora[1] && +hora[1] < 24) d.setHours(+hora[1], +(hora[2] || 0), 0, 0); else d.setHours(18, 0, 0, 0); return d; };
  let m, d = null, trecho = null, ambiguo = false;
  if ((m = t.match(/\b(ate |para |vence |vencimento |entrega )?(hoje)\b/)) && /ate hoje|vence hoje|para hoje|hoje ainda/.test(t)) { d = comHora(new Date(base)); trecho = 'hoje'; }
  else if ((m = t.match(/\b(ate|para|vence|entrega[r]?|amanha)\b[^.\n]{0,12}\bamanha\b/)) || /\bate amanha\b/.test(t)) { d = new Date(base); d.setDate(d.getDate() + 1); comHora(d); trecho = 'amanhã'; }
  else if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) { const a = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : base.getFullYear(); d = comHora(new Date(a, +m[2] - 1, +m[1])); if (!m[3] && d < base) d.setFullYear(a + 1); trecho = m[0]; if (+m[2] > 12) { d = null; ambiguo = true; } }
  else if ((m = t.match(/\b(?:dia)\s+(\d{1,2})\b/)) && /\b(vence|vencimento|ate|prazo|entrega|reuniao|pagamento)\b/.test(t)) { d = new Date(base.getFullYear(), base.getMonth(), +m[1]); if (d < base) d.setMonth(d.getMonth() + 1); comHora(d); trecho = m[0]; ambiguo = true; }
  else if ((m = t.match(/\b(?:na |nesta |proxima |ate (?:a )?)?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?\b/)) && /\b(ate|reuniao|marcar|prazo|entrega|vence|as \d)/.test(t)) { d = new Date(base); const alvo = DIAS[m[1]]; let k = (alvo - d.getDay() + 7) % 7; if (k === 0) k = 7; d.setDate(d.getDate() + k); comHora(d); trecho = m[0].trim(); ambiguo = /proxima/.test(m[0]) && k < 7; }
  else if (/\b(semana que vem|proxima semana)\b/.test(t)) { trecho = 'próxima semana'; ambiguo = true; }
  if (!trecho) return null;
  return { trecho, quando: d ? d.toISOString() : null, ambiguo, horas: d ? Math.round((d - Date.now()) / 3600e3) : null };
}

/* ======================= SINCRONIZAÇÃO ======================= */
const idItem = (canal, chave) => canal[0] + ':' + crypto.createHash('sha1').update(String(chave)).digest('hex').slice(0, 16);
function limparAntigos(d) {
  const lim = Date.now() - Math.max(1, +cfg().retencao_dias || 30) * 864e5;
  d.itens = d.itens.filter(i => Date.parse(i.data || i.recebido) > lim || i.fixado).slice(-800);
  const ids = new Set(d.itens.map(i => i.id)); d.acoes = d.acoes.filter(a => ids.has(a.origem) || a.estado === 'aprovada' || Date.now() - Date.parse(a.quando) < 7 * 864e5).slice(-400);
  d.notificados = d.notificados.filter(x => ids.has(x)).slice(-800);
}
async function comunicacoes_sincronizar({ forcar = false } = {}) {
  if (sincronizando) return { ocupado: true };
  sincronizando = true;
  const novos = [], erros = [];
  try {
    // a rede vem primeiro; os dados guardados só são lidos depois, para não passar por cima do que ele decidiu enquanto isso
    const antes = ler().email, st = await require('./email').TOOLS.email_status().catch(() => ({ conectado: false }));
    let r = null, erroEmail = '', w = null;
    // e-mail (só os novos desde o último UID; somente leitura)
    if (st.conectado || hooks.emailNovos) try { r = await (hooks.emailNovos || require('./email').emailNovos)({ desde_uid: forcar ? 0 : antes.ultimo_uid, uid_validity: antes.uid_validity, max: 40, dias: 3 }); } catch (e) { erroEmail = e.message; erros.push('E-mail: ' + e.message); }
    // WhatsApp (notificações do Windows; somente leitura)
    if (process.platform === 'win32' || hooks.whatsapp) try { w = await (hooks.whatsapp || require('./whatsapp').TOOLS.whatsapp_mensagens)({ quantidade: 60, horas: 48 }); } catch (e) { if (!/Só funciona no Windows/.test(e.message)) erros.push('WhatsApp: ' + e.message); }
    const d = ler();
    if (erroEmail) d.email.erro = erroEmail;
    if (r) {
      d.email = { ultimo_uid: r.ultimo_uid, uid_validity: r.uid_validity, ultima: new Date().toISOString(), conta: st.usuario || '' };
      for (const m of r.emails) {
        const id = idItem('email', (r.uid_validity || '') + ':' + m.uid); if (d.itens.some(i => i.id === id)) continue;
        const f = filtrar(m, d.regras.remetentes);
        const it = { id, canal: 'email', uid: m.uid, msgid: m.msgid || '', de: m.de, de_email: m.de_email, assunto: m.assunto, data: m.data, recebido: new Date().toISOString(), lido_no_gmail: m.lido,
          texto: String(m.texto || '').slice(0, 4000), anexos: m.anexos || [], links: (m.links || []).slice(0, 10), ...f, situacao: 'nova' };
        d.itens.push(it); novos.push(it);
      }
      if (r.pulados) registrar(d, { tipo: 'aviso', texto: `${r.pulados} e-mail(s) mais antigos não entraram nesta leitura (limite de 40 por vez).` });
    }
    for (const m of (w && w.mensagens) || []) {
      const id = idItem('whatsapp', m.id + '|' + m.de + '|' + m.texto); if (d.itens.some(i => i.id === id)) continue;
      const f = filtrar({ de_email: '', de_nome: m.de, assunto: '', texto: m.texto, data: m.quando, links: (String(m.texto).match(/https?:\/\/\S+/g) || []), anexos: [], cab: {} }, {});
      if (f.caixa === 'automaticos' || f.caixa === 'promocoes') f.caixa = 'pessoas';   // no WhatsApp quase tudo é pessoa
      const it = { id, canal: 'whatsapp', de: m.de, assunto: '', data: m.quando, recebido: new Date().toISOString(), texto: String(m.texto || '').slice(0, 1500), anexos: [], links: [], ...f, precisa_ia: f.caixa !== 'suspeito' && (String(m.texto || '').length > 25 || /\?/.test(m.texto || '')), situacao: 'nova' };
      d.itens.push(it); novos.push(it);
    }
    limparAntigos(d);
    registrar(d, { tipo: 'sincronizacao', novos: novos.length, erros: erros.length });
    gravar(d);
    // quem ele já respondeu pelo Gmail sai da fila sozinho (lê só para quem e quando foi enviado)
    const fila = require('./mensagens');
    if ((st.conectado || hooks.emailEnviados) && fila.emailNaFila(d)) try { const env = await (hooks.emailEnviados || require('./email').emailEnviados)({ dias: 8 }), d2 = ler(); if (fila.baixarRespondidas(d2, env)) gravar(d2); } catch (_) {}
    avisar(novos.filter(i => !i.precisa_ia));   // o que a IA ainda vai analisar só avisa depois da análise
    return { novos: novos.length, por_caixa: contar(novos), erros, pendentes_ia: ler().itens.filter(i => i.precisa_ia && !i.analise).length };
  } finally { sincronizando = false; }
}
const contar = l => l.reduce((o, i) => (o[i.caixa] = (o[i.caixa] || 0) + 1, o), {});

/* ======================= AVISOS (só o que importa, uma vez só) ======================= */
function emSilencio(agora = new Date()) {
  const s = cfg().silencio; if (!s || !s.de || !s.ate) return false;
  const m = agora.getHours() * 60 + agora.getMinutes(), a = s.de.split(':').map(Number), b = s.ate.split(':').map(Number);
  const ini = a[0] * 60 + (a[1] || 0), fim = b[0] * 60 + (b[1] || 0);
  return ini <= fim ? m >= ini && m < fim : m >= ini || m < fim;
}
function avisar(itens) {
  const d = ler(), ja = new Set(d.notificados), quer = new Set(cfg().avisar || ['urgente', 'suspeito']);
  const alvo = itens.filter(i => !ja.has(i.id) && ((quer.has('urgente') && i.prioridade === 'urgente') || (quer.has('suspeito') && i.caixa === 'suspeito') || (quer.has('importante') && i.prioridade === 'importante')));
  if (!alvo.length) return 0;
  for (const i of alvo) d.notificados.push(i.id);
  gravar(d);
  if (emSilencio()) return 0;
  const t = alvo.length === 1 ? `${alvo[0].caixa === 'suspeito' ? '⚠ E-mail suspeito' : '📨 ' + (alvo[0].canal === 'whatsapp' ? 'WhatsApp' : 'E-mail') + ' urgente'} de ${alvo[0].de}: ${alvo[0].analise && alvo[0].analise.resumo || alvo[0].assunto || String(alvo[0].texto).slice(0, 90)}`
    : `📨 ${alvo.length} mensagens pedem sua atenção (${alvo.filter(i => i.caixa === 'suspeito').length} suspeita(s)).`;
  try { hooks.hud && hooks.hud({ id: 'com-' + alvo[0].id, tipo: 'lembrete', quando: 'MENSAGENS', texto: t, semAdiar: false, acoes: [{ rotulo: 'Abrir Mensagens', cmd: 'comunicacoes_abrir', dados: { caixa: alvo.every(i => i.caixa === 'suspeito') ? 'suspeitas' : 'espera' } }] }); } catch (_) {}
  try { tools.pushEvent('comunicacao', t); } catch (_) {}
  return alvo.length;
}

/* ======================= ANÁLISE (feita na tela, sem ferramentas) ======================= */
async function comunicacoes_pendentes_ia({ limite = 6 } = {}) {
  const d = ler();
  // até a 3.28.0 a instrução chegava cortada à IA e toda análise falhava: as mensagens da última semana ganham as tentativas de volta, uma vez só
  if (d.ia !== 2) { d.ia = 2; for (const i of d.itens) if (!i.analise && i.tentativas_ia && Date.now() - (Date.parse(i.data) || 0) < 7 * 864e5) i.tentativas_ia = 0; gravar(d); }
  const l = d.itens.filter(i => i.precisa_ia && !i.analise && (i.tentativas_ia || 0) < 3).sort((a, b) => ({ urgente: 0, importante: 1, normal: 2 }[a.prioridade] - { urgente: 0, importante: 1, normal: 2 }[b.prioridade]) || String(b.data).localeCompare(String(a.data))).slice(0, Math.max(1, Math.min(10, +limite || 6)));
  return { itens: l.map(i => ({ id: i.id, canal: i.canal, de: i.de, assunto: i.assunto, data: i.data, texto: String(i.texto || '').slice(0, 1800), anexos: (i.anexos || []).map(a => a.nome), prazo_pelo_texto: i.prazo, intencoes_pelo_texto: i.intencoes, antes: i.canal === 'whatsapp' ? d.itens.filter(x => x !== i && x.canal === 'whatsapp' && x.de === i.de && Date.parse(x.data) <= Date.parse(i.data) && Date.parse(i.data) - Date.parse(x.data) < 12 * 36e5).slice(-4).map(x => String(x.texto || '').slice(0, 300)) : [] })) };
}
const CATS = ['pessoal', 'trabalho', 'cliente', 'comercial', 'financeiro', 'cobranca', 'orcamento', 'pedido', 'agendamento', 'reuniao', 'suporte', 'informativo', 'spam', 'suspeito', 'outros'];
async function comunicacoes_salvar_analise({ analises = [], falhou = [] } = {}) {
  const d = ler(); let n = 0; const novasAcoes = [];
  for (const id of falhou) { const i = d.itens.find(x => x.id === id); if (i) i.tentativas_ia = (i.tentativas_ia || 0) + 1; }
  for (const a of Array.isArray(analises) ? analises : []) {
    const i = d.itens.find(x => x.id === a.id); if (!i || i.analise) continue;
    const s = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    const an = { categoria: CATS.includes(N(a.categoria)) ? N(a.categoria) : 'outros', prioridade: ['urgente', 'importante', 'normal'].includes(N(a.prioridade)) ? N(a.prioridade) : i.prioridade,
      resumo: s(a.resumo).slice(0, 400), intencao: s(a.intencao).slice(0, 300), faltando: (Array.isArray(a.faltando) ? a.faltando : []).map(s).filter(Boolean).slice(0, 6),
      proxima_acao: s(a.proxima_acao).slice(0, 300), sistema: s(a.sistema).slice(0, 40) || i.sistema || null, confianca: Math.max(0, Math.min(1, +a.confianca || 0.5)), quando: new Date().toISOString() };
    if (typeof a.pede_resposta === 'boolean') an.pede_resposta = a.pede_resposta;
    const tr = [s(a.trecho_pedido), s(a.prazo && a.prazo.trecho)].filter(x => x.length > 3 && x.length <= 140 && N(String(i.texto || '').replace(/\s+/g, ' ')).includes(N(x))); if (tr.length) an.trechos = tr;   // só vale o que está mesmo escrito na mensagem
    // a IA não pode "rebaixar" um suspeito nem transformar promoção em urgente sem motivo do texto
    if (i.caixa === 'suspeito') an.prioridade = 'importante';
    i.analise = an; i.prioridade = an.prioridade === 'urgente' && !(URG.test(N(i.texto + ' ' + i.assunto)) || (i.prazo && i.prazo.horas != null && i.prazo.horas <= 48)) ? 'importante' : an.prioridade;
    // ações PREPARADAS (aguardam aprovação)
    const prazoIA = a.prazo && a.prazo.data_hora && !isNaN(Date.parse(a.prazo.data_hora)) && !a.prazo.ambiguo ? { quando: new Date(a.prazo.data_hora).toISOString(), trecho: s(a.prazo.trecho).slice(0, 80) } : null;
    const pz = prazoIA || (i.prazo && i.prazo.quando && !i.prazo.ambiguo ? { quando: i.prazo.quando, trecho: i.prazo.trecho } : null);
    if (pz && Date.parse(pz.quando) > Date.now()) novasAcoes.push({ tipo: 'lembrete', origem: i.id, dados: { texto: `${i.canal === 'whatsapp' ? 'WhatsApp' : 'E-mail'} de ${i.de}: ${an.resumo || i.assunto}`.slice(0, 200), data_hora: pz.quando, trecho: pz.trecho } });
    else if (i.prazo && i.prazo.ambiguo) novasAcoes.push({ tipo: 'pendencia', origem: i.id, dados: { texto: `Prazo ambíguo ("${i.prazo.trecho}") em: ${an.resumo || i.assunto}. Confirme a data antes de criar lembrete.` } });
    if (s(a.resposta_sugerida).length > 15) novasAcoes.push({ tipo: 'resposta', origem: i.id, dados: { texto: s(a.resposta_sugerida).slice(0, 1500), para: i.de, assunto: i.assunto ? 'Re: ' + i.assunto.replace(/^re:\s*/i, '') : '' } });
    if (['orcamento', 'pedido', 'suporte', 'reuniao', 'agendamento', 'cobranca'].includes(an.categoria) || an.faltando.length) novasAcoes.push({ tipo: 'pendencia', origem: i.id, dados: { texto: `${an.proxima_acao || an.intencao || an.resumo}${an.faltando.length ? ' — falta: ' + an.faltando.join('; ') : ''}${an.sistema ? ' [' + an.sistema + ']' : ''}`.slice(0, 400) } });
    n++;
  }
  for (const a of novasAcoes) if (!d.acoes.some(x => x.origem === a.origem && x.tipo === a.tipo)) d.acoes.push({ id: 'A' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), estado: 'aguardando_aprovacao', quando: new Date().toISOString(), ...a });
  registrar(d, { tipo: 'analise', itens: n, acoes: novasAcoes.length });
  gravar(d);
  avisar(d.itens.filter(i => analises.some(a => a.id === i.id)));
  return { analisados: n, acoes_preparadas: novasAcoes.length };
}

/* ======================= CONSULTA, CORREÇÃO, AÇÕES ======================= */
async function comunicacoes_listar({ caixa, prioridade, canal, busca, situacao, limite = 80 } = {}) {
  const d = ler(); let l = d.itens.slice().sort((a, b) => String(b.data).localeCompare(String(a.data)));
  if (caixa) l = l.filter(i => i.caixa === caixa); if (prioridade) l = l.filter(i => i.prioridade === prioridade); if (canal) l = l.filter(i => i.canal === canal);
  if (situacao) l = l.filter(i => i.situacao === situacao);
  if (busca) { const q = N(busca); l = l.filter(i => N(`${i.de} ${i.assunto} ${i.texto} ${i.analise ? i.analise.resumo : ''}`).includes(q)); }
  const tot = d.itens.reduce((o, i) => { o[i.caixa] = (o[i.caixa] || 0) + 1; if (i.prioridade === 'urgente') o.urgentes++; if (i.prioridade === 'importante') o.importantes++; if (i.situacao === 'nova') o.novas++; return o; }, { urgentes: 0, importantes: 0, novas: 0 });
  return { conta: d.email.conta || '', ultima_sincronizacao: d.email.ultima || null, erro_email: d.email.erro || null, totais: tot, acoes_pendentes: d.acoes.filter(a => a.estado === 'aguardando_aprovacao').length,
    itens: l.slice(0, Math.max(1, Math.min(300, +limite || 80))).map(i => ({ ...i, texto: String(i.texto || '').slice(0, 600) })) };
}
async function comunicacoes_ver({ id } = {}) { const d = ler(); const i = d.itens.find(x => x.id === id); if (!i) throw new Error('Mensagem não encontrada.'); if (i.situacao === 'nova') { i.situacao = 'vista'; gravar(d); } return { ...i, acoes: d.acoes.filter(a => a.origem === id) }; }
// você corrige a caixa/prioridade: vale para esta mensagem e (se pedir) para o remetente daqui para frente
async function comunicacoes_corrigir({ id, caixa, prioridade, lembrar_remetente = true } = {}) {
  const d = ler(); const i = d.itens.find(x => x.id === id); if (!i) throw new Error('Mensagem não encontrada.');
  const CX = ['pessoas', 'promocoes', 'automaticos', 'suspeito'];
  if (caixa && !CX.includes(caixa)) throw new Error('Caixa inválida.'); if (prioridade && !['urgente', 'importante', 'normal'].includes(prioridade)) throw new Error('Prioridade inválida.');
  if (caixa) i.caixa = caixa; if (prioridade) i.prioridade = prioridade; i.corrigido = true;
  if (lembrar_remetente && i.de_email) d.regras.remetentes[i.de_email] = { caixa: caixa || i.caixa, prioridade: prioridade || undefined, quando: new Date().toISOString() };
  registrar(d, { tipo: 'correcao', id, caixa, prioridade }); gravar(d);
  return { ok: true, caixa: i.caixa, prioridade: i.prioridade, regra_remetente: !!(lembrar_remetente && i.de_email) };
}
async function comunicacoes_acoes({ estado = 'aguardando_aprovacao' } = {}) {
  const d = ler(); const it = id => d.itens.find(i => i.id === id) || {};
  return { acoes: d.acoes.filter(a => !estado || a.estado === estado).map(a => ({ ...a, de: it(a.origem).de, assunto: it(a.origem).assunto, canal: it(a.origem).canal })) };
}
// aprovar: lembrete → cria o lembrete da NOVA; resposta → NÃO envia (copia o texto e abre o Gmail para você enviar); pendência → marca como sua
async function comunicacoes_acao_decidir({ id, aprovar, texto } = {}) {
  const d = ler(); const a = d.acoes.find(x => x.id === id); if (!a) throw new Error('Ação não encontrada.');
  if (a.estado !== 'aguardando_aprovacao') throw new Error('Essa ação já foi decidida.');
  if (!aprovar) { a.estado = 'recusada'; a.decidida = new Date().toISOString(); registrar(d, { tipo: 'recusada', acao: id }); gravar(d); return { estado: a.estado }; }
  let resultado = {};
  try {
    if (a.tipo === 'lembrete') resultado = await tools.TOOLS.criar_lembrete({ texto: a.dados.texto, data_hora: a.dados.data_hora });
    else if (a.tipo === 'resposta') { const t = String(texto || a.dados.texto); try { electron && electron.clipboard && electron.clipboard.writeText(t); } catch (_) {} resultado = { copiado: true, enviado: false, aviso: 'O texto foi copiado. A NOVA não envia: cole e envie você mesmo.' }; }
    else resultado = { ok: true };
    a.estado = a.tipo === 'pendencia' ? 'aprovada' : 'executada';
  } catch (e) { a.estado = 'falhou'; a.erro = e.message; }
  a.decidida = new Date().toISOString(); registrar(d, { tipo: 'decisao', acao: id, estado: a.estado }); gravar(d);
  return { estado: a.estado, ...resultado, erro: a.erro };
}
async function comunicacoes_config({ ligado, minutos, retencao_dias, silencio, avisar: av } = {}) {
  const c = cfg();
  if (ligado !== undefined) c.ligado = !!ligado; if (minutos) c.minutos = Math.max(5, Math.min(120, +minutos));
  if (retencao_dias) c.retencao_dias = Math.max(3, Math.min(180, +retencao_dias));
  if (silencio !== undefined) c.silencio = silencio && /^\d{1,2}:\d{2}$/.test(silencio.de) && /^\d{1,2}:\d{2}$/.test(silencio.ate) ? { de: silencio.de, ate: silencio.ate } : null;
  if (Array.isArray(av)) c.avisar = av.filter(x => ['urgente', 'importante', 'suspeito'].includes(x));
  tools.saveConfig(); reiniciar(); return { ...c };
}
// apagar os dados guardados aqui (não mexe em nada no Gmail nem no WhatsApp)
async function comunicacoes_apagar_dados() { gravar(VAZIO()); return { apagado: true, aviso: 'Apaguei só os dados da Central (classificações, resumos e ações). Nada foi apagado no Gmail nem no WhatsApp.' }; }

function reiniciar() { clearInterval(timer); timer = null; start(); }
function start() {
  if (timer || !cfg().ligado) return;
  timer = setInterval(() => { if (cfg().ligado) comunicacoes_sincronizar().catch(() => {}); }, Math.max(5, +cfg().minutos || 10) * 60000);
  setTimeout(() => { if (cfg().ligado) comunicacoes_sincronizar().catch(() => {}); }, 45000);
}
function stop() { clearInterval(timer); timer = null; }

const TOOLS = { comunicacoes_sincronizar, comunicacoes_pendentes_ia, comunicacoes_salvar_analise, comunicacoes_listar, comunicacoes_ver, comunicacoes_corrigir, comunicacoes_acoes, comunicacoes_acao_decidir, comunicacoes_config, comunicacoes_apagar_dados };
const base = { ler, gravar, registrar, N, cfg, EXEC };   // para o mensagens.js (a fila de quem espera)
module.exports = { base, TOOLS, start, stop, setHooks: h => { hooks = { ...hooks, ...h }; }, _t: { filtrar, acharPrazo, emSilencio, setArquivo: f => { ARQ = f; }, ler } };

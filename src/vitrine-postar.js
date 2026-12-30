// NOVA — POSTAR NO SITE DA GSM. A NOVA prepara o anúncio e abre o painel no SEU Chrome, onde está a sua chave de acesso.
// O painel busca o anúncio aqui (/gsm-ponte), preenche os campos à vista e espera a sua decisão. Regras:
//  • a NOVA não vê nem digita a chave, o PIN ou a sessão: quem entra é você, no Chrome;
//  • o endereço privado do painel fica só no config deste PC, criptografado (o repositório é público);
//  • a ponte só responde ao próprio site, com um código aleatório que vale para um anúncio e vence sozinho;
//  • depois de publicado e conferido, a arte do Status vai para o SEU Telegram; quem posta no WhatsApp é você;
//  • nada é publicado sem você mandar, e depois a NOVA confere na vitrine pública se o anúncio entrou.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const tools = require('./tools');
const { cifra, decifra } = require('./cofre')._t;

const CAMPOS = ['Processador', 'Memória RAM', 'Armazenamento', 'Placa de vídeo', 'Tela', 'Sistema', 'Bateria', 'Conexões', 'Conservação', 'Acessórios', 'Garantia'];
const CONDICOES = ['Seminovo', 'Novo', 'Usado', 'Recondicionado'];
const VALIDADE = 20 * 60e3;
const FINAIS = ['publicado', 'rascunho', 'cancelado', 'erro'];
const DO_PAINEL = ['preenchendo', 'pausado', 'pronto', 'publicando', ...FINAIS];
const espera = ms => new Promise(r => setTimeout(r, ms));
const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);

let envio = null;
let hooks = { abrir: abrirNoChrome, hud: () => {}, telegram: (...a) => require('./telegram').sendDocument(...a), buscar: (u) => fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(8000) }) };
const setHooks = h => { hooks = { ...hooks, ...h }; };

/* ---------- endereço do painel ---------- */
const painel = () => { const u = decifra(tools.getConfig().gsmPainel); try { return u ? new URL(u) : null; } catch (_) { return null; } };
async function vitrine_site_config({ endereco } = {}) {
  if (endereco != null) {
    let u; try { u = new URL(String(endereco).trim()); } catch (_) { throw new Error('Cole o endereço completo, começando com https://'); }
    if (u.protocol !== 'https:' || !/^gsm-site\.[a-z0-9-]+\.workers\.dev$/i.test(u.host) || u.username) throw new Error('Esse não é o endereço do painel da GSM.');
    const p = u.pathname.replace(/\/+$/, '');
    if (!/^\/[a-z0-9-]{8,}$/i.test(p)) throw new Error('Cole o endereço da tela de entrada, a que tem o botão “Entrar com minha chave”.');
    tools.getConfig().gsmPainel = cifra(u.origin + p); tools.saveConfig();
  }
  const u = painel();
  return { configurado: !!u, site: u ? u.host : '' };   // o caminho privado nunca volta para a tela
}

/* ---------- abrir no Chrome do usuário ---------- */
function abrirNoChrome(url) {
  const e = process.env, raizes = [e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean);
  const exe = raizes.map(r => path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe')).find(p => { try { return fs.existsSync(p); } catch (_) { return false; } });
  if (exe) { const p = spawn(exe, [url], { detached: true, stdio: 'ignore' }); p.on('error', () => {}); p.unref(); return 'Chrome'; }
  const el = require('electron'); el.shell.openExternal(url); return 'navegador padrão';
}

/* ---------- o anúncio ---------- */
function validar(item = {}) {
  const nome = txt(item.nome, 90); if (!nome) throw new Error('Informe a marca e o modelo.');
  if (!['notebook', 'pc'].includes(item.tipo)) throw new Error('Escolha notebook ou PC.');
  if (!CONDICOES.includes(item.estado)) throw new Error('Escolha a condição do aparelho.');
  const preco = item.preco == null || item.preco === '' ? null : Math.round(Number(item.preco) * 100) / 100;
  if (preco !== null && !(preco > 0 && preco <= 999999.99)) throw new Error('Confira o preço.');
  return { nome, tipo: item.tipo, estado: item.estado, codigo: txt(item.codigo, 32), preco, pagamento: txt(item.pagamento, 150), descricao: txt(item.descricao, 1200), destaque: item.destaque === true,
    especificacoes: Object.fromEntries(CAMPOS.map(k => [k, txt(item.especificacoes && item.especificacoes[k], 140)])) };
}
function validarFotos(fotos) {
  if (!Array.isArray(fotos) || !fotos.length || fotos.length > 6) throw new Error('Use de 1 a 6 fotos.');
  return fotos.map(f => {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(typeof f === 'string' ? f : ''); const b = m && Buffer.from(m[1], 'base64');
    if (!b || b.length < 30 || b.length > 450000 || b[0] !== 255 || b[1] !== 216 || b.readUInt16BE(b.length - 2) !== 0xffd9) throw new Error('Foto inválida ou acima de 450 KB.');
    return m[1];
  });
}
// a aba pergunta a cada segundo; escondida, o Chrome deixa ela perguntar só uma vez por minuto
const mudo = e => e.estado !== 'abrindo' && Date.now() - e.visto > 75e3;
/* ---------- Status no celular (pelo Telegram do usuário) ---------- */
function validarStatus(s) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(typeof s === 'string' ? s : ''), b = m && Buffer.from(m[1], 'base64');
  if (!b || b.length < 30 || b.length > 10e6 || b[0] !== 255 || b[1] !== 216) throw new Error('A arte do Status não ficou pronta. Tente de novo.');
  return b;
}
async function mandarStatus(imagem, nome) {
  const u = painel(), arquivo = 'Status-' + (nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'GSM') + '.jpg';
  await hooks.telegram(imagem, arquivo, 'image/jpeg', `Status pronto: ${nome}\nAbra a imagem e toque em compartilhar → WhatsApp → Meu status.` + (u ? `\n\nLink para a legenda: ${u.origin}/#vitrine` : ''));
}
async function vitrine_status_celular({ imagem, nome } = {}) {
  const n = txt(nome, 90); if (!n) throw new Error('Informe a marca e o modelo.');
  await mandarStatus(validarStatus(imagem), n);
  return { enviado: true, nome: n };
}
// Só depois de o anúncio estar conferido na vitrine: se o preço mudou no painel, a arte ficou com o valor antigo.
async function statusAutomatico(e) {
  const imagem = e.status; e.status = null; if (!imagem) return;
  if (!e.conferido) { e.celular = 'nao_enviado'; e.celularMsg = 'Não mandei o Status para o celular, porque ele pode estar diferente do anúncio. Confira a arte e use “Status no celular”.'; return; }
  e.celular = 'enviando';
  try { await mandarStatus(imagem, e.item.nome); e.celular = 'enviado'; }
  catch (err) {
    e.celular = 'falhou'; e.celularMsg = 'O Status não chegou no Telegram: ' + txt(err.message, 120) + ' Use “Status no celular” para tentar de novo.';
    try { hooks.hud({ id: 'vitrine-status-' + e.id, tipo: 'lembrete', quando: 'VITRINE GSM', texto: e.celularMsg, semAdiar: true }); } catch (_) {}
  }
}
const vencido = () => envio && !envio.fim && Date.now() - envio.visto > VALIDADE;
function encerrar(estado, mensagem = '') {
  if (!envio || envio.fim) return;
  Object.assign(envio, { estado, mensagem, fim: Date.now(), fotos: null, codigo: null, comando: null });
  if (estado !== 'publicado') { envio.status = null; envio.celular = ''; }
}
function atual() { if (vencido()) encerrar('erro', 'O pedido venceu sem resposta do painel. Nada foi enviado.'); return envio; }

async function vitrine_site_postar({ item, fotos, status } = {}) {
  const u = painel(); if (!u) throw new Error('Informe primeiro o endereço do painel.');
  const e = atual();
  if (e && e.estado === 'publicando') throw new Error('O anúncio anterior está sendo enviado. Aguarde um instante.');
  const dados = validar(item), imagens = validarFotos(fotos), arte = status ? validarStatus(status) : null;
  if (e && !e.fim) encerrar('cancelado');   // o painel antigo perde o código e para
  const codigo = crypto.randomBytes(24).toString('hex');
  envio = { id: crypto.randomUUID(), codigo, item: dados, fotos: imagens, status: arte, celular: arte ? 'esperando' : '', celularMsg: '', criado: Date.now(), visto: Date.now(), estado: 'abrindo', etapa: '', feito: 0, total: 0, aviso: '', mensagem: '', comando: null, fim: null };
  try { envio.navegador = await hooks.abrir(u.origin + u.pathname + '#nova=' + codigo); }
  catch (_) { encerrar('erro', 'Não consegui abrir o Chrome.'); throw new Error('Não consegui abrir o Chrome.'); }
  return vitrine_site_estado();
}
async function vitrine_site_estado() {
  const e = atual(); if (!e) return { estado: 'nenhum' };
  const { id, estado, etapa, feito, total, aviso, mensagem, conferido, celular, celularMsg } = e;
  return { id, estado, etapa, feito, total, aviso, mensagem, conferido, celular, celularMsg, sem_resposta: !e.fim && mudo(e), nome: e.item.nome, preco: e.item.preco, ha: Math.round((Date.now() - e.criado) / 1000) };
}
async function vitrine_site_decidir({ acao } = {}) {
  const e = atual(); if (!e || e.fim) throw new Error('Não há anúncio esperando.');
  if (acao === 'cancelar') { if (e.estado === 'publicando') throw new Error('O anúncio já está sendo enviado.'); if (e.estado === 'abrindo') encerrar('cancelado', 'Cancelado. Nada foi enviado.'); else e.comando = 'cancelar'; }
  else if (acao === 'publicar' || acao === 'rascunho') { if (e.estado !== 'pronto') throw new Error('Espere o preenchimento terminar.'); e.comando = acao; }
  else if (acao === 'continuar') { if (e.estado === 'pausado') e.comando = acao; }
  else throw new Error('Use publicar, rascunho, continuar ou cancelar.');
  return vitrine_site_estado();
}
// Frase dita ou escrita para a NOVA ou para o robô. Só vale quando existe um anúncio esperando a decisão.
function falar(frase) {
  const e = atual(); if (!e || e.fim) return null;
  const n = String(frase || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.,!?]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^nova /, '');
  const fim = '(?: (?:o |esse |este )?anuncio)?(?: (?:no|do) (?:meu )?site| na vitrine)?(?: agora)?(?: por favor)?$';
  const casa = re => new RegExp('^(?:' + re + ')' + fim).test(n);
  let acao = null;
  if (casa('(?:pode |sim )?(?:publicar?|postar?|publique|poste)')) acao = 'publicar';
  else if (casa('(?:pode )?(?:salvar?|salve|guardar?|deixar?)(?: como| em)? rascunho')) acao = 'rascunho';
  else if (casa('cancelar?|cancele') || /^(?:parar?|pare) (?:o |esse |este )?(?:anuncio|preenchimento)$/.test(n)) acao = 'cancelar';
  if (!acao) return null;
  if (acao !== 'cancelar' && e.estado !== 'pronto') return e.estado === 'publicando' ? 'Já estou enviando o anúncio.' : 'Ainda estou preenchendo. Assim que terminar, você confere e me diz.';
  if (mudo(e)) return 'O painel no Chrome não está respondendo. Veja se a aba do site continua aberta.';
  vitrine_site_decidir({ acao }).catch(() => {});
  return { publicar: `Publicando ${e.item.nome} na vitrine.`, rascunho: 'Salvando como rascunho.', cancelar: 'Parei. Nada foi enviado.' }[acao];
}
// A vitrine pública é a prova: procura o anúncio lá, com o mesmo nome e preço.
async function conferir(e, origem) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await hooks.buscar(origem + '/catalogo'); const l = await r.json();
      const a = Array.isArray(l) && l.find(x => x.nome === e.item.nome && (x.preco ?? null) === e.item.preco);
      if (a) { e.conferido = true; return; }
      if (Array.isArray(l) && l.some(x => x.nome === e.item.nome)) { e.conferido = false; e.mensagem = 'O anúncio está na vitrine com um preço diferente do que eu preparei. Confira se foi você que mudou.'; return; }
    } catch (_) {}
    await espera(hooks.intervalo ?? 1200);
  }
  e.conferido = false; e.mensagem = 'O painel confirmou, mas não encontrei o anúncio na vitrine pública. Confira no site.';
}
function avisar(e) {
  const t = { pronto: ['VITRINE GSM', `Preenchi o anúncio “${e.item.nome}”. Confira no Chrome e diga “publica” ou “salva rascunho”.`], publicado: ['VITRINE GSM', `“${e.item.nome}” está no seu site.`], erro: ['VITRINE GSM', e.mensagem || 'Não consegui preencher o anúncio.'] }[e.estado];
  if (t) try { hooks.hud({ id: 'vitrine-' + e.id, tipo: 'lembrete', quando: t[0], texto: t[1], semAdiar: true }); } catch (_) {}
}

/* ---------- a ponte com o painel ---------- */
const igual = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };
function ponte(req, res) {
  const u = painel();
  if (!u || req.headers.origin !== u.origin) { res.writeHead(403); return res.end(); }
  const cab = { 'Access-Control-Allow-Origin': u.origin, Vary: 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' };
  const responde = (s, o) => { if (!res.writableEnded) { res.writeHead(s, cab); res.end(JSON.stringify(o)); } };
  if (req.method === 'OPTIONS') { res.writeHead(204, { ...cab, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Private-Network': 'true' }); return res.end(); }
  if (req.method !== 'POST') return responde(405, { error: 'Pedido inválido.' });
  let corpo = '', grande = false;
  req.on('data', c => { corpo += c; if (corpo.length > 8000) { grande = true; corpo = ''; req.destroy(); } });
  req.on('end', () => {
    if (grande) return;
    let j; try { j = JSON.parse(corpo); } catch (_) { return responde(400, { error: 'Pedido inválido.' }); }
    const e = atual();
    if (!e || e.fim || !igual(j && j.codigo, e.codigo)) return responde(410, { error: 'Este anúncio não está mais esperando. Envie de novo pela Vitrine da NOVA.' });
    e.visto = Date.now();
    if (j.acao === 'pegar') {
      if (e.estado === 'publicando') return responde(409, { error: 'O anúncio estava sendo enviado quando a página recarregou. Confira a lista antes de tentar de novo.' });
      Object.assign(e, { estado: 'preenchendo', etapa: '', feito: 0, comando: null });
      return responde(200, { item: e.item, fotos: e.fotos });
    }
    if (j.acao !== 'estado' || !DO_PAINEL.includes(j.estado)) return responde(400, { error: 'Pedido inválido.' });
    const antes = e.estado, comando = e.comando;
    Object.assign(e, { estado: j.estado, etapa: txt(j.etapa, 60), aviso: txt(j.aviso, 200), feito: Math.max(0, Math.min(40, j.feito | 0)), total: Math.max(0, Math.min(40, j.total | 0)) });
    if (comando) e.comando = null;
    if (FINAIS.includes(j.estado)) {
      encerrar(j.estado, txt(j.aviso, 200));
      if (j.estado === 'publicado') conferir(e, u.origin).then(() => { avisar(e); return statusAutomatico(e); }); else avisar(e);
    } else if (j.estado === 'pronto' && antes !== 'pronto' && antes !== 'publicando') avisar(e);
    responde(200, { comando: comando || null });
  });
}

async function vitrine_site_falar({ texto } = {}) { return { resposta: falar(texto) }; }

module.exports = { abrirNoChrome, ponte, falar, setHooks, CAMPOS, CONDICOES, TOOLS: { vitrine_site_config, vitrine_site_postar, vitrine_site_estado, vitrine_site_decidir, vitrine_site_falar, vitrine_status_celular }, _t: { envio: () => envio, zerar: () => { envio = null; }, abrirNoChrome } };

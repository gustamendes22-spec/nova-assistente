// NOVA — histórico inteligente da área de transferência. DESLIGADO por padrão. Tudo local; nada vai para IA nem para a nuvem.
// Só texto. Nunca guarda: senhas, chaves/tokens de API, JWT, chaves privadas, códigos de verificação (OTP), cartões (Luhn)
// e, por padrão, CPF/CNPJ. O que parece segredo é descartado ANTES de ir para o disco (só um contador de motivos é mantido).
// A leitura da área de transferência é a que o robô já faz (robo-extras.lerClip → observar); este módulo não cria outro relógio.
// Dados: <userData>/pessoal/clipboard.json (fora do backup). Classificação por regras locais (sem IA).
const tools = require('./tools');
const B = require('./pessoal-base');
const crypto = require('crypto');

const ARQ = 'clipboard';
const MAX_TEXTO = 5000, MAX_ITENS_LIMITE = 500;
const PADRAO = () => ({ config: { ativo: false, pausado_ate: 0, pausado: false, retencao_dias: 7, max_itens: 100, bloquear_documentos: true, ligado_em: null }, itens: [], bloqueados: {} });
const dados = () => { const d = B.ler(ARQ, PADRAO()); d.config = { ...PADRAO().config, ...(d.config || {}) }; d.itens ||= []; d.bloqueados ||= {}; return d; };
const salvar = d => B.gravar(ARQ, d);
let hooks = { agora: () => Date.now(), lerClipboard: null, escrever: null, marcarCopia: null, hud: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }

/* ---------- filtro de dados sensíveis (devolve o MOTIVO, nunca o conteúdo) ---------- */
const luhn = s => { let soma = 0, alt = false; for (let i = s.length - 1; i >= 0; i--) { let n = +s[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } soma += n; alt = !alt; } return soma % 10 === 0; };
const cpfValido = s => { if (!/^\d{11}$/.test(s) || /^(\d)\1+$/.test(s)) return false; const d = (n) => { let t = 0; for (let i = 0; i < n; i++) t += +s[i] * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; }; return d(9) === +s[9] && d(10) === +s[10]; };
const cnpjValido = s => { if (!/^\d{14}$/.test(s) || /^(\d)\1+$/.test(s)) return false; const d = n => { const p = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let t = 0; for (let i = 0; i < n; i++) t += +s[i] * p[i]; const r = t % 11; return r < 2 ? 0 : 11 - r; }; return d(12) === +s[12] && d(13) === +s[13]; };
const entropia = s => { const f = {}; for (const c of s) f[c] = (f[c] || 0) + 1; return -Object.values(f).reduce((t, n) => t + n / s.length * Math.log2(n / s.length), 0); };
function motivoSensivel(t, cfg = {}) {
  const x = String(t);
  if (/-----BEGIN [A-Z ]*PRIVATE KEY/.test(x) || /-----BEGIN (OPENSSH|PGP) /.test(x)) return 'chave_privada';
  if (/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{5,}/.test(x)) return 'token_jwt';
  if (/\b(sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_-][0-9A-Za-z_.-]{19,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|gho_[A-Za-z0-9]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|glpat-[A-Za-z0-9_-]{16,}|ya29\.[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{16,}|rk_live_[A-Za-z0-9]{16,})/.test(x)) return 'chave_de_api';
  if (/\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i.test(x) || /\b(authorization)\s*[:=]\s*\S{12,}/i.test(x)) return 'token_de_acesso';
  if (/\b(senha|password|passwd|pwd|pass|secret|segredo|api[_ -]?key|apikey|access[_ -]?token|token|client[_ -]?secret|chave)\b\s*(?:é|e|is)?\s*[:=]\s*\S{3,}/i.test(x)) return 'senha_ou_segredo';
  if (/[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i.test(x)) return 'url_com_senha';
  const solto = x.trim();
  if (/^\d{4,8}$/.test(solto) || /\b(c[oó]digo|code|otp|token)\b[^\d]{0,30}\b\d{4,8}\b/i.test(x) && x.length < 120) return 'codigo_de_verificacao';
  for (const m of x.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) { const d = m[0].replace(/\D/g, ''); if (d.length >= 13 && d.length <= 19 && luhn(d)) return 'cartao';
  }
  if (cfg.bloquear_documentos !== false) {
    for (const m of x.matchAll(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g)) if (cpfValido(m[0].replace(/\D/g, ''))) return 'documento_cpf';
    for (const m of x.matchAll(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g)) if (cnpjValido(m[0].replace(/\D/g, ''))) return 'documento_cnpj';
  }
  if (!/\s/.test(solto) && solto.length >= 8 && solto.length <= 128 && !/^[a-z][a-z0-9+.-]*:\/\//i.test(solto) && !/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(solto) && !/^([a-z]:)?[\\/]/i.test(solto)) {
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(solto)).length;
    if (classes >= 3 && solto.length <= 40) return 'possivel_senha';
    if (solto.length >= 24 && classes >= 2 && entropia(solto) >= 3.6) return 'possivel_chave';
  }
  return null;
}
// formatos que gerenciadores de senha e o Windows usam para dizer "não registre isto" (só dá para confirmar no Windows real)
const FORMATO_EXCLUIR = /ExcludeClipboardContentFromMonitorProcessing|Clipboard Viewer Ignore|x-kde-passwordManagerHint/i;
const formatoExcluido = fm => Array.isArray(fm) && fm.some(f => FORMATO_EXCLUIR.test(String(f)));

/* ---------- classificação local (regras) ---------- */
function classificar(t) {
  const x = String(t).trim(), um = x.replace(/\s+/g, ' ');
  if (/^https?:\/\/\S+$/i.test(x)) return 'links';
  if (/https?:\/\/\S+/i.test(x) && um.length < 400) return 'links';
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(x)) return 'emails';
  if (/\b([A-Z]{2}\d{9}[A-Z]{2})\b/.test(um) && um.length < 200) return 'códigos';
  if (/^[A-Z0-9][A-Z0-9-]{5,24}$/.test(x) && /\d/.test(x) && /[A-Z]/.test(x)) return 'códigos';
  if (um.length < 220 && (/^\d{5}-?\d{3}$/.test(um) || (/\b(rua|r\.|avenida|av\.?|alameda|travessa|rodovia|estrada|pra[cç]a|largo)\s+\S+/i.test(um) && /\d/.test(um)))) return 'endereços';
  if (/^\s*(\$ |PS [A-Z]:|>\s)?(git|npm|npx|node|pip|python3?|cd|ls|dir|curl|wget|docker|kubectl|ssh|scp|sudo|apt|winget|choco|powershell|cmd|gh|yarn|pnpm|cargo|go|dotnet)\s+\S/i.test(x) && x.split('\n').length <= 6) return 'comandos';
  if (/(=>|function\s*\(|\bconst\s+\w+\s*=|\bdef\s+\w+\(|\bclass\s+\w+|#include|<\/?[a-z][\w-]*[^>]*>|^\s*[{[][\s\S]*[}\]]\s*$|;\s*$|\bimport\s+[\w{}*, ]+\s+from\b|SELECT\s.+\sFROM\s)/im.test(x) && /[{}();=<>]/.test(x)) return 'código';
  if (/^\+?\(?\d{2}\)?[\s-]?9?\d{4}[\s-]?\d{4}$/.test(um)) return 'códigos';
  return 'texto';
}
const CATEGORIAS = ['links', 'emails', 'endereços', 'códigos', 'comandos', 'código', 'texto'];
const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 24);

/* ---------- estado ---------- */
function estaPausado(d) { if (d.config.pausado_ate && hooks.agora() >= d.config.pausado_ate) { d.config.pausado_ate = 0; d.config.pausado = false; } return !!(d.config.pausado || d.config.pausado_ate); }
const monitorando = () => { const d = dados(); return d.config.ativo && !estaPausado(d); };
function limpar(d) {   // aplica retenção e limite (favoritos e fixados ficam)
  const lim = hooks.agora() - d.config.retencao_dias * 864e5;
  d.itens = d.itens.filter(i => i.fixo || i.favorito || Date.parse(i.quando) >= lim);
  const sobra = d.itens.length - d.config.max_itens;
  if (sobra > 0) { const livres = d.itens.filter(i => !i.fixo && !i.favorito).sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando)).slice(0, sobra); d.itens = d.itens.filter(i => !livres.includes(i)); }
}
const conta = (d, m) => { d.bloqueados[m] = (d.bloqueados[m] || 0) + 1; };

// chamado pelo robô a cada texto novo copiado por VOCÊ (não pelas cópias da própria NOVA)
function observar(texto, meta = {}) {
  const d = dados(); if (!d.config.ativo || estaPausado(d)) return { guardado: false, motivo: 'desligado' };
  return guardar(d, texto, meta);
}
function guardar(d, texto, meta = {}) {
  const t = String(texto == null ? '' : texto).replace(/\r\n/g, '\n');
  if (!t.trim()) return { guardado: false, motivo: 'vazio' };
  if (formatoExcluido(meta.formatos)) { conta(d, 'marcado_como_privado_pelo_programa'); salvar(d); return { guardado: false, motivo: 'marcado_como_privado_pelo_programa' }; }
  if (t.length > MAX_TEXTO) { conta(d, 'texto_muito_grande'); salvar(d); return { guardado: false, motivo: 'texto_muito_grande' }; }
  const m = motivoSensivel(t, d.config); if (m) { conta(d, m); salvar(d); return { guardado: false, motivo: m }; }
  const h = hash(t), ja = d.itens.find(i => i.hash === h);
  if (ja) { ja.quando = new Date(hooks.agora()).toISOString(); ja.vezes = (ja.vezes || 1) + 1; salvar(d); return { guardado: true, repetido: true, id: ja.id }; }
  const it = { id: B.novoId(), hash: h, texto: t, categoria: classificar(t), quando: new Date(hooks.agora()).toISOString(), vezes: 1, favorito: false, fixo: false, rotulo: '' };
  d.itens.push(it); limpar(d); salvar(d); return { guardado: true, id: it.id, categoria: it.categoria };
}

/* ---------- ferramentas ---------- */
const prev = (t, n = 70) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n) + '…' : x; };
const aviso = 'Texto copiado fica só neste PC. Senhas, chaves, códigos de verificação e cartões não são guardados.';
const vis = (i, completo) => ({ id: i.id, categoria: i.categoria, quando: i.quando, vezes: i.vezes, favorito: i.favorito, fixo: i.fixo, rotulo: i.rotulo || undefined, tamanho: i.texto.length, previa: completo ? i.texto : prev(i.texto) });
const achar = (d, a) => { const r = String((a && (a.id || a.item)) || ''); return d.itens.find(i => i.id === r) || (a && a.n ? [...d.itens].sort((x, y) => Date.parse(y.quando) - Date.parse(x.quando))[+a.n - 1] : null); };

async function clip_status() {
  const d = dados(); const p = estaPausado(d);
  return { ativo: d.config.ativo, pausado: p, monitorando: d.config.ativo && !p, itens: d.itens.length, retencao_dias: d.config.retencao_dias, max_itens: d.config.max_itens, bloquear_documentos: d.config.bloquear_documentos, descartados_por_motivo: d.bloqueados, pausado_ate: d.config.pausado_ate ? new Date(d.config.pausado_ate).toISOString() : null, aviso };
}
async function clip_ativar(a = {}) {
  const d = dados(); const antes = d.config.ativo;
  if (typeof a.ligado === 'boolean') { d.config.ativo = a.ligado; d.config.ligado_em = a.ligado ? new Date(hooks.agora()).toISOString() : null; if (a.ligado) { d.config.pausado = false; d.config.pausado_ate = 0; } }
  if (a.retencao_dias != null) d.config.retencao_dias = Math.min(365, Math.max(1, Math.round(+a.retencao_dias) || 7));
  if (a.max_itens != null) d.config.max_itens = Math.min(MAX_ITENS_LIMITE, Math.max(10, Math.round(+a.max_itens) || 100));
  if (typeof a.bloquear_documentos === 'boolean') d.config.bloquear_documentos = a.bloquear_documentos;
  limpar(d); salvar(d);
  if (!antes && d.config.ativo) { try { hooks.hud && hooks.hud({ tipo: 'relatorio', id: 'clip-on', icone: '◈', rotulo: '◈ ÁREA DE TRANSFERÊNCIA', titulo: 'Histórico ligado — só texto, só neste PC' }); } catch (_) {} }
  return { ativo: d.config.ativo, retencao_dias: d.config.retencao_dias, max_itens: d.config.max_itens, bloquear_documentos: d.config.bloquear_documentos, aviso };
}
async function clip_pausar(a = {}) {
  const d = dados(); if (a.retomar === true) { d.config.pausado = false; d.config.pausado_ate = 0; } else if (a.minutos) d.config.pausado_ate = hooks.agora() + Math.min(1440, Math.max(1, +a.minutos)) * 60000; else d.config.pausado = true;
  salvar(d); return { pausado: estaPausado(d), monitorando: d.config.ativo && !estaPausado(d) };
}
async function clip_capturar_agora() {   // captura manual de UMA vez, mesmo com o histórico desligado, só quando você pede
  if (!hooks.lerClipboard) throw new Error('Área de transferência indisponível.');
  const l = hooks.lerClipboard(); const d = dados(); const r = guardar(d, l.texto, { formatos: l.formatos });
  return r.guardado ? { guardado: true, id: r.id, categoria: r.categoria, repetido: r.repetido } : { guardado: false, motivo: r.motivo, explicacao: r.motivo === 'vazio' ? 'Não há texto copiado agora.' : 'Não guardei: parece conter dado sensível ou não é elegível (' + r.motivo + ').' };
}
async function clip_historico(a = {}) {
  const d = dados(); limpar(d);
  let l = [...d.itens].sort((x, y) => (y.fixo - x.fixo) || Date.parse(y.quando) - Date.parse(x.quando));
  if (a.categoria) l = l.filter(i => B.norm(i.categoria) === B.norm(a.categoria)); if (a.favoritos) l = l.filter(i => i.favorito || i.fixo); if (a.texto) l = l.filter(i => B.casa(i.texto + ' ' + (i.rotulo || ''), a.texto));
  const lim = Math.min(+a.limite || 15, 50);
  return { total: l.length, monitorando: monitorando(), itens: l.slice(0, lim).map((i, n) => ({ n: n + 1, ...vis(i, a.completo === true && l.length <= 5) })), categorias: CATEGORIAS.map(c => ({ categoria: c, itens: d.itens.filter(i => i.categoria === c).length })).filter(x => x.itens), aviso: 'Mostrando só prévias. O conteúdo completo só sai se o usuário pedir um item específico.' };
}
async function clip_copiar(a = {}) {
  const d = dados(); const i = achar(d, a); if (!i) throw new Error('Não achei esse item.');
  if (!hooks.escrever) throw new Error('Área de transferência indisponível.');
  hooks.escrever(i.texto); try { hooks.marcarCopia && hooks.marcarCopia(i.texto); } catch (_) {}
  i.vezes = (i.vezes || 1) + 1; salvar(d); return { copiado: true, id: i.id, categoria: i.categoria, tamanho: i.texto.length, aviso: 'Está na área de transferência; é só colar com Ctrl+V.' };
}
async function clip_favoritar(a = {}) {
  const d = dados(); const i = achar(d, a); if (!i) throw new Error('Não achei esse item.');
  if (typeof a.favorito === 'boolean') i.favorito = a.favorito; if (typeof a.fixo === 'boolean') i.fixo = a.fixo; if (a.rotulo !== undefined) i.rotulo = B.txt(a.rotulo, 60);
  if (a.categoria) { const c = B.txt(a.categoria, 30); i.categoria = c; }
  salvar(d); return { item: vis(i) };
}
async function clip_excluir(a = {}) {
  const d = dados();
  if (a.todos === true || a.categoria) {
    const alvo = a.categoria ? d.itens.filter(i => B.norm(i.categoria) === B.norm(a.categoria) && !(a.manter_favoritos !== false && (i.favorito || i.fixo))) : d.itens.filter(i => !(a.manter_favoritos === true && (i.favorito || i.fixo)));
    if (a.confirmado !== true) return { excluido: false, precisa_confirmar: true, aviso: `Vou apagar ${alvo.length} item(ns) do histórico. Isso não pode ser desfeito. Confirma?` };
    d.itens = d.itens.filter(i => !alvo.includes(i)); salvar(d); return { excluido: true, apagados: alvo.length };
  }
  const i = achar(d, a); if (!i) throw new Error('Não achei esse item.');
  if (a.confirmado !== true) return { excluido: false, precisa_confirmar: true, aviso: `Vou apagar este item do histórico (${i.categoria}, ${i.texto.length} caracteres). Confirma?` };
  d.itens = d.itens.filter(x => x !== i); salvar(d); return { excluido: true, apagados: 1 };
}
async function clip_para_diario(a = {}) {   // só a pedido; o texto vai direto do disco para o diário, sem passar pela IA
  const d = dados(); const i = achar(d, a); if (!i) throw new Error('Não achei esse item.');
  if (!tools.TOOLS.diario_anotar) throw new Error('Diário indisponível.');
  const r = await tools.TOOLS.diario_anotar({ texto: i.texto, categoria: B.txt(a.categoria_diario, 40) || 'Observações' }); return { enviado_para_diario: true, nota: r && (r.id || (r.anotacao && r.anotacao.id)) };
}
async function clip_modelo_salvar(a = {}) {   // vira "texto rápido" (já existe: salvar_texto_rapido / copiar_texto_rapido)
  const d = dados(); const i = achar(d, a); if (!i) throw new Error('Não achei esse item.'); const nome = B.txt(a.nome, 60); if (!nome) throw new Error('Qual nome para o modelo?');
  if (!tools.TOOLS.salvar_texto_rapido) throw new Error('Textos rápidos indisponíveis.'); return tools.TOOLS.salvar_texto_rapido({ nome, texto: i.texto });
}

const TOOLS = { clip_status, clip_ativar, clip_pausar, clip_capturar_agora, clip_historico, clip_copiar, clip_favoritar, clip_excluir, clip_para_diario, clip_modelo_salvar };
module.exports = { TOOLS, setHooks, observar, monitorando, _t: { motivoSensivel, classificar, luhn, cpfValido, cnpjValido, formatoExcluido, dados, guardar, limpar } };

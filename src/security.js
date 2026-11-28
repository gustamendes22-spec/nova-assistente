// Bloqueio da NOVA: senha mestre + reconhecimento facial com perfis.
// A comparação do rosto é feita aqui (no app), não na janela, e enquanto estiver
// bloqueada a NOVA não executa nenhuma ferramenta no computador.
const crypto = require('crypto');
const tools = require('./tools');

const FACE_THRESHOLD = 0.52;     // distância máxima entre descritores (menor = mais rígido); o padrão do face-api é 0.6
const LEARN_MAX = 0.46;          // só aprende leituras com boa certeza
let locked = false;
let currentProfileId = null;
let fails = 0, blockedUntil = 0;

function sec() { const c = tools.getConfig(); return (c.security ||= { profiles: [] }); }
function isConfigured() { return !!sec().passwordHash; }
function init() { locked = isConfigured(); }
function isLocked() { return locked; }

function hash(pw, salt) { return crypto.scryptSync(String(pw), salt, 64).toString('hex'); }
function checkPw(pw) {
  const s = sec();
  if (!s.passwordHash) return false;
  const a = Buffer.from(hash(pw, s.salt), 'hex'), b = Buffer.from(s.passwordHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function throttle() {
  if (Date.now() < blockedUntil) throw new Error(`Muitas tentativas. Aguarde ${Math.ceil((blockedUntil - Date.now()) / 1000)} segundos.`);
}
function failed() { fails++; if (fails >= 5) { blockedUntil = Date.now() + 30000 * Math.min(10, fails - 4); } }

function publicProfile(p) {
  if (!p) return null;
  return { id: p.id, nome: p.nome, apelido: p.apelido || '', cidade: p.cidade || '', notas: p.notas || '', rostos: (p.descriptors || []).length };
}
function profileById(id) { return sec().profiles.find(p => p.id === id); }
function requireUnlocked() { if (locked) throw new Error('A NOVA está bloqueada.'); }

function dist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); }
function validDescriptor(d) { return Array.isArray(d) && d.length === 128 && d.every(x => typeof x === 'number' && isFinite(x)); }

const actions = {
  seg_status() {
    return { configurado: isConfigured(), bloqueado: locked, perfil: publicProfile(profileById(currentProfileId)),
      perfis: sec().profiles.map(p => ({ id: p.id, nome: p.nome, rostos: (p.descriptors || []).length })) };
  },
  // primeira configuração (ou troca de senha, se desbloqueada)
  seg_definir_senha({ senha, senha_atual, nome }) {
    if (isConfigured()) { requireUnlocked(); if (!checkPw(senha_atual || '')) throw new Error('Senha atual incorreta.'); }
    if (!senha || String(senha).length < 4) throw new Error('A senha mestre precisa ter pelo menos 4 caracteres.');
    const s = sec();
    s.salt = crypto.randomBytes(16).toString('hex');
    s.passwordHash = hash(senha, s.salt);
    if (!s.profiles.length) {
      s.profiles.push({ id: 'P' + Date.now().toString(36), nome: String(nome || 'Usuário'), apelido: '', cidade: '', notas: '', descriptors: [] });
    }
    currentProfileId = currentProfileId || s.profiles[0].id;
    locked = false; tools.saveConfig();
    return { ok: true, perfil: publicProfile(profileById(currentProfileId)) };
  },
  seg_desbloquear_senha({ senha }) {
    throttle();
    if (!isConfigured()) return { ok: true };
    if (!checkPw(senha || '')) { failed(); throw new Error('Senha incorreta.'); }
    fails = 0; locked = false;
    currentProfileId = currentProfileId || (sec().profiles[0] || {}).id;
    return { ok: true, perfil: publicProfile(profileById(currentProfileId)) };
  },
  seg_desbloquear_rosto({ descritor, descritores }) {
    throttle();
    // várias leituras do mesmo momento (mais estável que uma só) + a média delas
    const lista = (Array.isArray(descritores) ? descritores : []).filter(validDescriptor).slice(0, 8);
    if (validDescriptor(descritor)) lista.unshift(descritor);
    if (!lista.length) throw new Error('Rosto inválido.');
    // compara com o cadastro (fixo) + o que aprendeu nos últimos acessos
    const bestFor = q => { let best = null, bestD = 9; for (const p of sec().profiles) for (const d of [...(p.descriptors || []), ...(p.aprendidos || [])]) { const x = dist(q, d); if (x < bestD) { bestD = x; best = p; } } return { best, bestD }; };
    const res = lista.map(bestFor).sort((a, b) => a.bestD - b.bestD);
    // aceita se a média passar, ou se a maioria das leituras passar para a mesma pessoa
    const mean = res[0];
    const okVotes = res.filter(r => r.best && r.bestD <= FACE_THRESHOLD && r.best === mean.best).length;
    const pass = mean.best && (bestFor(lista[0]).bestD <= FACE_THRESHOLD || okVotes >= Math.ceil(lista.length / 2));
    const d0 = +bestFor(lista[0]).bestD.toFixed(3);
    if (!pass) { failed(); return { ok: false, distancia: d0, limite: FACE_THRESHOLD }; }
    const best = mean.best;
    fails = 0; locked = false; currentProfileId = best.id;
    // aprende com o acesso (luz/óculos/ângulo de hoje), mas SEPARADO do cadastro: o cadastro nunca é apagado,
    // e só aprende leituras que também ficam perto do cadastro original (evita "deriva" para outro rosto)
    const dCad = Math.min(9, ...(best.descriptors || []).map(d => dist(lista[0], d)));
    if (d0 > 0.25 && d0 <= LEARN_MAX && dCad <= FACE_THRESHOLD) { best.aprendidos = [...(best.aprendidos || []), lista[0]].slice(-12); try { tools.saveConfig(); } catch (_) {} }
    return { ok: true, perfil: publicProfile(best), distancia: d0 };
  },
  seg_cadastrar_rosto({ perfil_id, nome, descritores, substituir }) {
    requireUnlocked();
    if (!Array.isArray(descritores) || descritores.length < 3 || !descritores.every(validDescriptor)) throw new Error('Preciso de pelo menos 3 capturas do rosto.');
    const s = sec();
    let p = perfil_id ? profileById(perfil_id) : null;
    if (!p) { p = { id: 'P' + Date.now().toString(36), nome: String(nome || 'Pessoa'), apelido: '', cidade: '', notas: '', descriptors: [] }; s.profiles.push(p); }
    // recadastro substitui tudo (inclusive o que foi aprendido); senão soma ao cadastro (mais ângulos e luzes)
    if (substituir) { p.descriptors = descritores.slice(0, 15); p.aprendidos = []; }
    else p.descriptors = [...(p.descriptors || []), ...descritores.slice(0, 15)].slice(-30);
    tools.saveConfig();
    return { ok: true, perfil: publicProfile(p) };
  },
  seg_salvar_perfil({ id, nome, apelido, cidade, notas }) {
    requireUnlocked();
    const p = profileById(id || currentProfileId);
    if (!p) throw new Error('Perfil não encontrado.');
    if (nome != null) p.nome = String(nome).slice(0, 60);
    if (apelido != null) p.apelido = String(apelido).slice(0, 60);
    if (cidade != null) p.cidade = String(cidade).slice(0, 80);
    if (notas != null) p.notas = String(notas).slice(0, 2000);
    tools.saveConfig();
    return { ok: true, perfil: publicProfile(p) };
  },
  seg_remover_perfil({ id }) {
    requireUnlocked();
    const s = sec();
    if (s.profiles.length <= 1) throw new Error('Não dá para remover o único perfil.');
    s.profiles = s.profiles.filter(p => p.id !== id);
    if (currentProfileId === id) currentProfileId = s.profiles[0].id;
    tools.saveConfig();
    return { ok: true };
  },
  seg_bloquear() { if (isConfigured()) locked = true; return { bloqueado: locked }; },
  seg_desativar({ senha }) {
    requireUnlocked();
    if (!checkPw(senha || '')) throw new Error('Senha incorreta.');
    const s = sec(); delete s.passwordHash; delete s.salt; locked = false; tools.saveConfig();
    return { ok: true };
  },
};

module.exports = { init, isLocked, actions, isSecurityAction: n => Object.prototype.hasOwnProperty.call(actions, n) };

// NOVA — base comum dos módulos pessoais (garantias, diário, preços, compras, área de transferência, viagens).
// Só o que é igual para todos: arquivo JSON por módulo com gravação segura, datas locais, busca sem acento e lembretes.
// Nada de regra de negócio aqui; cada módulo tem a sua. Os dados ficam só no PC (pasta de dados da NOVA).
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

let BASE = null;
function base() {
  if (BASE) return BASE;
  let b; try { const e = require('electron'); b = e && e.app ? e.app.getPath('userData') : null; } catch (_) {}
  return (BASE = path.join(b || path.join(os.tmpdir(), 'nova-test'), 'pessoal'));
}
function setBase(d) { BASE = d; }
const copia = o => JSON.parse(JSON.stringify(o));

// lê o arquivo; se estiver corrompido, tenta a cópia anterior (.bak); se também falhar, devolve o padrão (e guarda o arquivo ruim ao lado)
function ler(nome, padrao) {
  const f = path.join(base(), nome + '.json');
  const tentar = x => { try { const j = JSON.parse(fs.readFileSync(x, 'utf8')); return j && typeof j === 'object' ? j : null; } catch (_) { return null; } };
  const j = tentar(f); if (j) return j;
  try { if (fs.existsSync(f)) fs.renameSync(f, f + '.corrompido-' + Date.now()); } catch (_) {}   // guarda o arquivo ruim ao lado
  return tentar(f + '.bak') || copia(padrao);
}
// grava num arquivo temporário e só então troca (queda de luz no meio não estraga o arquivo); mantém a versão anterior em .bak
function gravar(nome, dados) {
  fs.mkdirSync(base(), { recursive: true });
  const f = path.join(base(), nome + '.json'), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 1));
  try { if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); } catch (_) {}
  fs.renameSync(tmp, f);
}

const pad = n => String(n).padStart(2, '0');
const dia = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ehData = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(doDia(s)) && dia(doDia(s)) === s;
const doDia = s => { const [a, m, d] = String(s).split('-').map(Number); return new Date(a, m - 1, d, 12, 0, 0); };   // meio-dia: não vira o dia por horário de verão
const somaDias = (s, n) => { const d = doDia(s); d.setDate(d.getDate() + n); return dia(d); };
// soma meses sem estourar o fim do mês (31/01 + 1 mês = 28/02)
const somaMeses = (s, n) => { const d = doDia(s), diaM = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const ult = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(diaM, ult)); return dia(d); };
const diasEntre = (a, b) => Math.round((doDia(b) - doDia(a)) / 864e5);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const novoId = () => crypto.randomBytes(4).toString('hex');
const txt = (s, n = 300) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const brl = v => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const dinheiro = v => { if (v == null || v === '') return null; const n = Math.round(Math.abs(+String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * 100) / 100; return isFinite(n) ? n : null; };
// todas as palavras da busca precisam aparecer (sem acento, sem diferença de maiúscula)
const casa = (haystack, busca) => { const q = norm(busca).split(' ').filter(Boolean); const h = norm(haystack); return q.every(w => h.includes(w)); };

// lembrete às 09:00 do dia (usa a ferramenta de lembretes que já existe); só datas futuras; devolve { data, id } ou null
async function lembrar(tools, texto, data) {
  if (!ehData(data) || !tools.TOOLS.criar_lembrete) return null;
  if (new Date(data + 'T09:00:00').getTime() < Date.now()) return null;
  try { const r = await tools.TOOLS.criar_lembrete({ texto: txt(texto, 160), data_hora: `${data}T09:00:00` }); return { data, id: r && r.id }; } catch (_) { return null; }
}
async function cancelarLembrete(tools, id) { try { if (id && tools.TOOLS.cancelar_lembrete) await tools.TOOLS.cancelar_lembrete({ id }); } catch (_) {} }
// aviso na tela (popup) quando houver gancho do robô; nunca quebra o módulo
const popup = (hooks, it) => { try { hooks && hooks.hud && hooks.hud(it); } catch (_) {} };

module.exports = { base, setBase, ler, gravar, copia, pad, dia, ehData, doDia, somaDias, somaMeses, diasEntre, norm, novoId, txt, brl, dinheiro, casa, lembrar, cancelarLembrete, popup };

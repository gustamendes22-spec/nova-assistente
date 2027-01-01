// NOVA — janelas do Windows para as regras e os espaços de trabalho: quais estão abertas, onde, em que monitor; e pendrives ligados.
// Conversa com um PowerShell que fica aberto só enquanto alguém usa (src/janelas.ps1.js). Posições em pontos reais da tela.
const os = require('os'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
let p = null, buf = '', seq = 0, soneca = null, falso = null; const fila = new Map();
function ligar() {
  const arq = path.join(os.tmpdir(), 'nova-janelas-v1.ps1'); fs.writeFileSync(arq, '\ufeff' + require('./janelas.ps1.js').replace('__PIDS__', String(process.pid)), 'utf8'); buf = '';
  const eu = p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', arq], { windowsHide: true }); eu.stdout.setEncoding('utf8'); eu.stdin.on('error', () => {}); eu.on('error', () => {});
  eu.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch (_) { continue; } const x = fila.get(m.id); if (!x) continue; fila.delete(m.id); clearTimeout(x.t); m.ok ? x.ok(m.r) : x.no(new Error('O Windows não deixou mexer nas janelas: ' + String(m.erro).slice(0, 160))); } });
  eu.on('exit', () => { if (p !== eu) return; p = null; for (const x of fila.values()) { clearTimeout(x.t); x.no(new Error('O leitor de janelas fechou. Tente de novo.')); } fila.clear(); });
}
function chamar(cmd, args = {}, ms = 30000) {
  if (falso) return Promise.resolve().then(() => falso(cmd, args));
  if (process.platform !== 'win32') return Promise.reject(new Error('Só funciona no Windows.'));
  if (!p) ligar(); clearTimeout(soneca); soneca = setTimeout(parar, 120e3); soneca.unref?.();   // dois minutos sem uso: fecha
  return new Promise((ok, no) => { const id = ++seq, t = setTimeout(() => { fila.delete(id); no(new Error('O Windows demorou para responder sobre as janelas.')); const v = p; p = null; try { v && v.kill(); } catch (_) {} }, ms); fila.set(id, { ok, no, t }); p.stdin.write(JSON.stringify({ id, cmd, ...args }) + '\n'); });
}
function parar() { clearTimeout(soneca); const v = p; p = null; try { v && v.kill(); } catch (_) {} for (const x of fila.values()) { clearTimeout(x.t); x.no(new Error('Parado.')); } fila.clear(); }
const lista = x => Array.isArray(x) ? x : x == null ? [] : [x];
module.exports = {
  lista: async (pastas = true) => { const r = await chamar('lista', { pastas }); return { janelas: lista(r.janelas), monitores: lista(r.monitores) }; },
  vigiar: async () => { const r = await chamar('vigiar'); return { programas: lista(r.programas), discos: lista(r.discos) }; },
  por: async janelas => lista((await chamar('por', { janelas })).nao), minimizar: hwnds => hwnds.length ? chamar('minimizar', { hwnds }) : Promise.resolve(), fecharPasta: (pasta, menos = []) => chamar('fechar_pasta', { pasta, menos }),
  parar, _t: { setFalso: f => { falso = f; } }
};

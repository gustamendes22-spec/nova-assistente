// NOVA — diminuir e converter fotos no próprio PC, sem programa de fora: uma página escondida do Electron faz o desenho (gira sozinha a foto de celular).
// Também lê a data em que a foto foi tirada (EXIF ou o nome do arquivo). O original nunca é tocado aqui: entra um conteúdo e sai outro.
let win = null, sono = null, falso = null;
// roda DENTRO da página: bytes em base64 → { b64, w, h }
const PAGINA = async function (b64, o) {
  const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  let im; try { im = await createImageBitmap(new Blob([u]), { imageOrientation: 'from-image' }); } catch (_) { return { erro: 1 }; } let k = o.lado ? Math.min(1, o.lado / Math.max(im.width, im.height)) : 1, saida, c;
  const tipo = o.formato === 'png' ? 'image/png' : 'image/jpeg';
  for (let q = (o.qualidade || 85) / 100, v = 0; v < 30; v++) {
    const w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k)); c = new OffscreenCanvas(w, h); const g = c.getContext('2d'); if (tipo === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h);
    saida = await c.convertToBlob({ type: tipo, quality: q }); if (!o.max_kb || saida.size <= o.max_kb * 1024) break; if (tipo === 'image/jpeg' && q > .6) q -= .1; else k *= Math.min(.9, Math.sqrt(o.max_kb * 1024 / saida.size));   // ainda grande: menos qualidade, depois menor
  }
  const a = new Uint8Array(await saida.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return { b64: btoa(s), w: c.width, h: c.height };
};
async function janela() {
  clearTimeout(sono); sono = setTimeout(fechar, 60e3); sono.unref?.(); if (win && !win.isDestroyed()) return win;
  const { BrowserWindow } = require('electron'); if (!BrowserWindow) throw new Error('Só funciona no aplicativo da NOVA.');
  win = new BrowserWindow({ show: false, skipTaskbar: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, partition: 'nova-imagens' } }); await win.loadURL('data:text/html,<title>NOVA</title>'); return win;
}
function fechar() { clearTimeout(sono); try { win && !win.isDestroyed() && win.destroy(); } catch (_) {} win = null; }
async function processar(buf, o = {}) {
  if (falso) return falso(buf, o); const w = await janela();
  const r = await Promise.race([w.webContents.executeJavaScript(`(${PAGINA})(${JSON.stringify(buf.toString('base64'))},${JSON.stringify(o)})`), new Promise((_, n) => { const t = setTimeout(() => { fechar(); n(new Error('demorou demais')); }, 60e3); t.unref?.(); })]); if (r.erro) throw new Error('não consegui abrir esta imagem');
  return { buf: Buffer.from(r.b64, 'base64'), w: r.w, h: r.h };
}

/* ---------- quando a foto foi tirada ---------- */
function exif(b) {   // só o que interessa: DateTimeOriginal (ou a data do arquivo da câmera)
  try {
    if (b.readUInt16BE(0) !== 0xffd8) return null; let p = 2;
    while (p + 4 < b.length && b[p] === 0xff) {
      const m = b[p + 1], n = b.readUInt16BE(p + 2); if (m === 0xda) return null;
      if (m === 0xe1 && b.toString('latin1', p + 4, p + 10) === 'Exif\0\0') {
        const t = p + 10, le = b.toString('latin1', t, t + 2) === 'II', u16 = o => le ? b.readUInt16LE(t + o) : b.readUInt16BE(t + o), u32 = o => le ? b.readUInt32LE(t + o) : b.readUInt32BE(t + o);
        const dir = o => { const r = {}; for (let i = 0, c = u16(o); i < c && i < 200; i++) { const e = o + 2 + i * 12; r[u16(e)] = e; } return r; }, txt = e => b.toString('latin1', t + u32(e + 8), t + u32(e + 8) + 19);
        const d0 = dir(u32(4)); let s = ''; if (d0[0x8769]) { const d1 = dir(u32(d0[0x8769] + 8)); if (d1[0x9003]) s = txt(d1[0x9003]); else if (d1[0x9004]) s = txt(d1[0x9004]); } if (!s && d0[0x0132]) s = txt(d0[0x0132]);
        const x = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(s); return x ? valida(x.slice(1)) : null;
      }
      p += 2 + n;
    }
  } catch (_) {} return null;
}
function valida([a, m, d, h = 0, mi = 0, s = 0]) { const x = new Date(+a, m - 1, +d, +h, +mi, +s); return +a >= 1990 && +a <= new Date().getFullYear() + 1 && x.getMonth() === m - 1 && x.getDate() === +d ? x : null; }
// "IMG-20260105-WA0001.jpg", "2026-01-05 14.30.10.png", "20260105_143010.jpg"
function dataDoNome(n) { const x = /(?<!\d)(20\d\d|19\d\d)[-_. ]?(0[1-9]|1[0-2])[-_. ]?(0[1-9]|[12]\d|3[01])(?!\d)(?:[-_ T.]*(?:at |às |as )?([01]\d|2[0-3])[-_.:h]?([0-5]\d)(?:[-_.:m]?([0-5]\d))?)?/.exec(n); return x ? valida([x[1], x[2], x[3], x[4] || 0, x[5] || 0, x[6] || 0]) : null; }
async function dataDaFoto(p) { const fs = require('fs'), path = require('path'); if (/\.jpe?g$/i.test(p)) { let f; try { f = await fs.promises.open(p, 'r'); const b = Buffer.alloc(262144), { bytesRead } = await f.read(b, 0, b.length, 0), d = exif(b.subarray(0, bytesRead)); if (d) return d; } catch (_) {} finally { try { await f?.close(); } catch (_) {} } } return dataDoNome(path.basename(p)); }
module.exports = { processar, dataDaFoto, fechar, _t: { PAGINA, exif, dataDoNome, setFalso: f => { falso = f; } } };

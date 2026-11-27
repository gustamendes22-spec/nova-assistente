// Captura de tela para a NOVA "ver" o que está no monitor (a imagem vai para o Gemini analisar).
let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }

async function ver_tela({ monitor = 1, largura = 1600 } = {}) {
  if (!electron || !electron.desktopCapturer) throw new Error('Captura de tela só funciona no app NOVA.');
  const { desktopCapturer, screen } = electron;
  const displays = screen.getAllDisplays();
  const idx = Math.max(0, Math.min(displays.length - 1, (monitor | 0) - 1));
  const d = displays[idx];
  const w = Math.max(640, Math.min(2560, largura | 0));
  const h = Math.round(w * d.size.height / d.size.width);
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: h } });
  const src = sources.find(s => String(s.display_id) === String(d.id)) || sources[idx] || sources[0];
  if (!src || src.thumbnail.isEmpty()) throw new Error('Não consegui capturar a tela.');
  const jpg = src.thumbnail.toJPEG(72);
  return { __imagem: { mime: 'image/jpeg', data: jpg.toString('base64') }, monitor: idx + 1, monitores: displays.length, largura: w, altura: h, area: d.bounds };
}

// clique do mouse em coordenadas da tela (pixels lógicos, como o Electron informa em "area")
const { execFile } = require('child_process');
async function clicar_tela({ x, y, duplo = false }) {
  if (process.platform !== 'win32') throw new Error('Só no Windows.');
  x = Math.round(+x); y = Math.round(+y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Coordenadas inválidas.');
  const clicks = duplo ? 2 : 1;
  const ps = `Add-Type -Name M -Namespace NovaClick -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,System.UIntPtr e);';` +
    `[NovaClick.M]::SetCursorPos(${x},${y}) | Out-Null; Start-Sleep -Milliseconds 120;` +
    `for($i=0;$i -lt ${clicks};$i++){[NovaClick.M]::mouse_event(2,0,0,0,[System.UIntPtr]::Zero);[NovaClick.M]::mouse_event(4,0,0,0,[System.UIntPtr]::Zero);Start-Sleep -Milliseconds 90}`;
  await new Promise((res, rej) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 }, e => e ? rej(e) : res()));
  return { clicou: { x, y } };
}

module.exports = { TOOLS: { ver_tela, clicar_tela } };

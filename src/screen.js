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
  return { __imagem: { mime: 'image/jpeg', data: jpg.toString('base64') }, monitor: idx + 1, monitores: displays.length, largura: w, altura: h };
}

module.exports = { TOOLS: { ver_tela } };

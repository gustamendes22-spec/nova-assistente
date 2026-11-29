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

// escreve um texto no programa que o usuário estava usando (WhatsApp, Word, e-mail, navegador…): cola onde está o cursor.
// NUNCA aperta Enter — enviar continua sendo com ele. A área de transferência volta ao que era depois.
const PS_ALVO = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class NovaW {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
 [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
 [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
}
"@
$excl = @(__PIDS__)
$h = [NovaW]::GetForegroundWindow(); $alvo = [IntPtr]::Zero; $n = 0
while ($h -ne [IntPtr]::Zero -and $n -lt 400) {
  $n++
  if ([NovaW]::IsWindowVisible($h)) {
    $sb = New-Object System.Text.StringBuilder 512; [void][NovaW]::GetWindowText($h, $sb, 512); $t = $sb.ToString()
    [uint32]$pid2 = 0; [void][NovaW]::GetWindowThreadProcessId($h, [ref]$pid2)
    $ex = [NovaW]::GetWindowLong($h, -20)
    $pn = ''; try { $pn = (Get-Process -Id $pid2 -ErrorAction Stop).ProcessName } catch {}
    $ok = $t -and (($ex -band 0x80) -eq 0) -and -not ($excl -contains $pid2) -and ($t -notmatch '^NOVA( |$)') -and ($t -notmatch '127\\.0\\.0\\.1:47811') -and ($t -ne 'Program Manager') -and ($pn -notmatch '^(ShellExperienceHost|SearchHost|StartMenuExperienceHost|TextInputHost|LockApp|SystemSettings)$')
    if ($ok) { $alvo = $h; break }
  }
  $h = [NovaW]::GetWindow($h, 2)
}
if ($alvo -eq [IntPtr]::Zero) { Write-Output 'SEM_JANELA'; exit }
$sb = New-Object System.Text.StringBuilder 512; [void][NovaW]::GetWindowText($alvo, $sb, 512)
[uint32]$pid3 = 0; [void][NovaW]::GetWindowThreadProcessId($alvo, [ref]$pid3); $pn3 = ''; try { $pn3 = (Get-Process -Id $pid3).ProcessName } catch {}
if ($pn3 -match '^(WindowsTerminal|cmd|powershell|pwsh|conhost|OpenConsole|wsl|bash|mintty)$') { Write-Output ('TERMINAL|' + $pn3); exit }
if ('__SO_VER__' -eq '1') { Write-Output ("ALVO|" + $pn3 + "|" + $sb.ToString()); exit }
if ([NovaW]::IsIconic($alvo)) { [void][NovaW]::ShowWindow($alvo, 9) }
[NovaW]::keybd_event(0x12,0,0,[UIntPtr]::Zero); [NovaW]::keybd_event(0x12,0,2,[UIntPtr]::Zero)
[void][NovaW]::SetForegroundWindow($alvo); Start-Sleep -Milliseconds 220
if ([NovaW]::GetForegroundWindow() -ne $alvo) { Start-Sleep -Milliseconds 200; [void][NovaW]::SetForegroundWindow($alvo); Start-Sleep -Milliseconds 200 }
if ([NovaW]::GetForegroundWindow() -ne $alvo) { Write-Output 'SEM_FOCO'; exit }
[NovaW]::keybd_event(0x11,0,0,[UIntPtr]::Zero); [NovaW]::keybd_event(0x56,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 30
[NovaW]::keybd_event(0x56,0,2,[UIntPtr]::Zero); [NovaW]::keybd_event(0x11,0,2,[UIntPtr]::Zero)
Write-Output ("OK|" + $pn3 + "|" + $sb.ToString())
`;
let pidsNova = () => [process.pid];
function setPids(f) { pidsNova = f; }
function psRun(script, timeout = 15000) {
  return new Promise((res, rej) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout, encoding: 'utf8' },
    (e, out, se) => e ? rej(new Error(String(se || e.message).slice(0, 300))) : res(String(out).trim())));
}
async function escrever_no_programa({ texto, so_ver = false } = {}) {
  if (process.platform !== 'win32') throw new Error('Só no Windows.');
  texto = String(texto == null ? '' : texto);
  if (!so_ver && !texto.trim()) throw new Error('Diga o que escrever.');
  if (texto.length > 20000) throw new Error('Texto grande demais para colar de uma vez.');
  const script = PS_ALVO.replace('__PIDS__', pidsNova().map(n => +n | 0).join(',') || '0').replace('__SO_VER__', so_ver ? '1' : '0');
  const parte = o => { const [, prog, ...j] = o.split('|'); return { programa: prog, janela: j.join('|') }; };
  if (so_ver) { const o = await psRun(script); if (o.startsWith('TERMINAL|')) return { ...parte(o), terminal: true }; if (!o.startsWith('ALVO|')) throw new Error('Não achei o programa em que você estava.'); return parte(o); }
  const cb = electron && electron.clipboard; if (!cb) throw new Error('Só funciona no app NOVA.');
  // guarda o que estava na área de transferência (texto/imagem/HTML) para devolver depois
  const fmts = cb.availableFormats(); const antes = { texto: cb.readText(), html: fmts.some(f => /html/i.test(f)) ? cb.readHTML() : '', img: fmts.some(f => /image/i.test(f)) ? cb.readImage() : null };
  cb.writeText(texto);
  let o;
  try { o = await psRun(script); }
  finally {
    setTimeout(() => { try { if (antes.img && !antes.img.isEmpty()) cb.writeImage(antes.img); else if (antes.html) cb.write({ text: antes.texto, html: antes.html }); else cb.writeText(antes.texto || ''); } catch (_) {} }, 900);
  }
  if (o === 'SEM_JANELA') throw new Error('Não achei o programa em que você estava escrevendo. Clique no campo onde quer o texto e peça de novo.');
  if (o === 'SEM_FOCO') throw new Error('O Windows não deixou eu voltar para o programa. Clique no campo onde quer o texto e peça de novo.');
  if (o.startsWith('TERMINAL|')) throw new Error('O programa em uso é um terminal: lá, colar texto pode executar comandos, então não vou escrever. Copie com copiar_para_area_de_transferencia se quiser.');
  if (!o.startsWith('OK|')) throw new Error('Não consegui escrever: ' + o.slice(0, 200));
  const { programa: prog, janela: jan } = parte(o);
  return { escrito: true, programa: prog, janela: jan, caracteres: texto.length, aviso: 'Colado onde estava o cursor; NÃO enviei (Enter fica com você).' };
}

module.exports = { TOOLS: { ver_tela, clicar_tela, escrever_no_programa }, setPids };

// (DESATIVADO na v2.37.1 a pedido: atrapalhava o robô. Só sobra o "devolver como era" para quem atualizou da 2.37.0.)
// NOVA — "Ocultar automaticamente a barra de tarefas" do Windows SÓ enquanto a NOVA completa está aberta e visível
// (o robô sozinho não conta). Quando a NOVA completa fecha ou é escondida, volta exatamente como estava antes.
// Se o PC desligar ou a NOVA fechar de repente com a opção ligada por ela, na próxima vez que a NOVA abrir ela devolve.
// Pedido pelo usuário; dá para desligar no menu da bandeja ou dizendo "não esconde mais a barra de tarefas".
const { execFile, execFileSync } = require('child_process');
const tools = require('./tools');
const cfg = () => tools.getConfig();
const B = () => cfg().barraTarefas || (cfg().barraTarefas = {});
const ativo = () => B().ligado !== false;   // padrão: ligado (ele pediu)

const PS = acao => `Add-Type @'
using System; using System.Runtime.InteropServices;
public class NovaAB { [StructLayout(LayoutKind.Sequential)] public struct AB { public int cbSize; public IntPtr hWnd; public uint cb; public uint edge; public int l,t,r,b; public IntPtr lParam; }
 [DllImport("shell32.dll")] public static extern UIntPtr SHAppBarMessage(uint m, ref AB d);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string w); }
'@
$d=New-Object NovaAB+AB; $d.cbSize=[Runtime.InteropServices.Marshal]::SizeOf($d); $d.hWnd=[NovaAB]::FindWindow("Shell_TrayWnd",$null)
$st=[int]([NovaAB]::SHAppBarMessage(4,[ref]$d)).ToUInt32()
${acao === 'ler' ? '' : `$d.lParam=[IntPtr]${acao === 'ocultar' ? '($st -bor 1)' : '[int]$env:NOVA_AB'}; [void][NovaAB]::SHAppBarMessage(10,[ref]$d)`}
"ESTADO=$st"`;
function rodar(acao, sync, valor) {
  if (process.platform !== 'win32') return sync ? '' : Promise.resolve('');
  const enc = Buffer.from(PS(acao), 'utf16le').toString('base64'), args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc];
  const opt = { windowsHide: true, timeout: 10000, env: { ...process.env, NOVA_AB: String(valor == null ? '' : valor) } };
  if (sync) { try { return String(execFileSync('powershell.exe', args, opt)); } catch (_) { return ''; } }
  return new Promise(res => execFile('powershell.exe', args, opt, (e, out) => res(String(out || ''))));
}
const estadoDe = o => { const m = String(o).match(/ESTADO=(\d+)/); return m ? +m[1] : null; };

let ocupado = false, ultimoVisto = 0;
async function ocultar() {
  if (B().pelaNova || ocupado) return; ocupado = true;
  try {
    const antes = estadoDe(await rodar('ler'));
    if (antes == null) return;
    if (antes & 1) { B().pelaNova = false; return; }   // já estava oculta por ele: não mexe (e nem devolve depois)
    B().antes = antes; B().pelaNova = true; tools.saveConfig();
    await rodar('ocultar');
  } finally { ocupado = false; }
}
async function devolver(sync) {
  if (!B().pelaNova) return;
  const v = B().antes != null ? B().antes : 0;
  if (sync) rodar('restaurar', true, v); else await rodar('restaurar', false, v);
  B().pelaNova = false; tools.saveConfig();
}
// chamado a cada 2 s pelo main: a NOVA completa está aberta e visível?
function checar(completaVisivel) {
  if (completaVisivel && ativo()) { ultimoVisto = Date.now(); ocultar().catch(() => {}); return; }
  // espera uns segundos antes de devolver (recarregar a página ou trocar de tela não faz a barra piscar)
  if (B().pelaNova && (!ativo() || Date.now() - ultimoVisto > 6000)) devolver(false).catch(() => {});
}
function iniciar() { if (B().pelaNova) devolver(false).catch(() => {}); }   // sobrou de uma vez que a NOVA fechou de repente
function sair() { if (B().pelaNova) devolver(true); }
async function barra_tarefas_config({ ligado } = {}) { B().ligado = ligado !== false; tools.saveConfig(); if (!B().ligado) await devolver(false); return { ligado: B().ligado, explicacao: B().ligado ? 'Com a NOVA completa aberta, a barra de tarefas fica oculta (aparece ao levar o mouse lá embaixo). Ao fechar a NOVA, volta como era.' : 'Não mexo mais na barra de tarefas.' }; }
const TOOLS = { barra_tarefas_config };
module.exports = { TOOLS, checar, iniciar, sair, ativo, _t: { PS, estadoDe } };

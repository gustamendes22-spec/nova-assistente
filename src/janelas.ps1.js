// Script PowerShell do "trabalhador das janelas": fica aberto só enquanto uma regra ou um espaço de trabalho precisa dele.
// Recebe um JSON por linha e responde um JSON por linha. Só lê, move, minimiza e traz janelas; não lê o que há dentro delas.
module.exports = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public class NJ {
  public delegate bool Cada(IntPtr h, IntPtr l);
  public delegate bool CadaMon(IntPtr m, IntPtr d, IntPtr r, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RC { public int L,T,R,B; }
  [StructLayout(LayoutKind.Sequential)] public struct PT { public int X,Y; }
  [StructLayout(LayoutKind.Sequential)] public struct WP { public int len, flags, show; public PT min, max; public RC r; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct MI { public int size; public RC mon, work; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string dev; }
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool EnumWindows(Cada f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Cada f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr a, IntPtr b, CadaMon f, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromRect(ref RC r, uint f);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RC r);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref WP p);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  // a da frente passa a vez para a de baixo (6); as outras só descem (7)
  public static void Min(IntPtr h) { ShowWindowAsync(h, GetForegroundWindow() == h ? 6 : 7); }
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool GetVolumeInformation(string r, StringBuilder n, int nn, out uint serie, out uint a, out uint b, StringBuilder f, int fn);
  public static void Dpi() { try { if (!SetProcessDpiAwarenessContext((IntPtr)(-4))) SetProcessDPIAware(); } catch { SetProcessDPIAware(); } }
  public static string Titulo(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static string Classe(IntPtr h) { var s = new StringBuilder(128); GetClassName(h, s, 128); return s.ToString(); }
  public static string Serie(string raiz) { uint n, a, b; return GetVolumeInformation(raiz, null, 0, out n, out a, out b, null, 0) ? n.ToString("X8") : ""; }
  // aplicativo da loja: a moldura é do ApplicationFrameHost e o programa de verdade é o dono da janela de dentro
  public static uint Dono(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); if (Classe(h) != "ApplicationFrameWindow") return p; uint q = 0; EnumChildWindows(h, delegate(IntPtr f, IntPtr x) { uint c; GetWindowThreadProcessId(f, out c); if (c != p) { q = c; return false; } return true; }, IntPtr.Zero); return q != 0 ? q : p; }
  // janelas de programas abertos, da frente para trás: sem as escondidas, as de ferramenta e as que o Windows guarda sem mostrar
  public static long[] Abertas() {
    var l = new List<long>();
    EnumWindows(delegate(IntPtr h, IntPtr x) {
      if (!IsWindowVisible(h)) return true; int ex = GetWindowLong(h, -20), v = 0;
      if ((ex & 0x80) != 0 || ((ex & 0x08000000) != 0 && (ex & 0x40000) == 0)) return true;
      if (GetWindow(h, 4) != IntPtr.Zero && (ex & 0x40000) == 0) return true;
      DwmGetWindowAttribute(h, 14, out v, 4); if (v != 0) return true;
      string c = Classe(h); if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd" || c == "Windows.UI.Core.CoreWindow") return true;
      if (Titulo(h) == "") return true; l.Add(h.ToInt64()); return true; }, IntPtr.Zero);
    return l.ToArray();
  }
  public static RC Lugar(IntPtr h) { RC r; GetWindowRect(h, out r); if (IsIconic(h)) { var p = new WP(); p.len = Marshal.SizeOf(typeof(WP)); if (GetWindowPlacement(h, ref p)) return p.r; } return r; }
  public static string MonDe(RC r) { var i = new MI(); i.size = Marshal.SizeOf(typeof(MI)); GetMonitorInfo(MonitorFromRect(ref r, 2), ref i); return i.dev; }
  public static MI[] Monitores() { var l = new List<MI>(); EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr d, IntPtr r, IntPtr x) { var i = new MI(); i.size = Marshal.SizeOf(typeof(MI)); if (GetMonitorInfo(m, ref i)) l.Add(i); return true; }, IntPtr.Zero); return l.ToArray(); }
  public static bool Por(IntPtr h, int x, int y, int w, int t, bool max) {
    if (IsIconic(h) || IsZoomed(h)) { ShowWindowAsync(h, 9); for (int i = 0; i < 40 && (IsIconic(h) || IsZoomed(h)); i++) System.Threading.Thread.Sleep(25); }
    // duas vezes: ao passar para um monitor com outra escala, o Windows muda o tamanho sozinho
    for (int k = 0; k < 2; k++) { if (!SetWindowPos(h, IntPtr.Zero, x, y, w, t, 0x0004 | 0x0010 | 0x0200)) return false; System.Threading.Thread.Sleep(30); }
    if (max) ShowWindowAsync(h, 3);
    return true;
  }
  // traz para cima sem roubar o teclado: põe no topo e tira do "sempre no topo"
  public static void Cima(IntPtr h) { SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x13); SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x13); }
  public static void Frente(IntPtr h) { SetForegroundWindow(h); }
  public static void Fechar(IntPtr h) { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
}
"@
[NJ]::Dpi()
$excl = @(__PIDS__)
$procs = @{}
function ProcDe([uint32]$p) {
  if ($procs.ContainsKey($p)) { return $procs[$p] }
  if ($procs.Count -gt 400) { $procs.Clear() }
  $r = @{ nome = ''; exe = ''; desc = '' }
  try { $x = [Diagnostics.Process]::GetProcessById([int]$p); $r.nome = $x.ProcessName; try { $r.exe = $x.MainModule.FileName; $r.desc = [Diagnostics.FileVersionInfo]::GetVersionInfo($r.exe).FileDescription } catch {} } catch {}
  $procs[$p] = $r; return $r
}
function Monitores { return @([NJ]::Monitores() | ForEach-Object { @{ dev = $_.dev; prim = ($_.flags -band 1) -eq 1; x = $_.work.L; y = $_.work.T; w = $_.work.R - $_.work.L; h = $_.work.B - $_.work.T } }) }
function Pastas { $m = @{}; try { foreach ($w in (New-Object -ComObject Shell.Application).Windows()) { try { $c = $w.Document.Folder.Self.Path; if ($c -and $c -notmatch '^::') { $m[[string][int64]$w.HWND] = [string]$c } } catch {} } } catch {}; return $m }
function Lista($comPastas) {
  $pa = @{}; if ($comPastas) { $pa = Pastas }
  $l = @()
  foreach ($n in [NJ]::Abertas()) {
    $h = [IntPtr]$n; [uint32]$p0 = 0; [void][NJ]::GetWindowThreadProcessId($h, [ref]$p0); if ($excl -contains [int]$p0) { continue }
    $p = ProcDe ([NJ]::Dono($h)); if ($p.nome -match '^(ShellExperienceHost|SearchHost|StartMenuExperienceHost|TextInputHost|LockApp)$') { continue }
    $r = [NJ]::Lugar($h); $min = [NJ]::IsIconic($h)
    $l += @{ hwnd = $n; titulo = [NJ]::Titulo($h); programa = $p.nome; exe = $p.exe; desc = $p.desc; classe = [NJ]::Classe($h); x = $r.L; y = $r.T; w = $r.R - $r.L; h = $r.B - $r.T; estado = $(if ($min) { 'min' } elseif ([NJ]::IsZoomed($h)) { 'max' } else { 'normal' }); mon = [NJ]::MonDe($r); pasta = $pa[[string]$n] }
  }
  return @{ janelas = @($l); monitores = @(Monitores) }
}
function Discos {
  $l = @()
  foreach ($d in [IO.DriveInfo]::GetDrives()) { if ($d.DriveType -eq 'Removable') { try { if ($d.IsReady) { $l += @{ letra = $d.Name; nome = $d.VolumeLabel; livre = $d.AvailableFreeSpace; total = $d.TotalSize; serie = [NJ]::Serie($d.Name) } } } catch {} } }
  return ,@($l)
}
function Programas {   # só os nomes: é o que as regras olham a cada poucos segundos
  $v = @{}
  foreach ($n in [NJ]::Abertas()) { $h = [IntPtr]$n; [uint32]$p0 = 0; [void][NJ]::GetWindowThreadProcessId($h, [ref]$p0); if ($excl -contains [int]$p0) { continue }; $p = ProcDe ([NJ]::Dono($h)); $k = $p.nome + '|' + $p.desc; if ($p.nome -eq 'ApplicationFrameHost') { $k += '|' + [NJ]::Titulo($h) }; $v[$k] = 1 }
  return @($v.Keys)
}
function Por($l) {
  $nao = @(); $i = @($l); [array]::Reverse($i)
  foreach ($j in $i) { $h = [IntPtr][int64]$j.hwnd; if (-not [NJ]::IsWindow($h)) { $nao += $j.hwnd; continue }
    if ($j.estado -eq 'min') { [void][NJ]::ShowWindowAsync($h, 7); continue }
    if (-not [NJ]::Por($h, $j.x, $j.y, $j.w, $j.h, ($j.estado -eq 'max'))) { $nao += $j.hwnd; continue }
    [NJ]::Cima($h) }
  if ($i.Count) { [NJ]::Frente([IntPtr][int64]$i[$i.Count - 1].hwnd) }
  return @{ nao = @($nao) }
}
[Console]::Out.WriteLine('{"pronto":true}')
while ($null -ne ($linha = [Console]::In.ReadLine())) {
  if (-not $linha.Trim()) { continue }
  $m = $null
  try {
    $m = $linha | ConvertFrom-Json
    $r = switch ($m.cmd) {
      'lista' { Lista ([bool]$m.pastas) }
      'vigiar' { @{ programas = @(Programas); discos = (Discos) } }
      'por' { Por $m.janelas }
      'minimizar' { foreach ($n in @($m.hwnds)) { [NJ]::Min([IntPtr][int64]$n) }; @{ ok = $true } }
      'fechar_pasta' { $n = 0; foreach ($k in (Pastas).GetEnumerator()) { if ($k.Value -eq $m.pasta -and -not (@($m.menos) -contains [int64]$k.Key)) { [NJ]::Fechar([IntPtr][int64]$k.Key); $n++ } }; @{ n = $n } }
      default { throw 'comando desconhecido' }
    }
    [Console]::Out.WriteLine((@{ id = $m.id; ok = $true; r = $r } | ConvertTo-Json -Depth 6 -Compress))
  } catch { [Console]::Out.WriteLine((@{ id = $(if ($m) { $m.id } else { 0 }); ok = $false; erro = [string]$_.Exception.Message } | ConvertTo-Json -Compress)) }
}
`;

// Script PowerShell do "trabalhador de visão" (fica aberto; recebe um comando JSON por linha e responde uma linha JSON).
// Lê as janelas pela Automação de Interface do Windows (a mesma dos leitores de tela) e age como uma pessoa:
// clica no centro do elemento, digita (pelo campo ou colando), aperta teclas. Nunca lê o conteúdo de campos de senha.
module.exports = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class NV {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out PT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(PT point);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint mode);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INP[] keys, int size);
  [StructLayout(LayoutKind.Sequential)] struct KEY { public ushort vk,scan; public uint flags,time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int x,y; public uint data,flags,time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct BOTH { [FieldOffset(0)] public KEY key; [FieldOffset(0)] public MOUSE mouse; }
  [StructLayout(LayoutKind.Sequential)] struct INP { public uint type; public BOTH data; }
  public static bool TypeChar(char c) {
    INP[] pair = new INP[2];
    for (int i=0;i<2;i++) { pair[i].type=1; pair[i].data.key.scan=(ushort)c; pair[i].data.key.flags=(uint)(4+i*2); }
    return SendInput(2,pair,Marshal.SizeOf(typeof(INP)))==2;
  }
  public struct PT { public int X; public int Y; }
  delegate bool Cada(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Cada f, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
  public static IntPtr[] Paginas(IntPtr h) {
    var l = new System.Collections.Generic.List<IntPtr>();
    EnumChildWindows(h, delegate(IntPtr f, IntPtr x) { var s = new StringBuilder(64); GetClassName(f, s, 64); if (s.ToString() == "Chrome_RenderWidgetHostHWND" && l.Count < 6) l.Add(f); return true; }, IntPtr.Zero);
    return l.ToArray();
  }
  [StructLayout(LayoutKind.Sequential)] public struct RC { public int L,T,R,B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RC r);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cada f, IntPtr l);
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct PE { public uint size, usage, pid; public UIntPtr heap; public uint module, threads, parent; public int pri; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string exe; }
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint f, uint p);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref PE e);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref PE e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static System.Collections.Generic.Dictionary<uint, uint> pais; static System.Collections.Generic.HashSet<uint> navs; static int quando;
  static void Processos() {
    if (pais != null && Environment.TickCount - quando >= 0 && Environment.TickCount - quando < 4000) return;
    var pai = new System.Collections.Generic.Dictionary<uint, uint>(); var web = new System.Collections.Generic.HashSet<uint>();
    IntPtr s = CreateToolhelp32Snapshot(2, 0); var e = new PE(); e.size = (uint)Marshal.SizeOf(typeof(PE));
    for (bool ok = Process32FirstW(s, ref e); ok; ok = Process32NextW(s, ref e)) { pai[e.pid] = e.parent; if (String.Equals(e.exe, "msedgewebview2.exe", StringComparison.OrdinalIgnoreCase)) web.Add(e.pid); }
    CloseHandle(s); pais = pai; navs = web; quando = Environment.TickCount;
  }
  // a janela f é do programa da janela h? (ela mesma, uma filha, ou o navegador embutido que ele abriu)
  public static bool Dele(IntPtr f, IntPtr h) {
    if (f == IntPtr.Zero) return false; if (f == h || GetAncestor(f, 2) == h) return true;
    uint p, dono; GetWindowThreadProcessId(f, out p); GetWindowThreadProcessId(h, out dono); Processos(); if (!navs.Contains(p)) return false;
    for (int i = 0; i < 4 && pais.ContainsKey(p); i++) { p = pais[p]; if (p == dono) return true; } return false;
  }
  // o navegador embutido ficou na frente: quem interessa é a janela do programa que o abriu
  public static IntPtr Dono(IntPtr f) {
    uint p; GetWindowThreadProcessId(f, out p); Processos(); if (!navs.Contains(p)) return f;
    for (int i = 0; i < 4 && navs.Contains(p) && pais.ContainsKey(p); i++) p = pais[p];
    IntPtr a = IntPtr.Zero; EnumWindows(delegate(IntPtr j, IntPtr x) { uint q; GetWindowThreadProcessId(j, out q); var t = new StringBuilder(8); if (q == p && IsWindowVisible(j) && GetWindowText(j, t, 8) > 0) { a = j; return false; } return true; }, IntPtr.Zero);
    return a == IntPtr.Zero ? f : a;
  }
  // páginas em janelas soltas: só as do navegador embutido (msedgewebview2) que este programa abriu
  public static IntPtr[] Soltas(IntPtr h) {
    Processos(); var l = new System.Collections.Generic.List<IntPtr>();
    EnumWindows(delegate(IntPtr f, IntPtr x) {
      if (IsWindowVisible(f) && GetAncestor(f, 2) == f && f != h && Dele(f, h)) foreach (var g in Paginas(f)) if (l.Count < 6) l.Add(g);
      return true; }, IntPtr.Zero);
    return l.ToArray();
  }
  public static void Acorda(IntPtr h) { IntPtr r; SendMessageTimeout(h, 0x3D, IntPtr.Zero, new IntPtr(-25), 2, 400, out r); }
}
"@
[void][NV]::SetProcessDPIAware()   # coordenadas reais da tela (telas com zoom de 125%/150% não desalinham o clique)
$A = [System.Windows.Automation.AutomationElement]
$CT = [System.Windows.Automation.ControlType]
$excl = @(__PIDS__)

function TituloDe($h) { $sb = New-Object System.Text.StringBuilder 512; [void][NV]::GetWindowText($h, $sb, 512); return $sb.ToString() }
function Alvo($somenteFrente = $false) {
  $h = [NV]::Dono([NV]::GetForegroundWindow()); $n = 0
  while ($h -ne [IntPtr]::Zero -and $n -lt 400) {
    $n++
    if ([NV]::IsWindowVisible($h) -and -not [NV]::IsIconic($h)) {
      $t = TituloDe $h
      [uint32]$p = 0; [void][NV]::GetWindowThreadProcessId($h, [ref]$p)
      $ex = [NV]::GetWindowLong($h, -20)
      $pn = ''; try { $pn = (Get-Process -Id $p -ErrorAction Stop).ProcessName } catch {}
      $ok = $t -and (($ex -band 0x80) -eq 0) -and -not ($excl -contains $p) -and ($t -notmatch '^NOVA( |$)') -and ($t -notmatch '127\.0\.0\.1:47811') -and ($t -ne 'Program Manager') -and ($pn -notmatch '^(ShellExperienceHost|SearchHost|StartMenuExperienceHost|TextInputHost|LockApp)$')
      if ($ok) { return @{ hwnd = [int64]$h; titulo = $t; programa = $pn } }
    }
    if ($somenteFrente) { break }
    $h = [NV]::GetWindow($h, 2)
  }
  throw 'Não achei nenhuma janela aberta além da NOVA.'
}
function Frente($h) {
  $p = [IntPtr]$h
  if ([NV]::IsIconic($p)) { [void][NV]::ShowWindow($p, 9) }
  if ([NV]::GetForegroundWindow() -eq $p) { return }   # já está na frente: o toque no Alt abriria o menu do programa e engoliria as próximas teclas
  [NV]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [NV]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)   # libera o SetForegroundWindow
  [void][NV]::SetForegroundWindow($p); Start-Sleep -Milliseconds 120
  if (-not [NV]::Dele([NV]::GetForegroundWindow(), $p)) { throw 'Não consegui trazer a janela para a frente.' }
}
function Raiz($h) { $r = $A::FromHandle([IntPtr]$h); if (-not $r) { throw 'A janela fechou.' }; return $r }
function TipoDe($e) { return ($e.Current.ControlType.ProgrammaticName -replace '^ControlType\.', '') }
function Ret($e) { $b = $e.Current.BoundingRectangle; if ($b.IsEmpty -or [double]::IsInfinity($b.Width) -or $b.Width -lt 2 -or $b.Height -lt 2) { return $null }; return @{ x = [int]$b.X; y = [int]$b.Y; w = [int]$b.Width; h = [int]$b.Height } }
function Valor($e) {
  if ($e.Current.IsPassword) { return '' }
  try { $v = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value; if ($v) { return $v.Substring(0, [Math]::Min(100, $v.Length)) } } catch {}
  try { $s = $e.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState; return "$s" } catch {}
  try { if ($e.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected) { return 'selecionado' } } catch {}
  return ''
}
function Cond($tipos) {
  $cs = [System.Windows.Automation.Condition[]]@($tipos | ForEach-Object { New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $_) })
  $ou = if ($cs.Length -gt 1) { New-Object System.Windows.Automation.OrCondition -ArgumentList (,$cs) } else { $cs[0] }
  $vis = New-Object System.Windows.Automation.PropertyCondition($A::IsOffscreenProperty, $false)
  return New-Object System.Windows.Automation.AndCondition($ou, $vis)
}
$CLICAVEIS = @($CT::Button, $CT::SplitButton, $CT::Edit, $CT::ComboBox, $CT::CheckBox, $CT::RadioButton, $CT::MenuItem, $CT::TabItem, $CT::ListItem, $CT::Hyperlink, $CT::TreeItem, $CT::DataItem, $CT::Slider, $CT::Spinner, $CT::Document)
# Programas feitos por dentro com um navegador (WhatsApp, Teams, Outlook novo): o conteúdo fica em outra janela, de outro processo, e a leitura da janela de fora vem vazia.
# Essa janela pode ser FILHA da de fora ou SOLTA (caso do WhatsApp do Windows: uma janela do msedgewebview2 que nasceu dele, sem ligação nenhuma com a principal).
# Na solta, os lugares vêm medidos por ela; aqui viram os lugares de verdade na tela, pela área que o programa reserva para o navegador.
function Web($h) {
  $l = @()
  foreach ($f in [NV]::Paginas([IntPtr]$h)) { [NV]::Acorda($f); try { $r = $A::FromHandle($f); if ($r) { $l += @{ r = $r; dx = 0; dy = 0; k = 1.0; x0 = 0; y0 = 0 } } } catch {} }
  if ($l.Count -eq 0) {
    $area = $null
    try { $area = Ret ((Raiz $h).FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ClassNameProperty, 'Microsoft.UI.Xaml.Controls.WebView2')))) } catch {}
    foreach ($f in [NV]::Soltas([IntPtr]$h)) {
      [NV]::Acorda($f)
      try {
        $r = $A::FromHandle($f); if (-not $r) { continue }
        $w = New-Object NV+RC; [void][NV]::GetWindowRect($f, [ref]$w); $larg = $w.R - $w.L; if ($larg -lt 200 -or ($w.B - $w.T) -lt 200) { continue }
        $p = @{ r = $r; dx = 0; dy = 0; k = 1.0; x0 = $w.L; y0 = $w.T }
        if ($area) { $p.dx = $area.x - $w.L; $p.dy = $area.y - $w.T; if ([Math]::Abs($area.w - $larg) -gt 4) { $p.k = $area.w / $larg } }
        $l += $p
      } catch {}
    }
  }
  return ,$l
}
function RetP($e, $p) { $b = Ret $e; if (-not $b -or -not $p) { return $b }; return @{ x = [int]($p.x0 + ($b.x - $p.x0) * $p.k + $p.dx); y = [int]($p.y0 + ($b.y - $p.y0) * $p.k + $p.dy); w = [int]($b.w * $p.k); h = [int]($b.h * $p.k) } }
function CondWeb($tipos) { $cs = [System.Windows.Automation.Condition[]]@($tipos | ForEach-Object { New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $_) }); if ($cs.Length -eq 1) { return $cs[0] }; return New-Object System.Windows.Automation.OrCondition -ArgumentList (,$cs) }
function Dentro($b, $j) { return $b -and ($b.x + $b.w/2) -gt $j.x -and ($b.x + $b.w/2) -lt ($j.x + $j.w) -and ($b.y + $b.h/2) -gt $j.y -and ($b.y + $b.h/2) -lt ($j.y + $j.h) }
function Coleta($r, $jan, $max, $marcar, $maxTxt, $out, $txt, $rotulos) {
  foreach ($e in $r.FindAll([System.Windows.Automation.TreeScope]::Descendants, (Cond $CLICAVEIS))) {
    if ($out.Count -ge $max) { break }
    $b = Ret $e; if (-not $b) { continue }
    $c = $e.Current
    [void]$out.Add(@{ tipo = (TipoDe $e); nome = ($c.Name -replace '\s+', ' ').Trim(); aid = $c.AutomationId; ativo = $c.IsEnabled; senha = $c.IsPassword; foco = $c.HasKeyboardFocus; valor = (Valor $e); ret = $b })
  }
  foreach ($e in $r.FindAll([System.Windows.Automation.TreeScope]::Descendants, (Cond @($CT::Text)))) {
    if ($txt.Count -ge $maxTxt) { break }
    $n = ($e.Current.Name -replace '\s+', ' ').Trim()
    if (-not $n) { continue }
    $n = $n.Substring(0, [Math]::Min(160, $n.Length))
    [void]$txt.Add($n)
    if ($marcar) { $ret = Ret $e; if ($ret) { [void]$rotulos.Add(@{ nome = $n; ret = $ret }) } }
  }
}
# página de dentro: uma passada só, tudo que tem nome e está à vista (o que não se clica entra como texto)
$NOMES_CLIC = @($CLICAVEIS | ForEach-Object { $_.ProgrammaticName -replace '^ControlType\.', '' })
function ColetaWeb($p, $jan, $max, $marcar, $maxTxt, $out, $txt, $rotulos) {
  foreach ($e in $p.r.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
    if ($out.Count -ge $max -and $txt.Count -ge $maxTxt) { break }
    try {
      $c = $e.Current; $t = TipoDe $e; $clic = $NOMES_CLIC -contains $t; $n = ($c.Name -replace '\s+', ' ').Trim()
      if (-not $clic -and -not $n) { continue }
      $b = RetP $e $p; if (-not (Dentro $b $jan)) { continue }
      if ($clic) { if ($out.Count -lt $max) { [void]$out.Add(@{ tipo = $t; nome = $n; aid = $c.AutomationId; ativo = $c.IsEnabled; senha = $c.IsPassword; foco = $c.HasKeyboardFocus; valor = $(if ($t -match '^(Edit|ComboBox|CheckBox|Document)$') { Valor $e } else { '' }); ret = $b }) } }
      elseif ($txt.Count -lt $maxTxt) { $n = $n.Substring(0, [Math]::Min(160, $n.Length)); [void]$txt.Add($n); if ($marcar) { [void]$rotulos.Add(@{ nome = $n; ret = $b }) } }
    } catch {}
  }
}
function Elementos($h, $max, $marcar = $false, $maxTxt = 80, $soWeb = $false) {
  $r = Raiz $h; $jan = Ret $r; $out = New-Object System.Collections.ArrayList; $txt = New-Object System.Collections.ArrayList; $rotulos = New-Object System.Collections.ArrayList; $paginas = 0
  if ($soWeb) { foreach ($w in (Web $h)) { $paginas++; ColetaWeb $w $jan $max $marcar $maxTxt $out $txt $rotulos } }
  if ($out.Count -lt 5) { Coleta $r $jan $max $marcar $maxTxt $out $txt $rotulos }
  if (-not $soWeb -and $out.Count -lt 12) { foreach ($w in (Web $h)) { $paginas++; ColetaWeb $w $jan $max $marcar $maxTxt $out $txt $rotulos } }
  return @{ janela = $jan; itens = @($out); textos = @($txt); rotulos = @($rotulos); paginas = $paginas }
}
# acha de novo o mesmo elemento (mesmo tipo e nome/id; o mais perto de onde estava)
function Achar($h, $d) {
  $tipo = $CLICAVEIS | Where-Object { ($_.ProgrammaticName -replace '^ControlType\.', '') -eq $d.tipo } | Select-Object -First 1
  if (-not $tipo) { return $null }
  $melhor = $null; $dist = 1e9; $jan = Ret (Raiz $h); $script:pagina = $null
  foreach ($volta in 0, 1) {
  if ($melhor) { break }
  $raizes = if ($volta) { Web $h } else { @{ r = (Raiz $h) } }
  foreach ($pg in $raizes) {
  foreach ($e in $pg.r.FindAll([System.Windows.Automation.TreeScope]::Descendants, $(if ($volta) { CondWeb @($tipo) } else { Cond @($tipo) }))) {
    $c = $e.Current
    if ($d.nome -and (($c.Name -replace '\s+', ' ').Trim() -ne $d.nome)) { continue }
    if (-not $d.nome -and $d.aid -and $c.AutomationId -ne $d.aid) { continue }
    $b = if ($volta) { RetP $e $pg } else { Ret $e }; if (-not $b -or ($volta -and -not (Dentro $b $jan))) { continue }   # fora da parte visível não serve: quem rola até lá é o Procurar
    $dd = [Math]::Abs(($b.x + $b.w / 2) - ($d.ret.x + $d.ret.w / 2)) + [Math]::Abs(($b.y + $b.h / 2) - ($d.ret.y + $d.ret.h / 2))
    if ($dd -lt $dist) { $dist = $dd; $melhor = $e; $script:pagina = if ($volta) { $pg } else { $null } }
  }
  } }
  return $melhor
}
function Ponto($e, $d) {
  if ($e -and $script:pagina) { $b = RetP $e $script:pagina; if ($b) { return @([int]($b.x + $b.w / 2), [int]($b.y + $b.h / 2)) } }
  $pt = New-Object System.Windows.Point
  if ($e -and $e.TryGetClickablePoint([ref]$pt)) { return @([int]$pt.X, [int]$pt.Y) }
  $b = if ($e) { Ret $e } else { $d.ret }
  return @([int]($b.x + $b.w / 2), [int]($b.y + $b.h / 2))
}
function Janelas {
  $lista = @()
  $h=[NV]::GetTopWindow([IntPtr]::Zero)
  for ($i=0; $i -lt 400 -and $h -ne [IntPtr]::Zero; $i++) {
    $atual=$h; $h=[NV]::GetWindow($atual,2)
    if (-not [NV]::IsWindowVisible($atual) -or ([NV]::GetWindowLong($atual,-20) -band 0x80)) { continue }
    $t=TituloDe $atual
    if (-not $t -or $t -match '^NOVA( |$)|127\.0\.0\.1:47811|^Program Manager$') { continue }
    [uint32]$p=0; [void][NV]::GetWindowThreadProcessId($atual,[ref]$p)
    if ($excl -contains $p) { continue }
    try {
      $pn=(Get-Process -Id $p -ErrorAction Stop).ProcessName
      if ($pn -notmatch '^(ShellExperienceHost|SearchHost|StartMenuExperienceHost|TextInputHost|LockApp)$') {
        $lista += @{ hwnd=[int64]$atual; titulo=$t; programa=$pn }
      }
    } catch {}
  }
  return @{ lista=$lista }
}
function Focar($m) {
  $j = (Janelas).lista | Where-Object { $_.hwnd -eq $m.hwnd -and $_.programa -eq $m.programa -and $_.titulo -eq $m.titulo }
  if (-not $j) { throw 'A janela mudou. Leia novamente.' }
  Frente $j.hwnd
  return @{ feito=$true }
}
# abas do navegador: anda pela moldura da janela e nunca entra na página (Document), que pode ser enorme
function Abas($h) {
  $todos = [System.Windows.Automation.Condition]::TrueCondition; $fila = New-Object System.Collections.Queue; $fila.Enqueue((Raiz $h)); $l = @(); $n = 0
  while ($fila.Count -and $n -lt 900) { $e = $fila.Dequeue(); $n++
    foreach ($f in $e.FindAll([System.Windows.Automation.TreeScope]::Children, $todos)) { $c = $f.Current.ControlType; if ($c -eq $CT::Document) { continue }; if ($c -eq $CT::TabItem) { if ($f.Current.Name) { $l += $f } } else { $fila.Enqueue($f) } } }
  return ,$l
}
function AbaIr($h, $nome) {
  foreach ($a in (Abas $h)) { $t = [string]$a.Current.Name; if ($t -ne $nome -and -not $t.StartsWith($nome + ' - ') -and -not $t.StartsWith($nome + ' – ')) { continue }; $p = $null
    if ($a.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { try { $p.Select(); return @{ feito = $true } } catch {} }
    if ($a.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); return @{ feito = $true } } }
  return @{ feito = $false }
}
function Deslizar($h,$x,$y,$frames=12) {
  $a=Cursor
  $u=$a.x; $v=$a.y; $u0=$u; $v0=$v
  for ($k=1; $k -le $frames; $k++) {
    $c=Cursor
    # o Windows às vezes demora a aplicar o último passo: parado no passo anterior é atraso, não é ele mexendo
    for ($z=0; $z -lt 12 -and ([Math]::Abs($c.x-$u)+[Math]::Abs($c.y-$v)) -gt 24 -and ([Math]::Abs($c.x-$u0)+[Math]::Abs($c.y-$v0)) -le 6; $z++) { [void][NV]::SetCursorPos($u,$v); Start-Sleep -Milliseconds 15; $c=Cursor }
    if ([Math]::Abs($c.x-$u)+[Math]::Abs($c.y-$v) -gt 24) { throw "Mouse interrompido pelo usuário. (esperado $u,$v; estava $($c.x),$($c.y); passo $k)" }
    $u0=$u; $v0=$v
    $f=(1-[Math]::Cos([Math]::PI*$k/$frames))/2
    $u=[int]($a.x+($x-$a.x)*$f); $v=[int]($a.y+($y-$a.y)*$f)
    [void][NV]::SetCursorPos($u,$v); Start-Sleep -Milliseconds 14
  }
  $pt=New-Object NV+PT
  for ($z=0; $z -lt 8; $z++) { [void][NV]::GetCursorPos([ref]$pt); if ([Math]::Abs($pt.X-$x)+[Math]::Abs($pt.Y-$y) -le 3) { break }; if ([Math]::Abs($pt.X-$u0)+[Math]::Abs($pt.Y-$v0) -gt 6) { break }; [void][NV]::SetCursorPos($x,$y); Start-Sleep -Milliseconds 15 }
  # o motivo diz qual das três coisas aconteceu, e com qual programa
  $quem={ param($w) try { [uint32]$q=0; [void][NV]::GetWindowThreadProcessId($w,[ref]$q); (Get-Process -Id $q -ErrorAction Stop).ProcessName } catch { 'outra janela' } }
  if ([Math]::Abs($pt.X-$x)+[Math]::Abs($pt.Y-$y) -gt 3) { throw 'O alvo do clique mudou: o mouse não chegou no lugar.' }
  $fr=[NV]::GetForegroundWindow(); if (-not [NV]::Dele($fr,[IntPtr]$h)) { throw "O alvo do clique mudou: outra janela passou na frente ($(& $quem $fr))." }
  $em=[NV]::WindowFromPoint($pt); if (-not [NV]::Dele($em,[IntPtr]$h)) { throw "O alvo do clique mudou: está coberto por outra janela ($(& $quem $em))." }
}
function Clicar($h, $d, $modo) {
  Frente $h
  $e = Achar $h $d
  if (-not $e -and $d.exigir) { throw 'O elemento não está mais na tela.' }
  $p = Ponto $e $d
  Deslizar $h $p[0] $p[1]
  $dn = 0x02; $up = 0x04; if ($modo -eq 'direito') { $dn = 0x08; $up = 0x10 }
  $vezes = if ($modo -eq 'duplo') { 2 } else { 1 }
  for ($i = 0; $i -lt $vezes; $i++) { [NV]::mouse_event($dn, 0, 0, 0, [UIntPtr]::Zero); [NV]::mouse_event($up, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70 }
  return @{ x = $p[0]; y = $p[1]; achou = [bool]$e }
}
function Tecla($vk, $solta) { [NV]::keybd_event([byte]$vk, 0, $(if ($solta) { 2 } else { 0 }), [UIntPtr]::Zero) }
$VK = @{ ctrl = 0x11; control = 0x11; alt = 0x12; shift = 0x10; win = 0x5B; enter = 0x0D; tab = 0x09; esc = 0x1B; escape = 0x1B; space = 0x20; espaco = 0x20; backspace = 0x08; delete = 0x2E; del = 0x2E; home = 0x24; end = 0x23; pageup = 0x21; pagedown = 0x22; up = 0x26; cima = 0x26; down = 0x28; baixo = 0x28; left = 0x25; esquerda = 0x25; right = 0x27; direita = 0x27 }
function Teclas($h, $combo) {
  Frente $h
  foreach ($c in ($combo -split '\s+')) {
    if (-not $c) { continue }
    if ([NV]::GetForegroundWindow() -ne [IntPtr]$h) { throw 'A janela mudou durante o atalho.' }
    $partes = $c.ToLower() -split '\+'; $vks = @()
    foreach ($k in $partes) {
      if ($VK.ContainsKey($k)) { $vks += $VK[$k] }
      elseif ($k -match '^f([1-9]|1[0-2])$') { $vks += (0x6F + [int]$Matches[1]) }
      elseif ($k.Length -eq 1 -and $k -match '[a-z0-9]') { $vks += [int][char]$k.ToUpper() }
      else { throw "Tecla desconhecida: $k" }
    }
    foreach ($v in $vks) { Tecla $v $false }
    [array]::Reverse($vks); foreach ($v in $vks) { Tecla $v $true }
    Start-Sleep -Milliseconds 80
  }
  return @{ ok = $true }
}
# acha pelo nome mesmo fora da parte visível (rola até ele)
function Procurar($h, $d) {
  $e = Achar $h $d
  if (-not $e -and ($d.nome -or $d.aid)) {
    $tipo = $CLICAVEIS | Where-Object { ($_.ProgrammaticName -replace '^ControlType\.', '') -eq $d.tipo } | Select-Object -First 1
    if ($tipo) {
      $c1 = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $tipo)
      $c2 = if ($d.nome) { New-Object System.Windows.Automation.PropertyCondition($A::NameProperty, [string]$d.nome) } else { New-Object System.Windows.Automation.PropertyCondition($A::AutomationIdProperty, [string]$d.aid) }
      $longe = (Raiz $h).FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.AndCondition($c1, $c2)))
      if ($longe) { try { $longe.GetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView(); Start-Sleep -Milliseconds 350 } catch {}; $e = Achar $h $d }
    }
  }
  $b = if ($e) { Ret $e } else { $null }
  if (-not $b) { return @{ achou = $false } }
  $c = $e.Current
  return @{ achou = $true; item = @{ tipo = (TipoDe $e); nome = ($c.Name -replace '\s+', ' ').Trim(); aid = $c.AutomationId; ativo = $c.IsEnabled; senha = $c.IsPassword; foco = $c.HasKeyboardFocus; valor = (Valor $e); ret = $b } }
}
function Digitar($h, $d, $texto, $enter, $inserir, $colar) {   # colar: há campos (WhatsApp) que aceitam o valor direto e não percebem que mudou
  Frente $h
  $e = Achar $h $d
  if (-not $e) { throw 'O campo não está mais na tela.' }
  if ($e.Current.IsPassword) { throw 'Campo de senha: quem digita é você.' }
  $feito = $false
  if (-not $script:pagina) { try { $e.SetFocus() } catch {} }   # no navegador embutido isso põe a janela solta na frente; lá quem foca é o clique
  if (-not $script:pagina -and -not $inserir -and -not $colar) { try { $vp = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern); if (-not $vp.Current.IsReadOnly) { $vp.SetValue($texto); $feito = $true } } catch {} }
  if (-not $feito) {   # campos que não aceitam escrever direto: clica e cola (e devolve o que estava copiado)
    [void](Clicar $h $d 'simples')
    $antes = $null; try { $antes = Get-Clipboard -Raw } catch {}
    Set-Clipboard -Value $texto; Start-Sleep -Milliseconds 60
    if (-not [NV]::Dele([NV]::GetForegroundWindow(),[IntPtr]$h)) { throw 'A janela mudou durante a digitação.' }
    Tecla 0x11 $false; if ($inserir) { Tecla 0x23 $false; Tecla 0x23 $true } else { Tecla 0x41 $false; Tecla 0x41 $true }; Tecla 0x56 $false; Tecla 0x56 $true; Tecla 0x11 $true   # inserir: no fim do documento, sem apagar o que já está escrito
    Start-Sleep -Milliseconds 150
    if ($antes) { try { Set-Clipboard -Value $antes } catch {} }
  }
  if ($enter) { Start-Sleep -Milliseconds 80; if ([NV]::GetForegroundWindow() -ne [IntPtr]$h) { throw 'A janela mudou.' }; Tecla 0x0D $false; Tecla 0x0D $true }
  return @{ ok = $true; via = $(if ($feito) { 'campo' } else { 'colar' }) }
}
function Cursor { $p = New-Object NV+PT; [void][NV]::GetCursorPos([ref]$p); return @{ x = $p.X; y = $p.Y } }


# Controles locais do Spotify. A captura só vale para a mesma janela e a mesma leitura.
$spVersion=0
function SpGuard($h,$at) {
  if ([NV]::GetForegroundWindow() -ne [IntPtr]$h) { throw 'A janela do Spotify mudou.' }
  [uint32]$owner=0; [void][NV]::GetWindowThreadProcessId([IntPtr]$h,[ref]$owner)
  if ((Get-Process -Id $owner).ProcessName -ne 'Spotify') { throw 'Janela fora do Spotify.' }
  if ($at) {
    $c=Cursor
    if ([Math]::Abs($c.x-$at.x)+[Math]::Abs($c.y-$at.y) -gt 14) { throw 'Você moveu o mouse.' }   # um esbarrão de poucos pixels não conta
    foreach($key in 1,2,16,17,18,91,92) { if ([NV]::GetAsyncKeyState($key) -lt 0) { throw 'Mouse ou teclado em uso.' } }
  }
}
function SpRead($h) {
  SpGuard $h $null
  $script:spVersion++
  $script:spCache=New-Object System.Collections.ArrayList
  $items=New-Object System.Collections.ArrayList
  $root=Raiz $h
  $types=@($CT::Button,$CT::SplitButton,$CT::MenuItem,$CT::ListItem,$CT::Edit,$CT::ComboBox,$CT::Text,$CT::Hyperlink,$CT::Header)
  foreach($e in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,(Cond $types))) {
    try {
      $c=$e.Current; $b=Ret $e
      if (!$b -or !$c.IsEnabled -or $c.IsPassword) {continue}
      $kind=TipoDe $e
      $val=if ($kind -match '^(Edit|ComboBox|Hyperlink)$') {Valor $e} else {''}
      $item=@{n=$items.Count;version=$spVersion;tipo=$kind;nome=($c.Name -replace '\s+',' ').Trim();valor=$val;ret=$b}
      [void]$spCache.Add(@{control=$e;item=$item;h=$h})
      [void]$items.Add($item)
    } catch {}
  }
  SpGuard $h $null
  return @{items=@($items);mouse=(Cursor)}
}
function SpAct($m) {
  $h=$m.hwnd
  SpGuard $h $m.at
  if($m.version -ne $spVersion -or $m.n -lt 0 -or $m.n -ge $spCache.Count) {throw 'Alvo expirado.'}
  $entry=$spCache[$m.n]; $e=$entry.control; $t=$entry.item
  $c=$e.Current; $b=Ret $e
  if ($entry.h -ne $h -or !$b -or $c.IsOffscreen -or !$c.IsEnabled -or $c.IsPassword) {throw 'Alvo indisponível.'}
  if ($m.cmd -eq 'sp_type') {
    if ($t.tipo -notin @('Edit','ComboBox')) {throw 'Campo de texto sem foco.'}
    for ($k=0; $k -lt 14 -and !$e.Current.HasKeyboardFocus; $k++) { if ($k -eq 6) { try { $e.SetFocus() } catch {} }; Start-Sleep -Milliseconds 90 }   # o foco demora um pouco para aparecer
    if (!$e.Current.HasKeyboardFocus) {throw 'Campo de texto sem foco.'}
    if (!$m.text -or $m.text.Length -gt 100 -or $m.text -match '[\x00-\x1f\x7f]') {throw 'Texto inválido.'}
    SpGuard $h $m.at
    Tecla 0x11 $false; Tecla 0x41 $false; Tecla 0x41 $true; Tecla 0x11 $true
    Start-Sleep -Milliseconds 70
    foreach ($ch in $m.text.ToCharArray()) {
      if ([NV]::GetForegroundWindow() -ne [IntPtr]$h -or !$e.Current.HasKeyboardFocus -or $e.Current.IsPassword -or [NV]::GetAsyncKeyState(17) -lt 0) {throw 'Campo de texto interrompido.'}
      $pos=Cursor
      if ([Math]::Abs($pos.x-$m.at.x)+[Math]::Abs($pos.y-$m.at.y) -gt 14) {throw 'Você moveu o mouse.'}
      if (![NV]::TypeChar($ch)) {throw 'O campo não recebeu o texto.'}
      Start-Sleep -Milliseconds 24
    }
    return @{ok=$true}
  }
  if (($c.Name -replace '\s+',' ').Trim() -ne $t.nome -or [Math]::Abs($b.x-$t.ret.x)+[Math]::Abs($b.y-$t.ret.y) -gt 8) {throw 'O alvo mudou de posição.'}
  if ($m.cmd -eq 'sp_move') {
    $x=[int]($b.x+$b.w/2);$y=[int]($b.y+$b.h/2)
    Deslizar $h $x $y 20
    return Cursor
  }
  $pt=New-Object NV+PT; [void][NV]::GetCursorPos([ref]$pt)
  if ([NV]::GetAncestor([NV]::WindowFromPoint($pt),2) -ne [IntPtr]$h -or !$c.BoundingRectangle.Contains([double]$pt.X,[double]$pt.Y)) {throw 'O alvo está coberto.'}
  # No Chromium (Spotify) a primeira resposta de "o que está neste ponto" costuma vir errada e as seguintes certas: pergunta mais de uma vez.
  $ok=$false; $hit=$null
  for ($q=0; $q -lt 8 -and -not $ok; $q++) {
    if ($q) { Start-Sleep -Milliseconds 70 }
    try {
      $hit=$A::FromPoint([System.Windows.Point]::new([double]$pt.X,[double]$pt.Y)); $x=$hit
      for ($k=0; $k -lt 14 -and $x; $k++) {
        if ([System.Windows.Automation.Automation]::Compare($x,$e)) { $ok=$true; break }
        $x=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($x)
      }
    } catch {}
  }
  # Continua sem bater: só recusa se por cima houver OUTRO controle clicável. Moldura, texto ou a página inteira não impedem.
  if (-not $ok -and $hit) {
    $tipoHit=''; $nomeHit=''; $r=$null
    try { $tipoHit=TipoDe $hit; $nomeHit=($hit.Current.Name -replace '\s+',' ').Trim(); $r=$hit.Current.BoundingRectangle } catch {}
    $cobre=$r -and $r.Contains($c.BoundingRectangle)
    if ($tipoHit -match '^(Button|SplitButton|MenuItem|Hyperlink|Edit|ComboBox|CheckBox|TabItem|ListItem)$' -and -not $cobre -and $nomeHit -ne $t.nome) { throw "O alvo do clique mudou.|$tipoHit $nomeHit" }
  }
  SpGuard $h $m.at
  [NV]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [NV]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
  return @{ok=$true}
}
while ($true) {
  $l = [Console]::In.ReadLine(); if ($l -eq $null) { break }
  $m = $null; $o = $null
  try {
    $m = $l | ConvertFrom-Json
    $r = switch ($m.cmd) {
      'sp_wheel' {
        SpGuard $m.hwnd $m.at
        $pt=New-Object NV+PT; [void][NV]::GetCursorPos([ref]$pt)
        if ([NV]::GetAncestor([NV]::WindowFromPoint($pt),2) -ne [IntPtr]$m.hwnd) { throw 'O mouse não está sobre a janela do Spotify.' }
        $giro=[Math]::Max(-1200,[Math]::Min(1200,[int]$m.delta))
        [NV]::mouse_event(0x0800,0,0,[BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$giro),0),[UIntPtr]::Zero)
        @{ok=$true}
      }
      'sp_hover' {   # leva o mouse para o meio da página, para a rodinha rolar o lugar certo
        SpGuard $m.hwnd $m.at
        $w=Ret (Raiz $m.hwnd)
        Deslizar $m.hwnd ([int]($w.x+$w.w*0.45)) ([int]($w.y+$w.h*0.58)) 14
        Cursor
      }
      'sp_read' { SpRead $m.hwnd }
      'sp_move' { SpAct $m }
      'sp_click' { SpAct $m }
      'sp_type' { SpAct $m }
      'alvo' { Alvo }
      'alvo_frente' { Alvo $true }
      'elementos' { Elementos $m.hwnd $m.max }
      'elementos_destaque' { Elementos $m.hwnd $m.max $true $(if ($m.textos) { [int]$m.textos } else { 80 }) ([bool]$m.web) }
      'clicar' { Clicar $m.hwnd $m.d $m.modo }
      'digitar' { Digitar $m.hwnd $m.d ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($m.b64))) $m.enter $m.inserir $m.colar }
      'procurar' { Procurar $m.hwnd $m.d }
      'teclas' { Teclas $m.hwnd $m.teclas }
      'cursor' { Cursor }
      'janelas' { Janelas }
      'abas' { @{ abas = @((Abas $m.hwnd) | ForEach-Object { $_.Current.Name }) } }
      'aba_ir' { AbaIr $m.hwnd $m.nome }
      'focar' { Focar $m }
      'ping' { @{ ok = $true } }
      default { throw "Comando desconhecido: $($m.cmd)" }
    }
    $o = @{ id = $m.id; ok = $true; r = $r }
  } catch { $o = @{ id = $(if ($m) { $m.id } else { 0 }); ok = $false; erro = $_.Exception.Message } }
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 8)); [Console]::Out.Flush()
}
`;

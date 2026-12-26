// Script PowerShell do gravador do "aprende isso". Roda só enquanto o Gustavo está ensinando e escreve um evento por linha (JSON).
// O que ele vê: cliques (qual botão ou campo, pela Automação de Interface do Windows), o texto final dos campos e teclas de comando
// (Enter, Esc, Ctrl+S…). O que ele NÃO vê, de propósito: letras digitadas soltas e qualquer coisa de campo de senha.
// Uma linha qualquer na entrada encerra.
module.exports = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
Add-Type @"
using System; using System.Collections.Concurrent; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public class Grav {
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out PT p);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint m);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public struct PT { public int X; public int Y; }
  public class Ev { public string tipo; public string teclas; public int x; public int y; public long h; public long t; }
  public static ConcurrentQueue<Ev> Fila = new ConcurrentQueue<Ev>();
  public static volatile bool Fim;
  static bool Baixa(int k) { return (GetAsyncKeyState(k) & 0x8000) != 0; }
  public static long Agora() { return DateTime.UtcNow.Ticks / 10000; }
  public static void Iniciar() {
    Thread a = new Thread(Laco); a.IsBackground = true; a.Priority = ThreadPriority.AboveNormal; a.Start();
    Thread b = new Thread(delegate() { try { Console.In.ReadLine(); } catch {} Fim = true; }); b.IsBackground = true; b.Start();
  }
  static void Por(string tipo, string teclas) {
    PT p; GetCursorPos(out p); Ev e = new Ev(); e.tipo = tipo; e.teclas = teclas; e.x = p.X; e.y = p.Y; e.t = Agora();
    e.h = (tipo == "clique" || tipo == "direito") ? GetAncestor(WindowFromPoint(p), 2).ToInt64() : GetForegroundWindow().ToInt64();
    Fila.Enqueue(e);
  }
  static void Laco() {
    int[] vk = { 0x0D, 0x1B, 0x2E, 0x21, 0x22, 0x74, 0x71 };
    string[] nome = { "enter", "esc", "delete", "pageup", "pagedown", "f5", "f2" };
    bool esq = false, dir = false; bool[] antes = new bool[vk.Length]; bool[] letra = new bool[256];
    GetAsyncKeyState(1); GetAsyncKeyState(2); foreach (int k in vk) GetAsyncKeyState(k);
    while (!Fim) {
      short s = GetAsyncKeyState(1); bool d = (s & 0x8000) != 0; if (!esq && (d || (s & 1) != 0)) Por("clique", ""); esq = d;
      s = GetAsyncKeyState(2); d = (s & 0x8000) != 0; if (!dir && (d || (s & 1) != 0)) Por("direito", ""); dir = d;
      bool ctrl = Baixa(0x11), alt = Baixa(0x12), shift = Baixa(0x10);
      for (int i = 0; i < vk.Length; i++) {
        s = GetAsyncKeyState(vk[i]); d = (s & 0x8000) != 0;
        if (!antes[i] && (d || (s & 1) != 0)) Por("tecla", (ctrl ? "ctrl+" : "") + (alt ? "alt+" : "") + (shift && (ctrl || alt) ? "shift+" : "") + nome[i]);
        antes[i] = d;
      }
      // letras e números só são olhados com Ctrl ou Alt apertado: é atalho, não texto
      if (ctrl != alt) {
        for (int k = 0x30; k <= 0x5A; k++) { if (k > 0x39 && k < 0x41) continue; d = Baixa(k); if (d && !letra[k]) Por("tecla", (ctrl ? "ctrl+" : "alt+") + (shift ? "shift+" : "") + ((char)k).ToString().ToLower()); letra[k] = d; }
      } else Array.Clear(letra, 0, 256);
      Thread.Sleep(5);
    }
  }
}
"@
[void][Grav]::SetProcessDPIAware()
$A = [System.Windows.Automation.AutomationElement]
$NAV = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$excl = @(__PIDS__)
$ACAO = '^(Button|SplitButton|Edit|ComboBox|CheckBox|RadioButton|MenuItem|TabItem|ListItem|Hyperlink|TreeItem|DataItem|Slider|Spinner)$'
$EDITOR = '^(notepad|wordpad|winword|soffice|soffice\.bin)$'
function Sai($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 6)); [Console]::Out.Flush() }
$jan = @{}
function Janela($h) {
  $k = [string]$h
  $sb = New-Object System.Text.StringBuilder 512; [void][Grav]::GetWindowText([IntPtr]$h, $sb, 512); $titulo = $sb.ToString()
  if (-not $jan.ContainsKey($k)) {
    $sb = New-Object System.Text.StringBuilder 256; [void][Grav]::GetClassName([IntPtr]$h, $sb, 256); $classe = $sb.ToString()
    [uint32]$p = 0; [void][Grav]::GetWindowThreadProcessId([IntPtr]$h, [ref]$p)
    $prog = ''; $cam = ''; $desc = ''
    try { $pr = Get-Process -Id $p -ErrorAction Stop; $prog = $pr.ProcessName; $cam = [string]$pr.Path; $desc = [string]$pr.MainModule.FileVersionInfo.FileDescription } catch {}
    $fora = ($excl -contains [int]$p) -or ($classe -match '^(Shell_TrayWnd|Shell_SecondaryTrayWnd|Progman|WorkerW|NotifyIconOverflowWindow|TopLevelWindowForOverflowXamlIsland)$') -or ($prog -match '^(ShellExperienceHost|SearchHost|SearchApp|StartMenuExperienceHost|TextInputHost|LockApp)$')
    $jan[$k] = @{ programa = $prog; caminho = $cam; descricao = $desc; fora = $fora }
  }
  $i = $jan[$k]
  # a própria NOVA (o cérebro abre no Edge) não faz parte da tarefa
  return @{ hwnd = [int64]$h; titulo = $titulo; programa = $i.programa; caminho = $i.caminho; descricao = $i.descricao; fora = ($i.fora -or $titulo -match '^NOVA( |$)|127\.0\.0\.1:47811') }
}
function Tipo($e) { return ($e.Current.ControlType.ProgrammaticName -replace '^ControlType\.', '') }
function Info($e, $h) {
  $c = $e.Current; $b = $c.BoundingRectangle
  if ($b.IsEmpty -or [double]::IsInfinity($b.Width)) { return $null }
  return @{ tipo = (Tipo $e); nome = ([string]$c.Name -replace '\s+', ' ').Trim(); aid = [string]$c.AutomationId; senha = [bool]$c.IsPassword; ret = @{ x = [int]$b.X; y = [int]$b.Y; w = [int]$b.Width; h = [int]$b.Height } }
}
# do ponto até o botão, campo ou item que está ali (o texto dentro do botão não interessa)
function Elem($x, $y) {
  $e = $null; try { $e = $A::FromPoint([System.Windows.Point]::new([double]$x, [double]$y)) } catch { return $null }
  $melhor = $null
  for ($k = 0; $k -lt 8 -and $e; $k++) {
    try {
      $t = Tipo $e
      if ($t -match '^(Window|Pane)$' -and $k -gt 2) { break }
      if ($t -match $ACAO) { $i = Info $e 0; if ($i) { if ($i.nome -or $i.aid) { return $i }; if (-not $melhor) { $melhor = $i } } }
      $e = $NAV.GetParent($e)
    } catch { break }
  }
  return $melhor
}
function ValorDe($e, $tipo, $prog) {
  if ($e.Current.IsPassword) { return $null }
  if ($tipo -eq 'Document') {
    if ($prog -notmatch $EDITOR) { return $null }
    try { return [string]$e.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(2000) } catch { return $null }
  }
  try { $v = [string]$e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value; return $v.Substring(0, [Math]::Min(2000, $v.Length)) } catch { return $null }
}
function Moldura($h) { try { $b = $A::FromHandle([IntPtr]$h).Current.BoundingRectangle; if ($b.IsEmpty) { return $null }; return @{ x = [int]$b.X; y = [int]$b.Y; w = [int]$b.Width; h = [int]$b.Height } } catch { return $null } }
$campo = $null
# o campo mudou de valor desde que recebeu o foco: manda o texto final, uma vez
function Texto($enter = $false) {
  if (-not $script:campo) { return }
  $c = $script:campo
  if ($c.senha) { if (-not $c.avisou) { $c.avisou = $true; Sai @{ ev = 'senha'; janela = $c.janela; alvo = $c.info; moldura = $c.moldura } }; return }
  if (-not $c.fechado) {
    try { $v = ValorDe $c.el $c.tipo $c.janela.programa; if ($v -ne $null -and -not ($enter -and $v -eq '')) { $c.ult = $v } } catch {}   # o Enter pode ter limpado o campo antes da leitura
  }
  if ($c.ult -cne $c.ini) { Sai @{ ev = 'texto'; janela = $c.janela; alvo = $c.info; moldura = $c.moldura; antes = $c.ini; texto = $c.ult }; $c.ini = $c.ult }
  if ($enter) { $c.fechado = $true }   # o que o programa puser no campo depois do Enter não foi ele quem escreveu
}
function Foco {
  try {
    $f = $A::FocusedElement; if (-not $f) { return }
    $t = Tipo $f; $h = [Grav]::GetForegroundWindow(); $j = Janela $h
    $serve = -not $j.fora -and ($t -match '^(Edit|ComboBox)$' -or ($t -eq 'Document' -and $j.programa -match $EDITOR))
    if (-not $serve) { if ($script:campo) { Texto; $script:campo = $null }; return }
    $id = ($f.GetRuntimeId() -join '.')
    if ($script:campo -and $script:campo.id -eq $id) {
      if (-not $script:campo.senha) {
        $v = ValorDe $f $t $j.programa
        if ($v -ne $null) {
          if ($script:campo.fechado) { if ($v -ceq $script:campo.ini) { return }; $script:campo.fechado = $false; if ($v -eq '') { $script:campo.ini = '' } }
          $script:campo.ult = $v
        }
      }
      return
    }
    Texto
    $i = Info $f $h; if (-not $i) { return }
    $v = if ($i.senha) { '' } else { ValorDe $f $t $j.programa }
    $script:campo = @{ id = $id; el = $f; tipo = $t; info = $i; janela = $j; moldura = (Moldura $j.hwnd); senha = $i.senha; ini = [string]$v; ult = [string]$v; avisou = $false; fechado = $false }
  } catch {}
}
# lista do que dá para clicar na janela da frente, sempre de ANTES do clique: o botão que some ao ser clicado ainda está nela
$cs = [System.Windows.Automation.Condition[]]@(@('Button', 'SplitButton', 'Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'MenuItem', 'TabItem', 'ListItem', 'Hyperlink', 'TreeItem', 'DataItem') | ForEach-Object { New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::$_) })
$ou = New-Object System.Windows.Automation.OrCondition -ArgumentList (,$cs)
$condLista = New-Object System.Windows.Automation.AndCondition($ou, (New-Object System.Windows.Automation.PropertyCondition($A::IsOffscreenProperty, $false)))
$guarda = New-Object System.Windows.Automation.CacheRequest
foreach ($pp in @($A::NameProperty, $A::AutomationIdProperty, $A::ControlTypeProperty, $A::BoundingRectangleProperty, $A::IsPasswordProperty)) { $guarda.Add($pp) }
$guarda.AutomationElementMode = [System.Windows.Automation.AutomationElementMode]::None
$lista = $null; $listaAntes = $null
function Listar($h) {
  $t0 = [Grav]::Agora(); $l = $null
  try { $raiz = $A::FromHandle([IntPtr]$h); $uso = $guarda.Activate(); try { $l = $raiz.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condLista) } finally { $uso.Dispose() } } catch {}
  $t1 = [Grav]::Agora(); $script:listaAntes = $script:lista; $script:lista = @{ h = [int64]$h; fim = $t1; ms = ($t1 - $t0); l = $l }
}
function DaLista($e) {
  foreach ($g in @($script:lista, $script:listaAntes)) {
    if (-not $g -or -not $g.l -or $g.h -ne $e.h -or $g.fim -gt $e.t -or ($e.t - $g.fim) -gt 3000) { continue }
    $m = $null; $area = [double]::MaxValue
    foreach ($x in $g.l) {
      $c = $x.Cached; $b = $c.BoundingRectangle
      if ($b.IsEmpty -or -not $b.Contains([double]$e.x, [double]$e.y) -or -not ($c.Name -or $c.AutomationId)) { continue }
      $a2 = $b.Width * $b.Height; if ($a2 -lt $area) { $area = $a2; $m = $c }
    }
    if ($m) { $b = $m.BoundingRectangle; return @{ tipo = ($m.ControlType.ProgrammaticName -replace '^ControlType\.', ''); nome = ([string]$m.Name -replace '\s+', ' ').Trim(); aid = [string]$m.AutomationId; senha = [bool]$m.IsPassword; ret = @{ x = [int]$b.X; y = [int]$b.Y; w = [int]$b.Width; h = [int]$b.Height } } }
    return $null
  }
  return $null
}
$ultClique = [int64]0
$passou = New-Object System.Collections.ArrayList
$pt = New-Object Grav+PT; $px = -9999; $py = -9999; $vezes = 0; $tHover = 0; $tFoco = 0; $frente = [int64]0; $candidata = [int64]0; $tCand = 0
[Grav]::Iniciar()
Sai @{ ev = 'pronto' }
while ($true) {
  $fim = [Grav]::Fim
  $n = [Grav]::Agora()
  # janela da frente (só quando para de mudar)
  $h = [Grav]::GetForegroundWindow().ToInt64()
  if ($h -ne $candidata) { $candidata = $h; $tCand = $n }
  if ($h -ne 0 -and $h -ne $frente -and ($n - $tCand) -gt 180) { try {
    $j = Janela $h
    if (-not $j.fora -and $j.titulo) { Texto; $script:campo = $null; $frente = $h; Sai @{ ev = 'janela'; janela = $j; t = $n } }
  } catch {} }
  # o que está embaixo do mouse, antes do clique (depois o menu já fechou). Pergunta mais de uma vez: o Chromium erra na primeira.
  [void][Grav]::GetCursorPos([ref]$pt)
  if ($pt.X -ne $px -or $pt.Y -ne $py) { $px = $pt.X; $py = $pt.Y; $vezes = 0 }
  if (($vezes -lt 4 -and ($n - $tHover) -gt 45) -or ($n - $tHover) -gt 450) {   # parado também: a tela pode mudar embaixo do mouse
    $i = Elem $px $py; $vezes++; $tHover = [Grav]::Agora()
    if ($i) { [void]$passou.Add(@{ t = $tHover; i = $i }); while ($passou.Count -gt 14) { $passou.RemoveAt(0) } }
  }
  $e = $null
  while ([Grav]::Fila.TryDequeue([ref]$e)) { try {
    $j = Janela $e.h
    if ($j.fora) { continue }
    if ($e.tipo -eq 'tecla') {
      Texto ($e.teclas -match '(^|\+)enter$')
      Sai @{ ev = 'tecla'; teclas = $e.teclas; janela = $j; emCampo = [bool]$script:campo; t = $e.t }
      continue
    }
    Texto
    $achado = $null
    for ($k = $passou.Count - 1; $k -ge 0 -and -not $achado; $k--) { $q = $passou[$k]; $r = $q.i.ret; if ($q.t -le ($e.t + 30) -and $e.x -ge $r.x -and $e.x -le ($r.x + $r.w) -and $e.y -ge $r.y -and $e.y -le ($r.y + $r.h)) { $achado = $q.i } }
    $ultClique = $e.t
    if (-not $achado) { try { $achado = DaLista $e } catch {} }
    for ($k = 0; $k -lt 3 -and -not $achado; $k++) { if ($k) { Start-Sleep -Milliseconds 45 }; $achado = Elem $e.x $e.y }
    # ainda não respondeu o que está ali: o clique acabou de dar o foco a alguém; se o ponto está dentro dele, é ele
    if (-not $achado) { try { $f = $A::FocusedElement; $i = Info $f 0; $r = $i.ret; if ($i.tipo -match $ACAO -and $e.x -ge $r.x -and $e.x -le ($r.x + $r.w) -and $e.y -ge $r.y -and $e.y -le ($r.y + $r.h)) { $achado = $i } } catch {} }
    Sai @{ ev = 'clique'; botao = $(if ($e.tipo -eq 'direito') { 'direito' } else { 'esquerdo' }); x = $e.x; y = $e.y; t = $e.t; janela = $j; moldura = (Moldura $e.h); alvo = $achado }
    $lista = $null; $listaAntes = $null   # a tela pode ter mudado: a próxima lista é nova
  } catch {} }   # uma janela que fechou no meio não derruba a gravação
  if (($n - $tFoco) -gt $(if ($script:campo) { 60 } else { 130 })) { Foco; $tFoco = [Grav]::Agora() }   # depois da fila: o texto antes do Enter já foi lido
  if ([Grav]::Fila.IsEmpty -and ($n - $ultClique) -gt 200) {
    $h = [Grav]::GetForegroundWindow().ToInt64()
    # janela pesada (lista demorada): refaz menos vezes
    if ($h -ne 0 -and (-not $lista -or $lista.h -ne $h -or ([Grav]::Agora() - $lista.fim) -gt [Math]::Max(800, $lista.ms * 6))) { try { if (-not (Janela $h).fora) { Listar $h } } catch {} }
  }
  if ($fim) { Foco; Texto; Sai @{ ev = 'fim' }; break }
  Start-Sleep -Milliseconds 12
}
`;

<# NOVA Tecnico: o programinha que roda no computador que precisa de ajuda (src/tecnico.js e quem fala com ele).
   Janela sempre visivel, codigo de conexao novo a cada vez, tudo cifrado, nada fica instalado. So conversa com a NOVA de quem digitou o codigo.
   Comando de investigacao passa pela conferencia SoLe (arvore do proprio PowerShell): se mudar qualquer coisa, e recusado aqui. #>
param([string]$Admin = '', [string]$Voltar = '', [string]$Codigo = '', [int]$Pai = 0, [switch]$SemJanela)
$ENDERECOS = @()   #ENDERECOS#
$LOJA_NOME = ''   #NOME#
# aberto por outro PowerShell, herdaria os modulos dele e perderia comandos basicos
if ($PSVersionTable.PSVersion.Major -lt 6 -and $env:OS -eq 'Windows_NT') { $env:PSModulePath = "$env:ProgramFiles\WindowsPowerShell\Modules;$env:SystemRoot\system32\WindowsPowerShell\v1.0\Modules;" + [Environment]::GetEnvironmentVariable('PSModulePath', 'Machine') }

$NUCLEO = {
  $ErrorActionPreference = 'Stop'
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

  # ---------- so leitura? ('' = sim; senao, o motivo) ----------
  function SoLe([string]$txt) {
    $tk = $null; $er = $null; $a = [Management.Automation.Language.Parser]::ParseInput($txt, [ref]$tk, [ref]$er)
    if ($er -and $er.Count) { return 'o comando tem erro de escrita: ' + $er[0].Message }
    if ($txt -match '(?i)(DefaultPassword|Login Data|\\\.ssh|id_rsa|key\s*=\s*clear|ProtectedData|\\Vault|Credential|\\config\\(SAM|SECURITY)|HKLM:?\\(SAM|SECURITY)|wallet|cookies|\bcmdkey\b)') { return 'mexe com senha ou dado particular' }
    $exe = @{ 'ipconfig' = '^(/all)?$'; 'systeminfo' = '^$'; 'driverquery' = '^(/v|/si|/fo \w+|/nh| )*$'; 'tasklist' = '^[\w/ .":-]*$'; 'netstat' = '^[-\w ]*$'; 'hostname' = '^$'; 'whoami' = '^(/groups|/priv)?$'; 'ping' = '^(-n \d{1,2} |-4 |-w \d{1,5} )*[\w.-]{1,90}( -n \d{1,2}| -4| -w \d{1,5})*$'
      'tracert' = '^(-d |-h \d{1,2} )*[\w.-]{1,90}$'; 'nslookup' = '^[\w.-]{1,90}( [\w.-]{1,60})?$'; 'arp' = '^-a$'; 'route' = '^print( -4)?$'; 'pnputil' = '^/enum-(drivers|devices|interfaces|classes)\b[\w /{}-]*$'; 'sc.exe' = '^(query|queryex|qc|qfailure|qdescription)( [\w .$=-]+)?$'
      'reg' = '^query\s'; 'dism' = '^/online (/english )?/(get-[\w:]+|cleanup-image /checkhealth)[\w /:]*$'; 'powercfg' = '^/(l|list|q|query|a|getactivescheme|requests|lastwake)$'; 'wevtutil' = '^(qe|gl|el|gli)\b'; 'netsh' = '^[\w ]*\bshow\b[\w ="-]*$'; 'schtasks' = '^/query\b[\w /\\":.-]*$'
      'winget' = '^(search|show|list|--version|-v)\b[^<>|&;]*$'; 'sfc' = '^/verifyonly$'; 'chkdsk' = '^[A-Za-z]:$'; 'gpresult' = '^/r$'; 'manage-bde' = '^-status( [A-Za-z]:)?$'; 'nvidia-smi' = '^[\w=, -]*$'; 'bcdedit' = '^(/enum( \w+)?)?$'; 'fsutil' = '^(dirty query [A-Za-z]:|fsinfo [\w: ]+)$'; 'where.exe' = '^[\w .*-]+$' }
    $metodos = 'ToString', 'Trim', 'TrimStart', 'TrimEnd', 'Split', 'Substring', 'StartsWith', 'EndsWith', 'Contains', 'ToLower', 'ToUpper', 'PadLeft', 'PadRight', 'IndexOf', 'AddDays', 'AddHours', 'AddMinutes'
    $estaticos = @{ 'math' = '^(Round|Floor|Ceiling|Min|Max|Abs)$'; 'regex' = '^(Match|Matches|IsMatch|Split|Escape)$'; 'string' = '^(Join|Format|IsNullOrEmpty|IsNullOrWhiteSpace)$'; 'datetime' = '^(Parse|ParseExact|FromFileTime)$'; 'timespan' = '^From\w+$'; 'version' = '^Parse$'; 'management.managementdatetimeconverter' = '^ToDateTime$'; 'system.management.managementdatetimeconverter' = '^ToDateTime$' }
    foreach ($n in $a.FindAll({ $true }, $true)) {
      $t = $n.GetType().Name
      if ($t -in 'FunctionDefinitionAst', 'TypeDefinitionAst', 'UsingStatementAst', 'ConfigurationDefinitionAst', 'DynamicKeywordStatementAst', 'FunctionMemberAst') { return 'define funcao ou tipo' }
      if ($t -eq 'FileRedirectionAst' -and $n.Location.Extent.Text -ne '$null') { return 'grava em arquivo' }
      if ($t -eq 'VariableExpressionAst' -and $n.Splatted) { return 'usa parametros escondidos' }
      if ($t -eq 'AssignmentStatementAst') {
        $e = $n.Left; while ($e.GetType().Name -in 'ConvertExpressionAst', 'AttributedExpressionAst') { $e = $e.Child }
        $vs = if ($e.GetType().Name -eq 'ArrayLiteralAst') { $e.Elements } else { @($e) }
        foreach ($v in $vs) { if ($v.GetType().Name -ne 'VariableExpressionAst' -or $v.VariablePath.IsDriveQualified) { return 'muda ' + $v.Extent.Text } }
      }
      if ($t -eq 'UnaryExpressionAst' -and "$($n.TokenKind)" -match 'PlusPlus|MinusMinus' -and $n.Child.GetType().Name -ne 'VariableExpressionAst') { return 'muda ' + $n.Extent.Text }
      if ($t -eq 'InvokeMemberExpressionAst') {
        if ($n.Member.GetType().Name -ne 'StringConstantExpressionAst') { return 'chama um metodo escondido' }
        $m = $n.Member.Value
        if ($n.Static) { $tp = ''; if ($n.Expression.GetType().Name -eq 'TypeExpressionAst') { $tp = $n.Expression.TypeName.FullName.ToLower() }; if (-not $estaticos.ContainsKey($tp) -or $m -notmatch $estaticos[$tp]) { return "usa [$tp]::$m" } }
        elseif ($metodos -notcontains $m) { return "usa .$m()" }
      }
      if ($t -eq 'CommandAst') {
        if ("$($n.InvocationOperator)" -ne 'Unknown') { return 'executa um programa com & ou .' }
        $c = $n.GetCommandName(); if (-not $c) { return 'executa um comando escondido' }
        $resto = @($n.CommandElements | Select-Object -Skip 1); $b = $c.ToLower() -replace '\.exe$', ''
        $al = @{ '?' = 'Where-Object'; 'where' = 'Where-Object'; '%' = 'ForEach-Object'; 'foreach' = 'ForEach-Object'; 'select' = 'Select-Object'; 'sort' = 'Sort-Object'; 'gci' = 'Get-ChildItem'; 'dir' = 'Get-ChildItem'; 'ls' = 'Get-ChildItem'; 'gi' = 'Get-Item'; 'gp' = 'Get-ItemProperty'; 'gps' = 'Get-Process'; 'ps' = 'Get-Process'; 'gsv' = 'Get-Service'; 'gcim' = 'Get-CimInstance'; 'gwmi' = 'Get-WmiObject'; 'ft' = 'Format-Table'; 'fl' = 'Format-List'; 'group' = 'Group-Object'; 'measure' = 'Measure-Object'; 'echo' = 'Write-Output'; 'gc' = 'Get-Content'; 'cat' = 'Get-Content'; 'type' = 'Get-Content' }
        if ($c -ne 'where.exe' -and $al.ContainsKey($b)) { $c = $al[$b] }
        $chave = if ($c -in 'sc.exe', 'where.exe') { $c } else { $b }
        if ($exe.ContainsKey($chave)) {
          foreach ($x in $resto) { if ($x.GetType().Name -notin 'StringConstantExpressionAst', 'CommandParameterAst', 'ConstantExpressionAst') { return "passa um valor variavel para $c" } }
          $j = (($resto | ForEach-Object { $_.Extent.Text }) -join ' ').Trim(); if ($j -notmatch ('(?i)' + $exe[$chave])) { return "$c $j nao e so leitura" }; continue
        }
        if ($c -eq 'Start-Sleep') { if (($resto | ForEach-Object { $_.Extent.Text }) -join ' ' -notmatch '^(-s(econds)? )?(\d{1,2}|1[01]\d|120)$') { return 'espera tempo demais (ate 120 segundos)' }; continue }
        if ($c -notmatch '^(?i)(Get|Test|Select|Where|Sort|Group|Measure|Format|Compare|Resolve|ConvertTo|ConvertFrom|Find)-\w+$|^(?i)(Medir-Som|Ver-Saidas-Som|Ouvir-Som|Ver-Drivers|Procurar-Atualizacao|Achar-Impressora|Ver-Quedas|Out-String|Out-Null|Write-Output|Write-Host|Join-Path|Split-Path|ForEach-Object)$') { return "$c pode mudar o computador" }
        if ($c -match '^(?i)(Get-(Credential|Clipboard|Secret\w*|Random)|ConvertFrom-SecureString|ConvertTo-SecureString|Find-(Module|Script|Package))$') { return "$c nao e permitido na investigacao" }
        if ($c -match '^(?i)ForEach-Object$') { foreach ($x in $resto) { if ($x.GetType().Name -eq 'CommandParameterAst') { if ($x.ParameterName -notmatch '^(?i)(Process|Begin|End)$') { return 'chama um metodo pelo ForEach-Object' } } elseif ($x.GetType().Name -ne 'ScriptBlockExpressionAst') { return 'chama um metodo pelo ForEach-Object' } } }
        foreach ($x in $resto) { if ($x.GetType().Name -eq 'CommandParameterAst' -and $x.ParameterName -match '^(?i)(ComputerName|CimSession|Session|Cn|OutFile)$' -and $c -notmatch '^(?i)Test-(Net)?Connection$') { return 'fala com outro computador' } }
        if ($c -match '^(?i)(Test-(Net)?Connection|Resolve-DnsName|Test-WSMan)$') { foreach ($x in $resto) { if ($x.GetType().Name -notin 'StringConstantExpressionAst', 'CommandParameterAst', 'ConstantExpressionAst') { return 'manda um valor variavel pela rede' } } }
        if ($c -match '^(?i)(Get-Content|Select-String)$') { $ok = $false; foreach ($x in $resto) { if ($x.GetType().Name -match '^(StringConstant|ExpandableString)ExpressionAst$' -and $x.Value -match '(?i)\.(log|txt|ini|inf|cfg|config|xml|csv|json|dmp)$') { $ok = $true } }; if ($c -match '^(?i)Get-Content$' -and -not $ok) { return 'so posso abrir arquivos de registro e configuracao, pelo nome' } }
      }
    }
    return ''
  }

  # ---------- conversa cifrada com a NOVA ----------
  $enc = New-Object Text.UTF8Encoding $false
  function Chaves([string]$cod, [string]$sid) { $k = New-Object Security.Cryptography.Rfc2898DeriveBytes(($enc.GetBytes(($cod.ToUpper() -replace '[^A-Z0-9]', ''))), ($enc.GetBytes('nova-tecnico-v1' + $sid)), 100000); , $k.GetBytes(64) }
  function Sela([byte[]]$k, [string]$rumo, [string]$txt) {
    $a = [Security.Cryptography.Aes]::Create(); $a.Key = [byte[]]$k[0..31]; $a.GenerateIV(); $e = $a.CreateEncryptor(); $p = $enc.GetBytes($txt); $c = $e.TransformFinalBlock($p, 0, $p.Length)
    $m = New-Object Security.Cryptography.HMACSHA256(, [byte[]]$k[32..63]); $t = $m.ComputeHash([byte[]]($enc.GetBytes($rumo) + $a.IV + $c)); [Convert]::ToBase64String([byte[]]($a.IV + $c + $t))
  }
  function Abre([byte[]]$k, [string]$rumo, [string]$b64) {
    $d = [Convert]::FromBase64String($b64); if ($d.Length -lt 64) { throw 'pacote curto' }; $iv = [byte[]]$d[0..15]; $c = [byte[]]$d[16..($d.Length - 33)]; $t = [byte[]]$d[($d.Length - 32)..($d.Length - 1)]
    $m = New-Object Security.Cryptography.HMACSHA256(, [byte[]]$k[32..63]); $v = $m.ComputeHash([byte[]]($enc.GetBytes($rumo) + $iv + $c)); $dif = 0; for ($i = 0; $i -lt 32; $i++) { $dif = $dif -bor ($v[$i] -bxor $t[$i]) }; if ($dif) { throw 'pacote falso' }
    $a = [Security.Cryptography.Aes]::Create(); $a.Key = [byte[]]$k[0..31]; $a.IV = $iv; $enc.GetString($a.CreateDecryptor().TransformFinalBlock($c, 0, $c.Length))
  }
  # na rede local, "ip:porta" direto; a distancia, o endereco inteiro da ponte (https), pelo proxy do Windows se houver
  function Pede([string]$end, [string]$q) { $r = [Net.WebRequest]::Create($(if ($end -match '^https?://') { "$end/$q" } else { "http://$end/$q" })); if ($end -notmatch '^https://') { $r.Proxy = $null }; $r }
  function Posta([string]$end, [string]$corpo, [int]$seg) {
    $r = Pede $end 'nova-tecnico'; $r.Method = 'POST'; $r.ContentType = 'application/json'; $r.Timeout = $seg * 1000; $r.ReadWriteTimeout = $seg * 1000; $b = $enc.GetBytes($corpo); $r.ContentLength = $b.Length
    $o = $r.GetRequestStream(); $o.Write($b, 0, $b.Length); $o.Close(); $s = $r.GetResponse(); $l = New-Object IO.StreamReader($s.GetResponseStream(), $enc); $x = $l.ReadToEnd(); $l.Close(); $s.Close(); $x
  }
  function Fala($msg, [int]$seg = 35) {
    $S.n = [Math]::Max([long]$S.n + 1, [long]([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalMilliseconds); $msg['n'] = $S.n; $msg['ver'] = '1'
    $env0 = @{ v = 1; s = $S.sid; p = $S.papel; d = (Sela $S.k ('c' + $S.papel) (ConvertTo-Json $msg -Depth 6 -Compress)) }; if ($S.loja -and -not $S.ligado) { $env0.c = $S.loja }; $corpo = ConvertTo-Json $env0 -Compress
    $x = ConvertFrom-Json (Posta $S.end $corpo $seg); if (-not $x.d) { return $null }
    $r = ConvertFrom-Json (Abre $S.k ('s' + $S.papel) $x.d); if ([long]$r.n -ne [long]$S.n) { throw 'resposta fora de ordem' }; $r
  }

  # ---------- o que vai na primeira mensagem: so dados tecnicos ----------
  $BASE = @'
function T($n,$b){ try { $r = & $b | Out-String -Width 200; if($r.Trim()){ "## $n"; $r.Trim(); '' } } catch { "## $n"; 'nao consegui ler'; '' } }
T 'Computador' { Get-CimInstance Win32_ComputerSystem | Format-List Manufacturer,Model,SystemFamily,PCSystemType,TotalPhysicalMemory; Get-CimInstance Win32_BaseBoard | Format-List Manufacturer,Product; Get-CimInstance Win32_BIOS | Format-List SMBIOSBIOSVersion,ReleaseDate }
T 'Windows' { Get-CimInstance Win32_OperatingSystem | Format-List Caption,Version,BuildNumber,OSArchitecture,InstallDate,LastBootUpTime,FreePhysicalMemory; Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' | Format-List DisplayVersion,EditionID }
T 'Processador e video' { Get-CimInstance Win32_Processor | Format-List Name,NumberOfCores; Get-CimInstance Win32_VideoController | Format-List Name,DriverVersion,DriverDate,Status,PNPDeviceID }
T 'Dispositivos com problema (codigo e ID do hardware)' { Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -ne 0 } | Select-Object -First 25 | ForEach-Object { [pscustomobject]@{ Nome=$_.Name; Codigo=$_.ConfigManagerErrorCode; IDs=(@($_.HardwareID) | Select-Object -First 2) -join ' ; ' } } | Format-List }
T 'Discos' { Get-PhysicalDisk | Format-Table FriendlyName,MediaType,HealthStatus,OperationalStatus,@{n='GB';e={[math]::Round($_.Size/1GB)}} -AutoSize; Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Format-Table DeviceID,FileSystem,@{n='LivreGB';e={[math]::Round($_.FreeSpace/1GB)}},@{n='TotalGB';e={[math]::Round($_.Size/1GB)}} -AutoSize }
T 'Impressoras' { Get-Printer | Format-Table Name,DriverName,PortName,PrinterStatus,JobCount -AutoSize }
T 'Rede' { Get-NetAdapter | Format-Table Name,InterfaceDescription,Status,LinkSpeed -AutoSize }
T 'Office' { Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration' | Format-List ProductReleaseIds,VersionToReport,Platform }
T 'Antivirus' { Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | Format-Table displayName,productState -AutoSize }
T 'Erros recentes (48 h)' { Get-WinEvent -FilterHashtable @{LogName='System','Application';Level=1,2;StartTime=(Get-Date).AddHours(-48)} -MaxEvents 40 | Group-Object ProviderName,Id | Sort-Object Count -Descending | Select-Object -First 12 | ForEach-Object { $m = "$($_.Group[0].Message)" -replace '\s+',' '; "$($_.Count)x $($_.Name): " + $m.Substring(0,[math]::Min(220,$m.Length)) } }
'@

  # ---------- som: quem esta tocando, com que forca, e se esta mudo no misturador do Windows ----------
  $SOM = @'
if (-not ('NovaSom' -as [type])) { Add-Type -TypeDefinition @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Threading;
public static class NovaSom {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerador {}
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IEnum { int a(int f, int m, out IntPtr l); [PreserveSig] int GetDefaultAudioEndpoint(int f, int r, out IDisp d); }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDisp { int Activate(ref Guid i, int c, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IGer { int a(IntPtr g, int f, out IntPtr s); int b(IntPtr g, int f, out IntPtr s); int GetSessionEnumerator(out ILista l); }
  [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ILista { int GetCount(out int n); int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
  [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISes { int GetState(out int e); int a(out IntPtr s); int b(IntPtr s, ref Guid g); int c(out IntPtr s); int d(IntPtr s, ref Guid g); int e(out Guid g); int f(ref Guid g, ref Guid h); int g(IntPtr n); int h(IntPtr n); int i(out IntPtr s); int j(out IntPtr s); [PreserveSig] int GetProcessId(out uint p); [PreserveSig] int IsSystemSoundsSession(); }
  [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVol { int SetMasterVolume(float v, ref Guid g); int GetMasterVolume(out float v); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
  [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMede { int GetPeakValue(out float p); }
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFim { int a(IntPtr n); int b(IntPtr n); int c(out uint n); int d(float v, ref Guid g); int SetScalar(float v, ref Guid g); int e(out float v); int GetScalar(out float v); int f(uint c, float v, ref Guid g); int g(uint c, float v, ref Guid h); int h(uint c, out float v); int i(uint c, out float v); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
  public class Sessao { public uint Pid; public float Pico; public float Volume; public bool Mudo; public bool Tocando; }
  static T Pega<T>(IDisp d) { Guid g = typeof(T).GUID; object o; d.Activate(ref g, 23, IntPtr.Zero, out o); return (T)o; }
  static IDisp Saida() { IDisp d; int r = ((IEnum)(new Enumerador())).GetDefaultAudioEndpoint(0, 1, out d); if (r != 0) throw new Exception("SEM SAIDA DE SOM: o Windows nao tem nenhuma saida de som ativa."); return d; }
  public static float[] Geral() { IFim f = Pega<IFim>(Saida()); float v; bool m; f.GetScalar(out v); f.GetMute(out m); return new float[] { v, m ? 1 : 0 }; }
  public static void GeralMuda(float v, bool m) { IFim f = Pega<IFim>(Saida()); Guid g = Guid.Empty; if (v >= 0) f.SetScalar(v, ref g); f.SetMute(m, ref g); }
  static List<object> Sessoes(IDisp d) { ILista l; Pega<IGer>(d).GetSessionEnumerator(out l); int n; l.GetCount(out n); List<object> r = new List<object>(); for (int i = 0; i < n; i++) { object o; l.GetSession(i, out o); r.Add(o); } return r; }
  public static Sessao[] Mede(int ms) { IDisp d = Saida(); Dictionary<uint, Sessao> r = new Dictionary<uint, Sessao>(); int t = 0; while (true) { foreach (object o in Sessoes(d)) { uint p; ((ISes)o).GetProcessId(out p); Sessao s; if (!r.TryGetValue(p, out s)) { s = new Sessao(); s.Pid = p; s.Volume = -1; r[p] = s; } int e; ((ISes)o).GetState(out e); float k; ((IMede)o).GetPeakValue(out k); if (k > s.Pico) s.Pico = k; if (e == 1) s.Tocando = true; float v; bool m; ((IVol)o).GetMasterVolume(out v); ((IVol)o).GetMute(out m); s.Volume = Math.Max(s.Volume, v); if (m) s.Mudo = true; } if (t >= ms) break; Thread.Sleep(100); t += 100; } Sessao[] a = new Sessao[r.Count]; r.Values.CopyTo(a, 0); return a; }
  public static int Ajusta(uint[] pids, float v, bool m) { int n = 0; Guid g = Guid.Empty; foreach (object o in Sessoes(Saida())) { uint p; ((ISes)o).GetProcessId(out p); if (Array.IndexOf(pids, p) < 0) continue; if (v >= 0) ((IVol)o).SetMasterVolume(v, ref g); ((IVol)o).SetMute(m, ref g); n++; } return n; }
}
"@ }
if (-not ('NovaOuvido' -as [type])) { Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Threading;
public static class NovaOuvido {
  public const int F = 16000;
  [StructLayout(LayoutKind.Sequential, Pack = 2)] struct Fmt { public short Tag, Canais; public int Hz, Bps; public short Bloco, Bits, Extra; }
  [StructLayout(LayoutKind.Sequential)] struct Cab { public IntPtr Dados; public int Tam, Gravado; public IntPtr Usuario; public int Flags, Voltas; public IntPtr Prox, Res; }
  [DllImport("winmm.dll")] static extern int waveInOpen(out IntPtr h, int dev, ref Fmt f, IntPtr cb, IntPtr i, int fl); [DllImport("winmm.dll")] static extern int waveInPrepareHeader(IntPtr h, IntPtr c, int t); [DllImport("winmm.dll")] static extern int waveInAddBuffer(IntPtr h, IntPtr c, int t); [DllImport("winmm.dll")] static extern int waveInStart(IntPtr h); [DllImport("winmm.dll")] static extern int waveInReset(IntPtr h); [DllImport("winmm.dll")] static extern int waveInUnprepareHeader(IntPtr h, IntPtr c, int t); [DllImport("winmm.dll")] static extern int waveInClose(IntPtr h); [DllImport("winmm.dll")] static extern int waveInGetNumDevs();
  // so a forca do bipe sai daqui: a gravacao fica na memoria e some
  public static short[] Grava(int ms) {
    if (waveInGetNumDevs() == 0) throw new Exception("SEM MICROFONE"); Fmt f = new Fmt(); f.Tag = 1; f.Canais = 1; f.Hz = F; f.Bits = 16; f.Bloco = 2; f.Bps = F * 2; IntPtr h; int r = waveInOpen(out h, -1, ref f, IntPtr.Zero, IntPtr.Zero, 0); if (r != 0) throw new Exception("MICROFONE NAO ABRIU (" + r + ")");
    int n = F * ms / 1000, tc = Marshal.SizeOf(typeof(Cab)); IntPtr d = Marshal.AllocHGlobal(n * 2), c = Marshal.AllocHGlobal(tc); short[] a = new short[n];
    try { Cab k = new Cab(); k.Dados = d; k.Tam = n * 2; Marshal.StructureToPtr(k, c, false); waveInPrepareHeader(h, c, tc); waveInAddBuffer(h, c, tc); waveInStart(h); for (int t = 0; t < ms + 3000; t += 50) { Thread.Sleep(50); if ((((Cab)Marshal.PtrToStructure(c, typeof(Cab))).Flags & 1) != 0) break; } waveInReset(h); int g = ((Cab)Marshal.PtrToStructure(c, typeof(Cab))).Gravado / 2; if (g > 0) Marshal.Copy(d, a, 0, Math.Min(g, n)); waveInUnprepareHeader(h, c, tc); } finally { waveInClose(h); Marshal.FreeHGlobal(d); Marshal.FreeHGlobal(c); } return a;
  }
  static double Tom(short[] a, int i, int n, double hz) { double w = 2 * Math.PI * hz / F, c = 2 * Math.Cos(w), s1 = 0, s2 = 0; for (int k = 0; k < n; k++) { double s = a[i + k] + c * s1 - s2; s2 = s1; s1 = s; } return 2 * Math.Sqrt(Math.Max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / n; }
  public static double Alto(short[] a, double hz) { int n = F / 10, q = a.Length / n; if (q == 0) return 0; double[] v = new double[q]; for (int i = 0; i < q; i++) v[i] = Tom(a, i * n, n, hz); Array.Sort(v); return v[(int)(q * .8)]; }
  public static double Geral(short[] a) { double s = 0; foreach (short x in a) s += (double)x * x; return a.Length == 0 ? 0 : Math.Sqrt(s / a.Length); }
  public static string Decide(short[] quieto, short[] bipe) { double g = Geral(quieto) + Geral(bipe), a = Alto(quieto, 1000), b = Alto(bipe, 1000), v = Math.Max(Alto(bipe, 1300), Alto(bipe, 750)); if (g < 1) return "MUDO"; return b > 10 && b > a * 4 && b > v * 3 ? "OUVI" : "NAO"; }
  public static byte[] Bipes(int seg) { int n = 44100 * seg; byte[] w = new byte[44 + n * 2]; Action<int, int> i4 = delegate(int p, int x) { BitConverter.GetBytes(x).CopyTo(w, p); }; System.Text.Encoding.ASCII.GetBytes("RIFF").CopyTo(w, 0); i4(4, 36 + n * 2); System.Text.Encoding.ASCII.GetBytes("WAVEfmt ").CopyTo(w, 8); i4(16, 16); i4(20, 65537); i4(24, 44100); i4(28, 88200); i4(32, 1048578); System.Text.Encoding.ASCII.GetBytes("data").CopyTo(w, 36); i4(40, n * 2); for (int i = 0; i < n; i++) { double fase = (i / 44100.0) % 1.0; if (fase < .6) BitConverter.GetBytes((short)(16000 * Math.Sin(2 * Math.PI * 1000 * i / 44100.0))).CopyTo(w, 44 + i * 2); } return w; }
}
public static class NovaSaida {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerador {} [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class Politica {}
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IEnum { int a(int f, int m, out IntPtr l); [PreserveSig] int Padrao(int f, int r, out IDisp d); }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDisp { int a(ref Guid i, int c, IntPtr p, out IntPtr o); int b(int m, out IntPtr s); int Id([MarshalAs(UnmanagedType.LPWStr)] out string id); }
  [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPol { void a(); void b(); void c(); void d(); void e(); void f(); void g(); void h(); void i(); void j(); [PreserveSig] int Usa([MarshalAs(UnmanagedType.LPWStr)] string id, int papel); }
  public static string Padrao() { IDisp d; if (((IEnum)(new Enumerador())).Padrao(0, 1, out d) != 0) return ""; string s; d.Id(out s); return s; }
  public static void Usa(string id) { for (int i = 0; i < 3; i++) { int r = ((IPol)(new Politica())).Usa(id, i); if (r != 0) throw new Exception("O Windows nao aceitou essa saida (" + r + ")."); } }
}
"@ }
function Ver-Saidas-Som {
  $pd = ''; try { $pd = [NovaSaida]::Padrao() } catch {}; $tipos = @{ 1 = 'alto-falante'; 2 = 'linha'; 3 = 'fone'; 5 = 'fone com microfone'; 8 = 'saida digital'; 9 = 'HDMI ou monitor' }; $est = @{ 1 = 'ligada'; 2 = 'DESATIVADA no Windows'; 4 = 'ausente'; 8 = 'sem nada encaixado' }
  Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render' -ErrorAction SilentlyContinue | ForEach-Object {
    $p = Get-ItemProperty (Join-Path $_.PSPath 'Properties') -ErrorAction SilentlyContinue; $e = (Get-ItemProperty $_.PSPath).DeviceState -band 15; $t = $p.'{1da5d803-d492-4edd-8c23-e0c0ffee7f0e},0'; $id = "{0.0.0.00000000}.$($_.PSChildName)"; if ($e -eq 4) { return }
    "$(if ($id -eq $pd) { '[PADRAO] ' })$($p.'{a45c254e-df1c-4efd-8020-67d146a850e0},2') ($($p.'{b3f8fa53-0004-438e-9003-51a46e139bfc},6')), tipo $(if ($tipos[[int]$t]) { $tipos[[int]$t] } else { $t }), $($est[[int]$e]), Id $id" } }
function Usar-Saida-Som { param([Parameter(Mandatory)][string]$Id) [NovaSaida]::Usa($Id); Ver-Saidas-Som }
function Ouvir-Som {
  $g = $null; try { $g = [NovaSom]::Geral() } catch { "$($_.Exception.InnerException.Message)"; return }; $p = New-Object Media.SoundPlayer (New-Object IO.MemoryStream (, [NovaOuvido]::Bipes(6)))
  try { if ($g[0] -lt .7 -or $g[1]) { [NovaSom]::GeralMuda(.7, $false) }; $q = [NovaOuvido]::Grava(1500); $p.PlayLooping(); Start-Sleep -Milliseconds 700; $b = [NovaOuvido]::Grava(4000); $m = [NovaSom]::Mede(1000); $pico = [math]::Round((($m | Measure-Object Pico -Maximum).Maximum) * 100) } catch { $x = $_.Exception; while ($x.InnerException) { $x = $x.InnerException }; "NAO DEU PARA OUVIR SOZINHO: $($x.Message)."; return } finally { $p.Stop(); [NovaSom]::GeralMuda($g[0], [bool]$g[1]) }
  "O Windows mandou o bipe para a placa com pico de $pico%."; switch ([NovaOuvido]::Decide($q, $b)) { 'OUVI' { 'OUVI O BIPE: o microfone deste computador captou o som no ar.' } 'MUDO' { 'NAO DEU PARA OUVIR SOZINHO: o microfone nao captou nada, nem o ruido da sala (desligado, mudo ou bloqueado na privacidade).' } default { "NAO OUVI O BIPE: o microfone funciona, mas o som nao chegou nele. Forca do bipe: $([math]::Round([NovaOuvido]::Alto($b, 1000), 1)), antes: $([math]::Round([NovaOuvido]::Alto($q, 1000), 1))." } } }
function Medir-Som { param([string]$Programa, [int]$Segundos = 4)
  $g = [NovaSom]::Geral(); $s = [NovaSom]::Mede([math]::Min(20, [math]::Max(1, $Segundos)) * 1000); "Volume geral do Windows: $([math]::Round($g[0] * 100))%$(if ($g[1]) { ', MUDO' })"
  $l = @($s | ForEach-Object { $n = (Get-Process -Id $_.Pid -ErrorAction SilentlyContinue).ProcessName; if ($_.Pid -eq 0) { $n = 'sons do sistema' }; [pscustomobject]@{ Programa = $n; Pico = [math]::Round($_.Pico * 100, 1); Volume = [math]::Round($_.Volume * 100); Mudo = $_.Mudo; Aberto = $_.Tocando } } | Where-Object { -not $Programa -or $_.Programa -like "*$Programa*" })
  if (-not $l.Count) { "$(if ($Programa) { $Programa } else { 'Nenhum programa' }) nao esta mandando som para o Windows." }
  foreach ($x in $l) { "$($x.Programa): pico $($x.Pico)% em $Segundos s, volume no misturador $($x.Volume)%$(if ($x.Mudo) { ', MUDO no misturador' }) -> $(if ($x.Pico -gt 0.2 -and -not $x.Mudo -and $x.Volume -gt 0) { 'ESTA SAINDO SOM' } elseif ($x.Pico -gt 0.2) { 'toca, mas o Windows esta calando' } else { 'SEM SOM' })" } }
function Ajustar-Som { param([string]$Programa, [int]$Volume = -1, [bool]$Mudo = $false)
  $v = if ($Volume -ge 0) { [math]::Min(100, $Volume) / 100 } else { -1 }; if (-not $Programa) { [NovaSom]::GeralMuda($v, $Mudo); return Medir-Som -Segundos 1 }
  $p = [uint32[]]@(Get-Process | Where-Object { $_.ProcessName -like "*$Programa*" } | ForEach-Object { $_.Id }); if (-not $p.Count) { throw "$Programa nao esta aberto." }; $n = [NovaSom]::Ajusta($p, $v, $Mudo); if (-not $n) { throw "$Programa nao aparece no misturador de volume." }; Medir-Som -Programa $Programa -Segundos 1 }
'@

  # ---------- trocar o driver de UM dispositivo, como o Gerenciador de Dispositivos faz em "escolher em uma lista" ----------
  $DRV = @'
if (-not ('NovaDriver' -as [type])) { Add-Type -TypeDefinition @"
using System; using System.Collections.Generic; using System.ComponentModel; using System.IO; using System.Runtime.InteropServices;
public static class NovaDriver {
  [StructLayout(LayoutKind.Sequential)] struct Dev { public int cb; public Guid g; public int inst; public IntPtr r; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Par { public int cb, Flags, FlagsEx; public IntPtr a, b, c, d, e; public int r; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Pasta; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Drv { public int cb, Tipo; public IntPtr r; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Nome; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Fab; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Quem; public System.Runtime.InteropServices.ComTypes.FILETIME Data; public ulong Versao; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Det { public int cb; public System.Runtime.InteropServices.ComTypes.FILETIME Data; public int o, l; public IntPtr r; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Sec; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Inf; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Desc; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 1)] public string Hw; }
  const string S = "setupapi.dll";
  [DllImport(S, SetLastError = true)] static extern IntPtr SetupDiCreateDeviceInfoList(IntPtr g, IntPtr h); [DllImport(S, SetLastError = true)] static extern bool SetupDiDestroyDeviceInfoList(IntPtr h);
  [DllImport(S, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool SetupDiOpenDeviceInfoW(IntPtr h, string id, IntPtr w, int f, ref Dev d);
  [DllImport(S, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInstallParamsW(IntPtr h, ref Dev d, ref Par p); [DllImport(S, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool SetupDiSetDeviceInstallParamsW(IntPtr h, ref Dev d, ref Par p);
  [DllImport(S, SetLastError = true)] static extern bool SetupDiBuildDriverInfoList(IntPtr h, ref Dev d, int t); [DllImport(S, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool SetupDiEnumDriverInfoW(IntPtr h, ref Dev d, int t, int i, ref Drv v);
  [DllImport(S, SetLastError = true, CharSet = CharSet.Unicode)] static extern bool SetupDiGetDriverInfoDetailW(IntPtr h, ref Dev d, ref Drv v, ref Det x, int t, out int n);
  [DllImport("newdev.dll", SetLastError = true)] static extern bool DiInstallDevice(IntPtr w, IntPtr h, ref Dev d, ref Drv v, int f, [MarshalAs(UnmanagedType.Bool)] out bool reinicia);
  public class Opcao { public string Nome, Fabricante, Fornecedor, Inf, Versao; }
  public static bool Reinicia;
  // inf vazio = so lista; senao instala o que veio daquele .inf, so neste dispositivo
  public static List<Opcao> Vai(string id, string inf) {
    if (IntPtr.Size != 8) throw new Exception("So sei fazer isto no Windows de 64 bits."); IntPtr h = SetupDiCreateDeviceInfoList(IntPtr.Zero, IntPtr.Zero); try {
      Dev d = new Dev(); d.cb = Marshal.SizeOf(typeof(Dev)); if (!SetupDiOpenDeviceInfoW(h, id, IntPtr.Zero, 0, ref d)) throw new Win32Exception(); Par p = new Par(); p.cb = Marshal.SizeOf(typeof(Par)); if (!SetupDiGetDeviceInstallParamsW(h, ref d, ref p)) throw new Win32Exception(); p.FlagsEx |= 0x800; if (!SetupDiSetDeviceInstallParamsW(h, ref d, ref p)) throw new Win32Exception();
      if (!SetupDiBuildDriverInfoList(h, ref d, 2)) throw new Win32Exception(); List<Opcao> l = new List<Opcao>();
      for (int i = 0; ; i++) { Drv v = new Drv(); v.cb = Marshal.SizeOf(typeof(Drv)); if (!SetupDiEnumDriverInfoW(h, ref d, 2, i, ref v)) break; Det x = new Det(); x.cb = Marshal.SizeOf(typeof(Det)); int n; SetupDiGetDriverInfoDetailW(h, ref d, ref v, ref x, x.cb, out n); Opcao o = new Opcao(); o.Nome = v.Nome; o.Fabricante = v.Fab; o.Fornecedor = v.Quem; o.Inf = Path.GetFileName(x.Inf ?? ""); o.Versao = (v.Versao >> 48) + "." + ((v.Versao >> 32) & 65535) + "." + ((v.Versao >> 16) & 65535) + "." + (v.Versao & 65535); l.Add(o);
        if (inf != "" && string.Equals(o.Inf, inf, StringComparison.OrdinalIgnoreCase)) { bool b; if (!DiInstallDevice(IntPtr.Zero, h, ref d, ref v, 0, out b)) throw new Win32Exception(); Reinicia = b; return l; } }
      if (inf != "") throw new Exception("O driver " + inf + " nao serve para este dispositivo ou nao esta neste Windows."); return l;
    } finally { SetupDiDestroyDeviceInfoList(h); } }
}
"@ }
function Driver-Atual($Id) { $d = Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceID -eq $Id } | Select-Object -First 1; "Em uso agora: $($d.DeviceName), $($d.DriverProviderName) $($d.DriverVersion), $($d.InfName)" }
function Ver-Drivers { param([Parameter(Mandatory)][string]$Id) Driver-Atual $Id; 'Os que servem e ja estao neste Windows:'; [NovaDriver]::Vai($Id, '') | ForEach-Object { "$($_.Inf): $($_.Nome), $($_.Fornecedor) $($_.Versao)" } }
function Trocar-Driver { param([Parameter(Mandatory)][string]$Id, [Parameter(Mandatory)][string]$Inf) Driver-Atual $Id; $null = [NovaDriver]::Vai($Id, (Split-Path $Inf -Leaf)); Start-Sleep 3; Driver-Atual $Id; if ([NovaDriver]::Reinicia) { 'PRECISA REINICIAR'; $global:LASTEXITCODE = 3010 } }
'@

  # ---------- atualizacoes do Windows (procurar e so leitura; instalar vai em passo autorizado) e impressora perdida na rede ----------
  $ATU = @'
function Procurar-Atualizacao { param([switch]$Drivers) $b = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher(); $q = 'IsInstalled=0 and IsHidden=0'
  if ($Drivers) { $b.ServerSelection = 3; $b.ServiceID = '7971f918-a847-4430-9279-4a52d1efe18d'; $q += " and Type='Driver'" }
  try { $r = $b.Search($q) } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; "A PROCURA DEU ERRO: $($e.Message)"; return }
  "A procura funcionou (resultado $($r.ResultCode)). Encontradas: $($r.Updates.Count)."; foreach ($u in $r.Updates) { "- $($u.Title)" } }
function Instalar-Atualizacao { param([Parameter(Mandatory)][string]$Titulo, [switch]$Drivers) $s = New-Object -ComObject Microsoft.Update.Session; $b = $s.CreateUpdateSearcher(); $q = 'IsInstalled=0 and IsHidden=0'
  if ($Drivers) { $b.ServerSelection = 3; $b.ServiceID = '7971f918-a847-4430-9279-4a52d1efe18d'; $q += " and Type='Driver'" }
  $c = New-Object -ComObject Microsoft.Update.UpdateColl; foreach ($u in $b.Search($q).Updates) { if ($u.Title -match $Titulo) { if (-not $u.EulaAccepted) { $u.AcceptEula() }; $null = $c.Add($u); "Vou instalar: $($u.Title)" } }; if (-not $c.Count) { throw 'O Windows Update nao tem nada com esse nome.' }
  $d = $s.CreateUpdateDownloader(); $d.Updates = $c; $null = $d.Download(); $i = $s.CreateUpdateInstaller(); $i.Updates = $c; $r = $i.Install(); if ($r.ResultCode -notin 2, 3) { throw "A instalacao falhou (resultado $($r.ResultCode))." }; "Instalado (resultado $($r.ResultCode))."; if ($r.RebootRequired) { 'PRECISA REINICIAR'; $global:LASTEXITCODE = 3010 } }
function Achar-Impressora { $ip = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { "$($_.OperationalStatus)" -eq 'Up' -and "$($_.NetworkInterfaceType)" -ne 'Loopback' -and $_.GetIPProperties().GatewayAddresses.Count } | ForEach-Object { $_.GetIPProperties().UnicastAddresses } | Where-Object { "$($_.Address.AddressFamily)" -eq 'InterNetwork' } | ForEach-Object { "$($_.Address)" }) | Select-Object -First 1
  if (-not $ip) { 'Este computador esta sem rede.'; return }; $base = $ip -replace '\.\d+$', ''; $l = foreach ($p in 9100, 515, 631) { foreach ($n in 1..254) { $c = New-Object Net.Sockets.TcpClient; [pscustomobject]@{ Ip = "$base.$n"; Porta = $p; C = $c; T = $c.BeginConnect("$base.$n", $p, $null, $null) } } }; Start-Sleep 3
  $ok = @($l | Where-Object { $_.C.Connected }); $l | ForEach-Object { try { $_.C.Close() } catch {} }; if (-not $ok.Count) { "Nenhuma impressora respondeu em $base.1 a $base.254." } else { $ok | Group-Object Ip | ForEach-Object { "$($_.Name) responde nas portas $(($_.Group.Porta | Sort-Object) -join ', ') (9100 e 515 = impressora)" } } }
'@

  # ---------- ajudas para os comandos que ele autorizou ----------
  $AJUDAS = @'
function Baixar-Assinado {
  param([Parameter(Mandatory)][string]$Url, [Parameter(Mandatory)][string]$Nome, [string]$Fabricante, [switch]$SemAssinatura)
  if ($Url -notmatch '^https://') { throw 'So baixo de endereco https.' }
  if ($Nome -notmatch '^[\w. ()-]{1,80}\.(exe|msi|msix|msixbundle|appx|appxbundle|zip|cab|msu|inf)$') { throw 'Nome de arquivo invalido.' }
  $d = Join-Path $env:NOVA_PASTA $Nome; Invoke-WebRequest -Uri $Url -OutFile $d -UseBasicParsing -TimeoutSec 1500; Unblock-File $d -ErrorAction SilentlyContinue
  $mb = [math]::Round((Get-Item $d).Length / 1MB, 1); $h = (Get-FileHash $d -Algorithm SHA256).Hash
  if ($Nome -match '\.(zip|cab|inf)$') { Write-Host "Baixado: $Nome, $mb MB. SHA256 $h. O Windows confere a assinatura do driver ao instalar."; return $d }
  $a = Get-AuthenticodeSignature $d; $quem = if ($a.SignerCertificate) { $a.SignerCertificate.GetNameInfo('SimpleName', $false) } else { 'ninguem' }
  if ("$($a.Status)" -ne 'Valid' -and -not $SemAssinatura) { Remove-Item $d -Force; throw "Parei: o arquivo $Nome nao tem assinatura valida ($($a.Status)). Apaguei." }
  if ($Fabricante -and "$($a.Status)" -eq 'Valid' -and $a.SignerCertificate.Subject -notmatch [regex]::Escape($Fabricante)) { Remove-Item $d -Force; throw "Parei: o arquivo foi assinado por $quem, e nao por $Fabricante. Apaguei." }
  Write-Host "Baixado: $Nome, $mb MB. Assinado por $quem ($($a.Status)). SHA256 $h."; $d
}
function Rodar-Instalador {
  param([Parameter(Mandatory)][string]$Caminho, [string]$Argumentos = '', [int]$Minutos = 30)
  $o = @{ FilePath = $Caminho; PassThru = $true }; if ($Caminho -match '\.msi$') { $o.FilePath = 'msiexec.exe'; $o.ArgumentList = "/i `"$Caminho`" $Argumentos" } elseif ($Argumentos) { $o.ArgumentList = $Argumentos }
  $p = Start-Process @o; $null = $p.Handle; if (-not $p.WaitForExit($Minutos * 60000)) { throw "O instalador nao terminou em $Minutos minutos. Deixei aberto na tela." }
  Write-Host "O instalador terminou com o codigo $($p.ExitCode)."; if ($p.ExitCode -in 3010, 1641) { Write-Host 'PRECISA REINICIAR' } elseif ($p.ExitCode -ne 0) { throw "O instalador falhou (codigo $($p.ExitCode))." }
}
function Abrir-Teste-Som {
  param([Parameter(Mandatory)][string]$Programa)
  if ($Programa -notmatch '^(brave|chrome|msedge|firefox|opera|vivaldi)$') { throw 'Este teste e para navegador: brave, chrome, msedge, firefox, opera ou vivaldi.' }
  $e = foreach ($r in 'HKCU:', 'HKLM:') { (Get-ItemProperty "$r\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$Programa.exe" -ErrorAction SilentlyContinue).'(default)' }; $e = @($e | Where-Object { $_ })[0]; if (-not $e) { throw "Nao achei o $Programa neste computador." }
  $f = Join-Path $env:NOVA_PASTA 'NOVA teste de som.html'; [IO.File]::WriteAllText($f, '<!DOCTYPE html><html lang="pt-BR" translate="no"><meta charset="utf-8"><meta name="google" content="notranslate"><title>NOVA teste de som</title><button id="b" style="position:fixed;top:0;left:0;width:100%;height:100%;border:0;background:#000;color:#fff;font:700 6vw Segoe UI">Tocar o som</button><script>b.onclick=function(){var c=new AudioContext(),o=c.createOscillator(),g=c.createGain();g.gain.value=.25;o.frequency.value=440;o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+90);o.onended=function(){b.textContent="Terminou"};b.textContent="Tocando"}</script></html>', (New-Object Text.UTF8Encoding $false))
  $u = ([Uri]$f).AbsoluteUri; Start-Process $e -ArgumentList $(if ($Programa -eq 'firefox') { "-new-window `"$u`"" } else { "--no-first-run --no-default-browser-check --new-window `"$u`"" }); "Abri a pagina de teste no $Programa. Falta clicar em Tocar o som; ele toca por 90 segundos."
}
function Tocar-Som-Windows { $w = Get-ChildItem "$env:SystemRoot\Media\*.wav" | Sort-Object Length -Descending | Select-Object -First 1; $p = New-Object Media.SoundPlayer $w.FullName; $p.PlayLooping(); Start-Sleep 1; Medir-Som -Programa powershell -Segundos 4; $p.Stop() }
'@
  # duas tabelas diferentes no mesmo comando: o PowerShell deixaria a segunda em branco; aqui cada uma sai inteira
  # ---------- telas azuis: o que o Windows anotou (leitura) e guardar o arquivo da proxima (passo autorizado) ----------
  $QUE = @'
function Ver-Quedas { $k = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CrashControl' -ErrorAction SilentlyContinue; $n = @{ 0 = 'nao guarda nada'; 1 = 'memoria inteira'; 2 = 'memoria do nucleo'; 3 = 'arquivo pequeno'; 7 = 'automatico' }; $de = (Get-Date).AddDays(-60)
  "Ao cair, o Windows guarda: $($n[[int]$k.CrashDumpEnabled]) (tipo $($k.CrashDumpEnabled)). Arquivo de paginacao automatico: $((Get-CimInstance Win32_ComputerSystem).AutomaticManagedPagefile)"
  $e = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting'; Id = 1001; StartTime = $de } -MaxEvents 20 -ErrorAction SilentlyContinue); "Telas azuis anotadas em 60 dias: $($e.Count)"; $e | ForEach-Object { "- $($_.TimeCreated.ToString('dd/MM/yyyy HH:mm')): $($_.Properties[0].Value)" }
  $p = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41; StartTime = $de } -MaxEvents 30 -ErrorAction SilentlyContinue); $s = @($p | Where-Object { "$($_.Properties[0].Value)" -eq '0' }); "Desligou de repente: $($p.Count) vezes; $($s.Count) sem tela azul nenhuma (energia, calor, botao ou travada)"; $s | Select-Object -First 8 | ForEach-Object { "- $($_.TimeCreated.ToString('dd/MM/yyyy HH:mm'))" }
  $w = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WHEA-Logger'; StartTime = $de } -MaxEvents 200 -ErrorAction SilentlyContinue); "Erros de hardware anotados (WHEA): $($w.Count)"; $w | Group-Object Id | ForEach-Object { "- evento $($_.Name): $($_.Count) vezes, o ultimo em $($_.Group[0].TimeCreated.ToString('dd/MM/yyyy HH:mm')): $((("$($_.Group[0].Message)" -split '\r?\n') | Where-Object { $_.Trim() } | Select-Object -First 4) -join ' ')" }
  $um = @(@($e) + @($p) | Sort-Object TimeCreated | Select-Object -First 1); if (-not $um.Count) { return }; $f = $um[0].TimeCreated; $i = $f.AddDays(-10); "O que mudou nos 10 dias antes da primeira queda ($($f.ToString('dd/MM/yyyy HH:mm'))):"
  $m = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WindowsUpdateClient'; Id = 19; StartTime = $i; EndTime = $f } -MaxEvents 40 -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ T = $_.TimeCreated; O = "atualizacao: $($_.Properties[0].Value)" } }) + @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Service Control Manager'; Id = 7045; StartTime = $i; EndTime = $f } -MaxEvents 40 -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ T = $_.TimeCreated; O = "servico ou driver novo: $($_.Properties[0].Value) ($($_.Properties[1].Value))" } }) + @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'MsiInstaller'; Id = 11707, 1033; StartTime = $i; EndTime = $f } -MaxEvents 30 -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ T = $_.TimeCreated; O = "programa: $($_.Properties[0].Value)" } })
  if (-not $m.Count) { '- nada anotado' } else { $m | Sort-Object T -Descending | Select-Object -First 40 | ForEach-Object { "- $($_.T.ToString('dd/MM HH:mm')) $($_.O)" } } }
function Guardar-Quedas { param([int]$Tipo = 7) if ($Tipo -notin 0, 1, 2, 3, 7) { throw 'Tipo desconhecido.' }; $r = 'HKLM:\SYSTEM\CurrentControlSet\Control\CrashControl'; $a = (Get-ItemProperty $r).CrashDumpEnabled; Set-ItemProperty $r CrashDumpEnabled $Tipo -Type DWord; Set-ItemProperty $r LogEvent 1 -Type DWord; if ((Get-ItemProperty $r).CrashDumpEnabled -ne $Tipo) { throw 'O Windows nao aceitou a mudanca.' }; "Antes era o tipo $a, agora e o tipo $Tipo. Vale depois de reiniciar." }
'@
  $TEXTO = @'
function NovaTexto { begin { $l = New-Object Collections.ArrayList; $as = '' } process { $o = $_; $t = if ($null -eq $o) { $as } elseif ($o -is [string] -or $o -is [ValueType]) { 'texto' } elseif ($o.GetType().FullName -like '*Internal.Format*') { 'formato' } elseif ($o -is [Management.Automation.PSCustomObject]) { @($o.PSObject.Properties | ForEach-Object { $_.Name }) -join ',' } else { $o.GetType().FullName }
    if ($t -ne $as -and $l.Count) { $l | Out-String -Width 200 -Stream; $l.Clear() }; $as = $t; if ($t -eq 'texto') { "$o" } else { $null = $l.Add($o) } } end { if ($l.Count) { $l | Out-String -Width 200 -Stream } } }
'@
  # a distancia, trocar o driver da placa de rede derrubaria a conexao: so na loja
  function MexeNaRede([string]$c) {
    if ($c -notmatch '(?i)pnputil|PnpDevice|Trocar-Driver|devcon|\.inf\b|Instalar-Atualizacao') { return $false }
    if ($c -match '(?i)Instalar-Atualizacao' -and $c -match '(?i)-Drivers' -and $c -match '(?i)\b(net|network|wi-?fi|wireless|wlan|lan|ethernet|bluetooth)\b') { return $true }
    $n = @(Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e972-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue }); foreach ($x in $n) { foreach ($v in $x.DeviceInstanceID, $x.InfPath) {   # pelo registro: na hora, e sem depender do WMI, que pode demorar minutos
      if ($v -and $c.IndexOf("$v", [StringComparison]::OrdinalIgnoreCase) -ge 0 -and "$v" -notmatch '^(SWD|ROOT)\\') { return $true } } }
    if ($c -match '(?i)-Class\w*\s+[''"]?Net\b') { return $true }
    foreach ($a in [regex]::Matches($c, '(?i)[''"]?([a-z]:\\[^''"|;<>]*?\.inf|\$env:\w+\\[^''"|;<>]*?\.inf)')) { $p = $ExecutionContext.InvokeCommand.ExpandString($a.Groups[1].Value); foreach ($f in @(Get-ChildItem $p -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 60)) { if (Select-String -Path $f.FullName -Pattern '^\s*Class\s*=\s*"?Net"?\s*(;|$)' -Quiet) { return $true } } }
    $false
  }
  function Roda($m) {
    if ($S.longe -and -not $m.so_leitura -and -not $m.base -and (MexeNaRede "$($m.comando)")) { return @{ t = 'fim'; id = $m.id; codigo = 1; saida = 'NAO FIZ: isto mexe no driver da placa de rede e derrubaria a conexao com este computador, que esta longe. So na loja.' } }
    $ruim = ''; if ($m.so_leitura) { $ruim = SoLe $m.comando; if ($ruim) { return @{ t = 'fim'; id = $m.id; recusado = $ruim; codigo = -1; saida = '' } } }
    $id = "$($m.id)" -replace '\W', ''; $ps = Join-Path $S.pasta "$id.ps1"; $sai = Join-Path $S.pasta "$id.out"; $err = Join-Path $S.pasta "$id.err"
    if ($m.telas) { $S.telas = $null; try { MarcaTela $m } catch { $S.erro = "$($_.Exception.Message)" } }; $modo = if ($m.so_leitura -or $m.base) { 'Continue' } else { 'Stop' }; $cmd = if ($m.base) { $BASE } else { "$($m.comando)" }
    $txt = "`$ErrorActionPreference='$modo'; `$ProgressPreference='SilentlyContinue'; `$env:NOVA_PASTA='$($S.pasta -replace "'", "''")'`ntry { [Console]::OutputEncoding = New-Object Text.UTF8Encoding `$false } catch {}; `$OutputEncoding = New-Object Text.UTF8Encoding `$false; [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072`n$(if ($cmd -match '-Som') { $SOM })`n$(if ($cmd -match '(Ver-Drivers|Trocar-Driver)') { $DRV })`n$(if ($cmd -match '(Procurar-Atualizacao|Instalar-Atualizacao|Achar-Impressora)') { $ATU })`n$(if ($cmd -match '-Quedas') { $QUE })`n$TEXTO`n$(if ($modo -eq 'Stop') { $AJUDAS })`n`$global:LASTEXITCODE = 0`ntry { & {`n$cmd`n} 2>&1 | NovaTexto } catch { 'ERRO: ' + `$_.Exception.Message; exit 1 }`nif (`$LASTEXITCODE) { exit `$LASTEXITCODE }`n"
    [IO.File]::WriteAllText($ps, $txt, (New-Object Text.UTF8Encoding $true)); $exe = (Get-Process -Id $PID).Path; if ($exe -notmatch '(powershell|pwsh)') { $exe = 'powershell.exe' }
    $o = @{ FilePath = $exe; PassThru = $true; RedirectStandardOutput = $sai; RedirectStandardError = $err; ArgumentList = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$ps`"" }; if ($env:OS -eq 'Windows_NT') { $o.WindowStyle = 'Hidden' }
    $p = Start-Process @o; $null = $p.Handle; $t0 = Get-Date; $lim = [Math]::Max(10, [int]$m.seg); $S.passo = "$($m.titulo)"; $ult = $t0; $parou = ''; $tr = $null; $cada = if ($m.telas) { if ($S.longe) { 2 } else { 1 } } elseif ($S.longe) { 6 } else { 3 }
    $le = { param($f) try { $fs = [IO.File]::Open($f, 'Open', 'Read', 'ReadWrite'); $sr = New-Object IO.StreamReader($fs, $enc); $q = $sr.ReadToEnd(); $sr.Close(); $q } catch { '' } }
    while (-not $p.HasExited) {
      Start-Sleep -Milliseconds 250; $ag = Get-Date
      if (($ag - $t0).TotalSeconds -gt $lim) { $parou = 'tempo' } elseif ($S.parar) { $parou = 'parado' }
      elseif ($tr -or ($ag - $ult).TotalSeconds -ge $cada) { $ult = $ag; $q = & $le $sai; if ($q.Length -gt 1500) { $q = $q.Substring($q.Length - 1500) }; $av = @{ t = 'andando'; id = $m.id; saida = $q }; if ($tr) { $av.tela = $tr; $tr = $null }; try { $r = Fala $av 20; if ($r -and $r.t -in 'ver', 'agir', 'fechar') { $tr = Tela $r }; if ($r -and $r.t -eq 'parar') { $parou = 'parado' } elseif ($r -and $r.t -eq 'adeus') { $parou = 'parado'; $S.sair = $true } } catch {} }
      if ($parou) { try { if ($env:OS -eq 'Windows_NT') { & taskkill.exe /pid $p.Id /t /f 2>&1 | Out-Null } else { $p.Kill() } } catch {}; $null = $p.WaitForExit(5000); break }
    }
    if ($tr) { try { $null = Fala @{ t = 'andando'; id = $m.id; saida = ''; tela = $tr } 15 } catch {} }; $S.passo = ''; $S.parar = $false; $p.WaitForExit(); $q = (& $le $sai); $e = (& $le $err).Trim(); if ($e) { $q += "`n" + $e }; if ($q.Length -gt 60000) { $q = $q.Substring(0, 30000) + "`n[...]`n" + $q.Substring($q.Length - 29000) }
    Remove-Item $ps, $sai, $err -Force -ErrorAction SilentlyContinue
    @{ t = 'fim'; id = $m.id; codigo = $(if ($parou) { -2 } else { $p.ExitCode }); parou = $parou; saida = $q; hora = $t0.ToString('dd/MM HH:mm:ss'); seg = [int]((Get-Date) - $t0).TotalSeconds }
  }
  # ---------- ler a tela e clicar: so nas janelas que abriram depois que o passo autorizado comecou ----------
  $CSTELA = @'
using System; using System.Collections.Generic; using System.Text; using System.Drawing; using System.Runtime.InteropServices;
// Leitura pela automacao do proprio Windows (COM). A versao do .NET devolve botao e caixinha de instalador como simples "painel".
[ComImport, Guid("14314595-b4bc-4055-95f2-58f2e42c9855"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IUiaLista { int Quantos(); IUiaItem Item(int i); }
[ComImport, Guid("d22108aa-8ac5-49a5-837b-37bbb3d7591e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IUiaItem { void Foco(); void v1(); void v2(); IUiaLista Acha(int escopo, [MarshalAs(UnmanagedType.IUnknown)] object cond); void v4(); void v5(); void v6(); [return: MarshalAs(UnmanagedType.Struct)] object Prop(int id); void v8(); void v9(); void v10(); void v11(); void v12(); [return: MarshalAs(UnmanagedType.IUnknown)] object Padrao(int id); }
[ComImport, Guid("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IUia { void a0(); void a1(); void a2(); IUiaItem DaJanela(IntPtr h); void a4(); void a5(); void a6(); void a7(); void a8(); void a9(); void a10(); void a11(); void a12(); void a13(); void a14(); [return: MarshalAs(UnmanagedType.IUnknown)] object SoControles(); }
[ComImport, Guid("fb377fbe-8ea6-46d5-9c73-6499642d3059"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IUiaAperta { void Aperta(); }
[ComImport, Guid("a8efa66a-0fda-421a-9194-38021f3578ea"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IUiaEscolhe { void Escolhe(); }
[ComImport, Guid("a94cd8b1-0844-4cd6-9d2d-640537ab39e9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IUiaTexto { void Escreve([MarshalAs(UnmanagedType.BStr)] string t); }
[ComImport, Guid("94cf8058-9b8d-4ab9-8bfd-4cd0a33c8c70"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IUiaMarca { void Troca(); }
[ComImport, Guid("619be086-1f4e-4ee4-bafa-210128738730"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IUiaAbre { void Abre(); void Recolhe(); }
public class NovaItem {
  static readonly Dictionary<int, string> T = new Dictionary<int, string> { {50000,"Button"},{50031,"SplitButton"},{50002,"CheckBox"},{50013,"RadioButton"},{50004,"Edit"},{50003,"ComboBox"},{50007,"ListItem"},{50011,"MenuItem"},{50019,"TabItem"},{50005,"Hyperlink"},{50024,"TreeItem"},{50020,"Text"},{50030,"Document"},{50012,"ProgressBar"} };
  IUiaItem e; NovaItem(IUiaItem x) { e = x; }
  object P(int id) { try { return e.Prop(id); } catch { return null; } } bool B(int id) { object o = P(id); return o is bool && (bool)o; } int N(int id, int d) { object o = P(id); return o is int ? (int)o : d; }
  public string Tipo { get { string t; return T.TryGetValue(N(30003, 0), out t) ? t : ""; } } public string Nome { get { return e.Prop(30005) as string ?? ""; } } public string Valor { get { return P(30045) as string ?? ""; } }
  public bool Ligado { get { return B(30010); } } public bool Senha { get { return B(30019); } } public bool Fora { get { return B(30022); } } public bool SoLeitura { get { return B(30046); } }
  public bool TemMarca { get { return B(30041); } } public bool Marcado { get { return TemMarca ? N(30086, 0) == 1 : Escolhido; } } public bool Escolhido { get { return B(30079); } }
  public double[] Lugar { get { double[] r = P(30001) as double[]; return r != null && r.Length == 4 && r[2] > 0 && r[3] > 0 ? r : null; } }
  public static List<NovaItem> Ler(long h, int max) { IUia u = (IUia)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("ff48dba4-60ef-4201-aa87-54103eef594e"))); IUiaLista l = u.DaJanela(new IntPtr(h)).Acha(4, u.SoControles()); List<NovaItem> r = new List<NovaItem>(); int n = l.Quantos(); for (int i = 0; i < n && i < 1500 && r.Count < max; i++) { try { NovaItem x = new NovaItem(l.Item(i)); if (x.Tipo != "" && !x.Fora && x.Lugar != null) r.Add(x); } catch { } } return r; }
  object D(int id) { try { return e.Padrao(id); } catch { return null; } }
  public bool Troca() { IUiaMarca p = D(10015) as IUiaMarca; if (p == null) return false; p.Troca(); return true; } public bool Escolhe() { IUiaEscolhe p = D(10010) as IUiaEscolhe; if (p == null) return false; p.Escolhe(); return true; }
  public bool Escreve(string t) { IUiaTexto p = D(10002) as IUiaTexto; if (p == null || SoLeitura) return false; p.Escreve(t); return true; }
  public bool Aperta() { IUiaAperta p = D(10000) as IUiaAperta; if (p != null) { p.Aperta(); return true; } IUiaAbre a = D(10005) as IUiaAbre; if (a == null) return false; if (N(30070, 0) == 1) a.Recolhe(); else a.Abre(); return true; }
}
// modo visivel: o mouse desliza, uma moldura mostra onde vai clicar e uma legenda diz o que esta fazendo. Nada disto recebe clique.
public class NovaPorCima : System.Windows.Forms.Form {
  public NovaPorCima() { FormBorderStyle = System.Windows.Forms.FormBorderStyle.None; ShowInTaskbar = false; AutoScaleMode = System.Windows.Forms.AutoScaleMode.None; StartPosition = System.Windows.Forms.FormStartPosition.Manual; BackColor = Color.Black; Opacity = .97; }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override System.Windows.Forms.CreateParams CreateParams { get { System.Windows.Forms.CreateParams c = base.CreateParams; c.ExStyle |= 0x20 | 0x80 | 0x8 | 0x80000 | 0x8000000; return c; } }
}
public static class NovaMostra {
  struct P { public int X, Y; } [DllImport("user32.dll")] static extern bool GetCursorPos(out P p); [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  static NovaPorCima mol, leg, onda; public static int Passos = 0; public static string Por = ""; public static string Visto = "";
  static void Respira(int ms) { for (int t = 0; t < ms; t += 15) { System.Windows.Forms.Application.DoEvents(); System.Threading.Thread.Sleep(15); } }
  static void Anel(ref NovaPorCima f, Rectangle r, bool redondo) {
    if (f != null) f.Dispose(); f = new NovaPorCima(); f.Bounds = r; int w = r.Width, h = r.Height; System.Drawing.Drawing2D.GraphicsPath g = new System.Drawing.Drawing2D.GraphicsPath(); if (redondo) { g.AddEllipse(0, 0, w, h); g.AddEllipse(5, 5, w - 10, h - 10); } else { g.AddRectangle(new Rectangle(0, 0, w, h)); g.AddRectangle(new Rectangle(6, 6, w - 12, h - 12)); } f.Region = new Region(g);
    f.Paint += delegate(object o, System.Windows.Forms.PaintEventArgs e) { using (Pen p = new Pen(Color.White, 2)) { if (redondo) e.Graphics.DrawEllipse(p, 1, 1, w - 2, h - 2); else { e.Graphics.DrawRectangle(p, 1, 1, w - 2, h - 2); } } }; f.Show();
  }
  static void Legenda(string t) {
    if (t == "") return; Rectangle a = System.Windows.Forms.Screen.PrimaryScreen.WorkingArea; float px = Math.Max(16, a.Height / 48f); if (leg != null) leg.Dispose(); leg = new NovaPorCima(); Font f = new Font("Segoe UI", px, FontStyle.Bold, GraphicsUnit.Pixel); Size z = System.Windows.Forms.TextRenderer.MeasureText(t, f, new Size(a.Width / 2, 0), System.Windows.Forms.TextFormatFlags.WordBreak);
    int w = z.Width + (int)(px * 2), h = z.Height + (int)(px * 1.4); leg.Bounds = new Rectangle(a.Left + (a.Width - w) / 2, a.Bottom - h - (int)px, w, h);
    leg.Paint += delegate(object o, System.Windows.Forms.PaintEventArgs e) { using (Pen p = new Pen(Color.White, 2)) e.Graphics.DrawRectangle(p, 1, 1, w - 3, h - 3); System.Windows.Forms.TextRenderer.DrawText(e.Graphics, t, f, new Rectangle((int)px, 0, w - (int)(px * 2), h), Color.White, System.Windows.Forms.TextFormatFlags.WordBreak | System.Windows.Forms.TextFormatFlags.VerticalCenter | System.Windows.Forms.TextFormatFlags.HorizontalCenter); }; leg.Show();
  }
  // falso = alguem segurou o mouse no caminho
  static bool Anda(int x, int y) {
    P a, q; GetCursorPos(out a); double d = Math.Sqrt((x - a.X) * (double)(x - a.X) + (y - a.Y) * (double)(y - a.Y)), T = Math.Min(950, 380 + d * .7), cx = (a.X + x) / 2.0 - (y - a.Y) * .16, cy = (a.Y + y) / 2.0 + (x - a.X) * .16; int ux = a.X, uy = a.Y; System.Diagnostics.Stopwatch s = System.Diagnostics.Stopwatch.StartNew(); Passos = 0;
    while (true) { double v = Math.Min(1, s.ElapsedMilliseconds / T), e = v < .5 ? 4 * v * v * v : 1 - Math.Pow(-2 * v + 2, 3) / 2; GetCursorPos(out q); if (Math.Abs(q.X - ux) > 4 || Math.Abs(q.Y - uy) > 4) { Por = "passo " + Passos + ": " + ux + "," + uy + " -> " + q.X + "," + q.Y; return false; } SetCursorPos((int)((1 - e) * (1 - e) * a.X + 2 * (1 - e) * e * cx + e * e * x), (int)((1 - e) * (1 - e) * a.Y + 2 * (1 - e) * e * cy + e * e * y)); GetCursorPos(out q); ux = q.X; uy = q.Y; Passos++; if (v >= 1) return true; Respira(15); }
  }
  public static bool Mostra(double x, double y, double w, double h, string texto) {
    Legenda(texto); Anel(ref mol, new Rectangle((int)x - 9, (int)y - 9, (int)w + 18, (int)h + 18), false); Respira(60); if (!Anda((int)(x + Math.Min(w / 2, 90)), (int)(y + h / 2))) { Some(); return false; } P a, b; GetCursorPos(out a); Respira(380); GetCursorPos(out b); if (Math.Abs(a.X - b.X) > 4 || Math.Abs(a.Y - b.Y) > 4) { Por = "parado: " + a.X + "," + a.Y + " -> " + b.X + "," + b.Y; Some(); return false; }
    Visto = Passos + " passos, moldura " + mol.Bounds; mol.Dispose(); mol = null; Anel(ref onda, new Rectangle(b.X - 26, b.Y - 26, 52, 52), true); Respira(90); return true;
  }
  public static void Some() { Respira(160); foreach (NovaPorCima f in new NovaPorCima[] { mol, leg, onda }) if (f != null) f.Dispose(); mol = leg = onda = null; System.Windows.Forms.Application.DoEvents(); }
}
public static class NovaTela {
  delegate bool Cada(IntPtr h, IntPtr p); [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, D, B; } [StructLayout(LayoutKind.Sequential)] struct LI { public uint n, t; } [StructLayout(LayoutKind.Sequential)] struct P { public int X, Y; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Cada f, IntPtr p); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r); [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n); [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr d, uint f); [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e); [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LI l); [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p); [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f); [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l); [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c); [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr d, int x, int y, int w, int a, uint f);
  static uint meu = 0;
  public class J { public long H; public int Pid; public string Titulo, Classe; public R Rect; }
  public static void Pronta() { try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } }   // tela com zoom de 125%: as medidas de verdade, sem mexer na janela do programa
  public static J[] Janelas() { List<J> l = new List<J>(); EnumWindows(delegate(IntPtr h, IntPtr p) { int c; R r; if (!IsWindowVisible(h) || !GetWindowRect(h, out r)) return true; if (DwmGetWindowAttribute(h, 14, out c, 4) == 0 && c != 0) return true; if (!IsIconic(h) && (r.D - r.L < 60 || r.B - r.T < 40)) return true; StringBuilder t = new StringBuilder(300), k = new StringBuilder(120); GetWindowText(h, t, 300); GetClassName(h, k, 120); uint pid; GetWindowThreadProcessId(h, out pid); J j = new J(); j.H = h.ToInt64(); j.Pid = (int)pid; j.Titulo = t.ToString(); j.Classe = k.ToString(); j.Rect = r; l.Add(j); return true; }, IntPtr.Zero); return l.ToArray(); }
  public static string Foto(long hh, int max) { IntPtr h = new IntPtr(hh); R r; GetWindowRect(h, out r); int w = r.D - r.L, a = r.B - r.T; if (w < 1 || a < 1) return ""; using (Bitmap b = new Bitmap(w, a)) { using (Graphics g = Graphics.FromImage(b)) { IntPtr d = g.GetHdc(); PrintWindow(h, d, 2); g.ReleaseHdc(d); } double e = Math.Min(1.0, (double)max / Math.Max(w, a)); using (Bitmap c = new Bitmap(b, Math.Max(1, (int)(w * e)), Math.Max(1, (int)(a * e)))) using (System.IO.MemoryStream m = new System.IO.MemoryStream()) { c.Save(m, System.Drawing.Imaging.ImageFormat.Jpeg); return Convert.ToBase64String(m.ToArray()); } } }
  public static uint Ultimo() { LI l = new LI(); l.n = 8; GetLastInputInfo(ref l); return l.t; }
  public static void Marca() { System.Threading.Thread.Sleep(60); meu = Ultimo(); }
  public static string Conta() { return meu + " -> " + Ultimo() + " agora " + (uint)Environment.TickCount; } public static bool Mexeram() { return meu != 0 && Ultimo() != meu; }
  public static bool Frente(long hh) { IntPtr h = new IntPtr(hh); if (IsIconic(h)) ShowWindow(h, 9); for (int i = 0; i < 6 && GetForegroundWindow() != h; i++) { keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); SetForegroundWindow(h); System.Threading.Thread.Sleep(90); } SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 3); return GetForegroundWindow() == h; }
  public static bool Clique(long hh, int x, int y) { P p; p.X = x; p.Y = y; if (GetAncestor(WindowFromPoint(p), 2).ToInt64() != hh) return false; SetCursorPos(x, y); System.Threading.Thread.Sleep(60); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(40); mouse_event(4, 0, 0, 0, UIntPtr.Zero); return true; }
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref P p); public static int TopoDoConteudo(long h) { P p; p.X = 0; p.Y = 0; return ClientToScreen(new IntPtr(h), ref p) ? p.Y : int.MinValue; }
  public static void Tecla(byte k) { keybd_event(k, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(30); keybd_event(k, 0, 2, UIntPtr.Zero); }
  public static void Fecha(long h) { PostMessage(new IntPtr(h), 0x10, IntPtr.Zero, IntPtr.Zero); }
}
'@
  $NUNCA = '^(consent|logonui|lockapp|credentialuibroker|sechealthui|securityhealth\w*|powershell|powershell_ise|pwsh|cmd|conhost|windowsterminal|openconsole|regedit|mmc|taskmgr|systemsettings|keepass\w*|1password|bitwarden|lsass|winlogon)$'; $NAVEG = '^(brave|chrome|msedge|firefox|opera|vivaldi|iexplore)$'
  function PreparaTela { if (-not ('NovaTela' -as [type])) { Add-Type -AssemblyName System.Drawing, System.Windows.Forms; Add-Type -TypeDefinition $CSTELA -ReferencedAssemblies System.Drawing, System.Windows.Forms }; [NovaTela]::Pronta() }
  function MarcaTela($m) { PreparaTela; $S.telas = @{ antes = @([NovaTela]::Janelas() | ForEach-Object { $_.H }); t0 = Get-Date; nomes = @($m.programas | Where-Object { $_ } | ForEach-Object { "$_".ToLower() -replace '\.exe$', '' }) }; $S.itens = @{} }
  function JanelasDoPasso {
    foreach ($j in [NovaTela]::Janelas()) {
      if ($S.telas.antes -contains $j.H -or $j.Pid -eq $PID -or $j.Pid -eq $S.pai -or $j.Classe -match '^(Shell_\w+|Progman|WorkerW|tooltips_class32|SysShadow|#32768)$') { continue }
      $p = Get-Process -Id $j.Pid -ErrorAction SilentlyContinue; if (-not $p -or $p.ProcessName -match $NUNCA) { continue }; $n = $p.ProcessName.ToLower(); $novo = $false; try { $novo = $p.StartTime -ge $S.telas.t0.AddSeconds(-1) } catch {}
      if ($novo -or $S.telas.nomes -contains $n) { $j | Add-Member Programa $p.ProcessName -PassThru }
    }
  }
  function VeTela($m) {
    if (-not $S.telas) { return @{ janelas = @(); itens = @() } }; PreparaTela; $js = @(JanelasDoPasso); if (-not $js.Count) { return @{ janelas = @(); itens = @() } }
    $alvo = $js[0]; if ($m.janela) { $q = @($js | Where-Object { "$($_.H)" -eq "$($m.janela)" }); if ($q.Count) { $alvo = $q[0] } }; $problema = ''; $it = New-Object Collections.ArrayList; $vivos = @{}; $n = 0
    try {
      $topo = [NovaTela]::TopoDoConteudo($alvo.H); $lg = [math]::Max(1, $alvo.Rect.D - $alvo.Rect.L); $at = [math]::Max(1, $alvo.Rect.B - $alvo.Rect.T)
      foreach ($e in [NovaItem]::Ler($alvo.H, 140)) {
        if ($n -ge 90) { break }; $b = $e.Lugar; if (-not $b -or $b[1] + $b[3] / 2 -lt $topo) { continue }; $t = $e.Tipo; $nome = "$($e.Nome)" -replace '\s+', ' '; if (-not $nome -and $t -match '^(Text|Document|ListItem)$') { continue }
        $o = @{ n = $n; tipo = $t; nome = $nome.Substring(0, [math]::Min(400, $nome.Length)); lugar = @([math]::Round(($b[0] - $alvo.Rect.L) / $lg, 4), [math]::Round(($b[1] - $alvo.Rect.T) / $at, 4), [math]::Round($b[2] / $lg, 4), [math]::Round($b[3] / $at, 4)) }; if (-not $e.Ligado) { $o.desligado = $true }; if ($e.Senha) { $o.senha = $true }
        if ($t -match '^(CheckBox|RadioButton)$') { $o.marcado = $e.Marcado } elseif ($t -match '^(Edit|ComboBox)$' -and -not $o.senha) { $v = $e.Valor; $o.valor = $v.Substring(0, [math]::Min(400, $v.Length)) }
        $null = $it.Add($o); $vivos["$n"] = $e; $n++
      }
    } catch { $problema = "$($_.Exception.Message) $($_.InvocationInfo.ScriptLineNumber)" }
    $S.itens = @{ janela = $alvo.H; programa = $alvo.Programa; vivos = $vivos }; $f = ''; try { $f = [NovaTela]::Foto($alvo.H, 1100) } catch {}
    @{ janela = "$($alvo.H)"; erro = "$problema"; programa = $alvo.Programa; titulo = $alvo.Titulo; largura = $alvo.Rect.D - $alvo.Rect.L; altura = $alvo.Rect.B - $alvo.Rect.T; itens = @($it); foto = $f; janelas = @($js | ForEach-Object { @{ id = "$($_.H)"; titulo = $_.Titulo; programa = $_.Programa } }) }
  }
  function AgeTela($m) {
    PreparaTela; if ($m.liberado) { [NovaTela]::Marca(); if ($m.faz -eq 'nada') { return @{ ok = $true } } }
    if (-not $S.itens.janela -or "$($S.itens.janela)" -ne "$($m.janela)") { return @{ recusado = 'a tela mudou' } }; $h = $S.itens.janela; if (-not [NovaTela]::IsWindow([IntPtr]$h)) { return @{ recusado = 'a janela fechou' } }
    if ([NovaTela]::Mexeram()) { return @{ recusado = 'mexeram'; onde = "antes $([NovaTela]::Conta())" } }; $nav = $S.itens.programa -match $NAVEG
    if ($m.faz -eq 'tecla') { $k = @{ 'Enter' = 13; 'Tab' = 9; 'Esc' = 27; 'Espaco' = 32; 'Baixo' = 40; 'Cima' = 38 }["$($m.texto)"]; if (-not $k) { return @{ recusado = 'tecla nao permitida' } }; if ($nav -and $k -eq 13) { return @{ recusado = 'Enter no navegador' } }; if (-not [NovaTela]::Frente($h)) { return @{ recusado = 'nao consegui trazer a janela para a frente' } }; [NovaTela]::Tecla([byte]$k); [NovaTela]::Marca(); return @{ ok = $true } }
    if ($m.faz -eq 'ponto') { $r = New-Object NovaTela+R; $null = [NovaTela]::GetWindowRect([IntPtr]$h, [ref]$r); $x = $r.L + [int](($r.D - $r.L) * [double]$m.x); $y = $r.T + [int](($r.B - $r.T) * [double]$m.y); $null = [NovaTela]::Frente($h); if ($m.visivel -and -not [NovaMostra]::Mostra($x - 22, $y - 22, 44, 44, "$($m.porque)")) { return @{ recusado = 'mexeram' } }; $ok = [NovaTela]::Clique($h, $x, $y); if ($m.visivel) { [NovaMostra]::Some() }; [NovaTela]::Marca(); if ($ok) { return @{ ok = $true } } else { return @{ recusado = 'outra janela esta na frente' } } }
    $e = $S.itens.vivos["$($m.item)"]; if (-not $e) { return @{ recusado = 'esse item nao existe mais' } }; try { $nome = "$($e.Nome)" -replace '\s+', ' ' } catch { return @{ recusado = 'esse item nao existe mais' } }
    if ($nome.Substring(0, [math]::Min(400, $nome.Length)) -ne "$($m.nome)") { return @{ recusado = 'a tela mudou' } }; if (-not $e.Ligado) { return @{ recusado = 'o item esta desligado' } }; if ($e.Senha) { return @{ recusado = 'campo de senha' } }
    $visto = ''; if ($m.visivel -and ($b = $e.Lugar)) { $null = [NovaTela]::Frente($h); if (-not [NovaMostra]::Mostra($b[0], $b[1], $b[2], $b[3], "$($m.porque)")) { return @{ recusado = 'mexeram'; onde = "no caminho $([NovaMostra]::Por)" } }; $visto = [NovaMostra]::Visto }
    $feito = $false
    try {
      switch ("$($m.faz)") {
        { $_ -in 'marcar', 'desmarcar' } { $q = $_ -eq 'marcar'; if ($e.Marcado -eq $q) { $feito = $true } elseif ($e.TemMarca) { $feito = $e.Troca() } elseif ($q) { $feito = $e.Escolhe() } }
        'escolher' { $feito = $e.Escolhe() }
        'escrever' { if ($nav) { return @{ recusado = 'nao escrevo no navegador' } }; if ($e.Escreve("$($m.texto)")) { $feito = $true } else { return @{ recusado = 'esse campo nao aceita texto' } } }
        'clicar' { $feito = $e.Aperta() }
        default { return @{ recusado = 'acao desconhecida' } }
      }
    } catch { $feito = $false }
    if (-not $feito) { $b = $e.Lugar; if (-not $b) { return @{ recusado = 'o item nao esta visivel' } }; $null = [NovaTela]::Frente($h); if (-not [NovaTela]::Clique($h, [int]($b[0] + $b[2] / 2), [int]($b[1] + $b[3] / 2))) { return @{ recusado = 'outra janela esta na frente' } } }
    if ($visto) { [NovaMostra]::Some() }; [NovaTela]::Marca(); @{ ok = $true; visto = $visto }
  }
  function Tela($m) { $r = try { if ($m.t -eq 'agir' -and $m.visivel) { PreparaTela }; switch ($m.t) { 'ver' { VeTela $m } 'agir' { AgeTela $m } 'fechar' { if ($S.telas) { foreach ($j in @(JanelasDoPasso)) { [NovaTela]::Fecha($j.H) } }; @{ ok = $true } } } } catch { @{ recusado = "$($_.Exception.Message)" } }; $r.id = $m.id; $r }
  function Foto { Add-Type -AssemblyName System.Drawing, System.Windows.Forms; $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object Drawing.Bitmap $r.Width, $r.Height; $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size); $w = [Math]::Min(1600, $r.Width); $c = New-Object Drawing.Bitmap $b, $w, ([int]($r.Height * $w / $r.Width)); $ms = New-Object IO.MemoryStream; $c.Save($ms, [Drawing.Imaging.ImageFormat]::Jpeg); $g.Dispose(); $b.Dispose(); $c.Dispose(); [Convert]::ToBase64String($ms.ToArray()) }
  # os arquivos da tela azul: so os .dmp pequenos da pasta do Windows, em pedacos, e so quando a NOVA pede (ele autorizou)
  function Quedas($m) {
    $d = $S.pastaQuedas; if (-not $d) { $d = [Environment]::ExpandEnvironmentVariables("$((Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CrashControl' -ErrorAction SilentlyContinue).MinidumpDir)"); if (-not $d) { $d = "$env:SystemRoot\Minidump" } }
    if (-not $m.nome) { $S.gz = $null; if (-not (Test-Path $d)) { $l = @() } else { $l = @(Get-ChildItem $d -Filter *.dmp -File -ErrorAction Stop | Sort-Object LastWriteTime -Descending | Select-Object -First 8) }; $g = Get-Item "$env:SystemRoot\MEMORY.DMP" -ErrorAction SilentlyContinue
      return @{ arquivos = @($l | ForEach-Object { @{ nome = $_.Name; bytes = $_.Length; quando = $_.LastWriteTimeUtc.ToString('o') } }); grande = [bool]$g } }
    if ("$($m.nome)" -notmatch '^[\w .-]+\.dmp$') { throw 'nome estranho' }
    if (-not $S.gz -or $S.gzNome -ne $m.nome) { $f = [IO.File]::Open((Join-Path $d $m.nome), 'Open', 'Read', 'ReadWrite'); try { if ($f.Length -gt 60MB) { throw 'arquivo grande demais' }; $ms = New-Object IO.MemoryStream; $z = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionMode]::Compress); $f.CopyTo($z); $z.Close() } finally { $f.Close() }; $S.gz = $ms.ToArray(); $S.gzNome = "$($m.nome)" }
    $n = [Math]::Min(400000, $S.gz.Length - [int]$m.de); @{ total = $S.gz.Length; parte = [Convert]::ToBase64String($S.gz, [int]$m.de, $n) }
  }
  function EhAdmin { try { (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) } catch { $false } }
  function NovaPasta([bool]$adm) {
    if ($adm -and $env:OS -eq 'Windows_NT') { $d = Join-Path $env:ProgramData ('NOVA-Tecnico-' + [Guid]::NewGuid().ToString('N')); $x = New-Object Security.AccessControl.DirectorySecurity; $x.SetSecurityDescriptorSddlForm('O:BAD:PAI(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)'); if ($PSVersionTable.PSVersion.Major -lt 6) { $null = [IO.Directory]::CreateDirectory($d, $x) } else { $null = New-Item -ItemType Directory $d; Set-Acl $d $x } }
    else { $d = Join-Path ([IO.Path]::GetTempPath()) ('nova-tecnico-' + [Guid]::NewGuid().ToString('N')); $null = New-Item -ItemType Directory $d }
    $d
  }

  # ---------- computador da loja: conecta sem codigo na proxima vez. A chave fica cifrada para este usuario do Windows; o programa continua sendo aberto a mao ----------
  $LOJA = Join-Path $(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [IO.Path]::GetTempPath() }) 'NOVA-Loja'; $LOJA = Join-Path $LOJA 'loja.dat'
  function GravaLoja($c, $k) { $null = New-Item -ItemType Directory (Split-Path $LOJA) -Force; $b = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json @{ c = $c; k = $k } -Compress)); if ($env:OS -eq 'Windows_NT') { Add-Type -AssemblyName System.Security; $b = [Security.Cryptography.ProtectedData]::Protect($b, $null, 'CurrentUser') }; [IO.File]::WriteAllBytes($LOJA, $b) }
  function LeLoja { if (-not (Test-Path $LOJA)) { return }; try { $b = [IO.File]::ReadAllBytes($LOJA); if ($env:OS -eq 'Windows_NT') { Add-Type -AssemblyName System.Security; $b = [Security.Cryptography.ProtectedData]::Unprotect($b, $null, 'CurrentUser') }; [Text.Encoding]::UTF8.GetString($b) | ConvertFrom-Json } catch {} }
  function ChaveLoja([string]$k, [string]$sid) { $h = New-Object Security.Cryptography.HMACSHA512(, [Convert]::FromBase64String($k)); , $h.ComputeHash($enc.GetBytes('nova-tecnico-loja' + $sid)) }

  # ---------- o laco ----------
  # a distancia: por que a ponte recusou, e quando parar de tentar (janela esquecida aberta gastaria a cota do dia)
  function Motivo($e) { $x = $e.Exception; while ($x -and -not ($x -is [Net.WebException])) { $x = $x.InnerException }; $S.http = 0; if ($x -and $x.Response) { $S.http = [int]$x.Response.StatusCode; try { $x.Response.Close() } catch {} } }
  function Desiste($desde) { $q = ((Get-Date) - $desde).TotalSeconds; if ($S.http -eq 429 -or ($S.http -eq 410 -and (-not $S.ligado -or $q -gt 60)) -or $q -gt 600) { $S.estado = 'acabou'; $S.tchau = $true; return $true }; $false }
  # nada e lido nem executado antes de a pessoa clicar em Permitir nesta janela
  function Permissao {
    if ($env:NOVA_TESTE_PERMITE -and $S.semJanela) { $S.permitiu = $env:NOVA_TESTE_PERMITE }; $t0 = Get-Date; $ult = $t0; $S.estado = 'permitir'
    while (-not $S.permitiu -and -not $S.sair) { Start-Sleep -Milliseconds 200; if (((Get-Date) - $ult).TotalSeconds -ge 25) { $ult = Get-Date; $r = Fala @{ t = 'espera' }; if ($r.t -eq 'adeus') { $S.sair = $true; $S.tchau = $true; $S.estado = 'acabou'; return } } }
    if ($S.sair) { return }; if ($S.permitiu -ne 'sim') { $null = Fala @{ t = 'espera'; permitiu = $false }; $S.sair = $true; $S.tchau = $true; $S.estado = 'negou' }
  }
  function Laco {
    $S.pasta = NovaPasta ($S.papel -eq 'a'); $adm = EhAdmin; $pend = $null; $falhas = 0; $semLoja = 0; $sumiu = Get-Date
    while (-not $S.sair) {
      if ($S.papel -eq 'a' -and $S.pai -and -not (Get-Process -Id $S.pai -ErrorAction SilentlyContinue)) { break }
      try {
        if (-not $S.end) { $S.estado = 'procurando'; foreach ($e in @($S.ends)) { try { $r = Pede $e 'ping'; $r.Timeout = $(if ($S.longe) { 12000 } else { 2500 }); $x = $r.GetResponse(); $x.Close(); $S.end = $e; break } catch { if ($S.longe) { Motivo $_ } } }; if (-not $S.end) { $S.estado = 'sem_rede'; if ($S.longe) { if (Desiste $sumiu) { break }; $falhas++; Start-Sleep ([Math]::Min(15, 2 + $falhas * 2)) } else { Start-Sleep 2 }; continue } }
        if ($S.longe -and -not $S.ligado) { $S.estado = 'codigo' }   # a ponte respondeu; o primeiro pedido fica aberto ate o codigo ser digitado
        $ola = @{ t = $(if ($S.ligado) { 'espera' } else { 'ola' }); admin = $adm; pc = [Environment]::MachineName; usuario = [Environment]::UserName; win = [Environment]::OSVersion.Version.ToString(); voltou = [bool]$S.voltou }
        if ($S.resposta) { $ola.admin_resposta = $S.resposta; $S.resposta = '' }; if ($S.longe -and $S.permitiu -eq 'sim') { $ola.permitiu = $true }
        $m = if ($pend) { Fala $pend } else { Fala $ola }; $pend = $null; $falhas = 0; $sumiu = Get-Date
        if (-not $m) { if ($S.loja -and -not $S.ligado) { $semLoja++; if ($semLoja -ge 3) { $S.loja = ''; $S.sid = $S.codSid; $S.k = $S.codK } } else { $S.estado = 'codigo' }; Start-Sleep -Milliseconds 1500; continue }
        $S.ligado = $true; $S.voltou = $false; if ($m.dono) { $S.dono = "$($m.dono)" }; if ($S.longe -and $S.permitiu -ne 'sim') { if ($m.t -eq 'adeus') { $S.sair = $true; $S.tchau = $true; $S.estado = 'acabou' } else { Permissao }; continue }; $S.estado = 'ligado'; $S.texto = "$($m.texto)"; $S.recolhe = [bool]$m.recolhe
        switch ($m.t) {
          'rodar' { $pend = Roda $m }
          'foto' { try { $pend = @{ t = 'fim'; id = $m.id; codigo = 0; foto = (Foto) } } catch { $pend = @{ t = 'fim'; id = $m.id; codigo = 1; saida = "$($_.Exception.Message)" } } }
          'quedas' { try { $pend = @{ t = 'fim'; id = $m.id; codigo = 0; quedas = (Quedas $m) } } catch { $pend = @{ t = 'fim'; id = $m.id; codigo = 1; saida = "$($_.Exception.Message)" } } }
          { $_ -in 'ver', 'agir', 'fechar' } { $pend = @{ t = 'fim'; id = $m.id; tela = (Tela $m) } }
          'confiar' { try { if ($m.cid) { GravaLoja $m.cid $m.chave } else { Remove-Item $LOJA -Force -ErrorAction SilentlyContinue }; $pend = @{ t = 'fim'; id = $m.id; codigo = 0 } } catch { $pend = @{ t = 'fim'; id = $m.id; codigo = 1; saida = "$($_.Exception.Message)" } } }
          'elevar' { $S.elevar = $true }
          'reiniciar' { $S.reiniciar = $true; $null = Fala @{ t = 'indo' }; $S.sair = $true }
          'adeus' { $S.sair = $true; $S.tchau = $true; if ($S.papel -eq 'u' -and $S.longe) { $S.estado = 'acabou' } }
        }
      } catch {
        $falhas++; $S.erro = "$($_.Exception.Message)"; if ($S.papel -eq 'a' -and ((Get-Date) - $sumiu).TotalSeconds -gt 180) { break }
        if ($S.ligado) { $S.estado = 'caiu' }; if ($falhas -ge 3) { $S.end = '' }; if ($S.longe) { Motivo $_; if (Desiste $sumiu) { break }; Start-Sleep ([Math]::Min(10, 1 + $falhas)) } else { Start-Sleep 2 }
      }
    }
    if ($S.ligado -and -not $S.tchau -and -not $S.reiniciar) { try { $null = Fala @{ t = 'tchau' } 4 } catch {} }
    for ($i = 0; $i -lt 12 -and (Test-Path $S.pasta); $i++) { try { Remove-Item $S.pasta -Recurse -Force -ErrorAction Stop } catch { Start-Sleep -Milliseconds 400 } }; $S.fimEm = Get-Date; $S.acabou = $true
  }
}

# ---------- comeco ----------
$S = [hashtable]::Synchronized(@{ ends = $ENDERECOS; end = ''; sid = ''; papel = 'u'; k = $null; n = 0; estado = 'procurando'; texto = ''; passo = ''; parar = $false; sair = $false; resposta = ''; pai = $Pai; ligado = $false; voltou = $false; dono = ''; erro = ''; telas = $null; itens = @{}; recolhe = $false; foiParaOCanto = $false; loja = ''; codSid = ''; codK = $null; gz = $null; gzNome = ''; pastaQuedas = ''; longe = $false; permitiu = ''; http = 0; semJanela = [bool]$SemJanela; arq = "$env:NOVA_ARQ"; loja_nome = $LOJA_NOME })
$S.longe = [bool](@($S.ends) -match '^https?://')
$AQUI = $MyInvocation.MyCommand.Path
if ($Admin) {   # a copia com permissao de administrador: sem janela propria, quem mostra tudo e a janela principal; morre com ela
  $p = $Admin.Split('|'); $S.papel = 'a'; $S.sid = $p[0]; $S.k = [Convert]::FromBase64String($p[1]); $S.ends = $p[2].Split(','); $S.ligado = $true; $S.longe = $p[2] -match '^https?://'; $S.permitiu = 'sim'; . $NUCLEO; Laco; exit
}
if ($Voltar) {   # depois de reiniciar: a conexao guardada (cifrada para este usuario do Windows) vale uma vez so
  try { Add-Type -AssemblyName System.Security; $g = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($Voltar), $null, 'CurrentUser')) | ConvertFrom-Json; $S.sid = $g.sid; $S.k = [Convert]::FromBase64String($g.k); $S.ends = @($g.ends); $S.longe = [bool](@($g.ends) -match '^https?://'); if ($S.longe) { $S.permitiu = 'sim'; $S.arq = "$($g.arq)"; $S.loja_nome = "$($g.nome)" }; $S.voltou = $true; $S.ligado = $true } catch { exit } finally { Remove-Item $Voltar -Force -ErrorAction SilentlyContinue }
}
. $NUCLEO
if (-not $S.k) {
  $comCod = [bool]$Codigo
  $r = [Security.Cryptography.RandomNumberGenerator]::Create(); $b = New-Object byte[] 16; $r.GetBytes($b); $S.sid = ($b[0..7] | ForEach-Object { $_.ToString('x2') }) -join ''; $alf = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  if (-not $Codigo -and $S.longe) { $b2 = New-Object byte[] 12; $r.GetBytes($b2); $Codigo = (($b2 | ForEach-Object { $alf[$_ -band 31] }) -join '').Insert(8, '-').Insert(4, '-') }   # pela internet o codigo e maior
  if (-not $Codigo) { $Codigo = (($b[8..15] | ForEach-Object { $alf[$_ -band 31] }) -join '').Insert(4, '-') }; $S.k = Chaves $Codigo $S.sid
  if (-not $comCod -and -not $S.longe) { $g = LeLoja; if ($g -and $g.k) { $S.codSid = $S.sid; $S.codK = $S.k; $b = New-Object byte[] 8; $r.GetBytes($b); $S.sid = ($b | ForEach-Object { $_.ToString('x2') }) -join ''; $S.k = ChaveLoja $g.k $S.sid; $S.loja = "$($g.c)" } }
}
if ($SemJanela) { $S.pastaQuedas = $env:NOVA_TESTE_QUEDAS; "CODIGO $Codigo"; Laco; exit }   # so para os testes automaticos

Add-Type -AssemblyName System.Windows.Forms, System.Drawing; [Windows.Forms.Application]::EnableVisualStyles()
# sem janela, nada roda: se a janela nao puder ser montada, o programa avisa e fecha
trap { try { [IO.File]::WriteAllText((Join-Path $env:TEMP 'NOVA-Tecnico-erro.txt'), "$_`n$($_.InvocationInfo.PositionMessage)"); $S.sair = $true; $null = [Windows.Forms.MessageBox]::Show("O programa não abriu: $_", 'NOVA Técnico') } catch {}; exit 1 }
$ErrorActionPreference = 'Stop'
$f = New-Object Windows.Forms.Form; $f.Text = 'NOVA Técnico'; $f.ClientSize = New-Object Drawing.Size 430, 330; $f.BackColor = 'White'; $f.ForeColor = 'Black'; $f.FormBorderStyle = 'FixedSingle'; $f.MaximizeBox = $false; $f.StartPosition = 'Manual'; $w = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea; $f.Location = New-Object Drawing.Point ($w.Right - 460), ($w.Bottom - 380); $f.TopMost = $true; $f.AutoScaleMode = 'Dpi'
function Fonte([single]$tam, [bool]$neg) { $e = [Drawing.FontStyle]::Regular; if ($neg) { $e = [Drawing.FontStyle]::Bold }; New-Object Drawing.Font -ArgumentList ([string]'Segoe UI'), ([single]$tam), ([Drawing.FontStyle]$e) }
function Rot($y, $h, $tam, $neg) { $l = New-Object Windows.Forms.Label; $l.Location = New-Object Drawing.Point 20, $y; $l.Size = New-Object Drawing.Size 390, $h; $l.Font = Fonte $tam $neg; $f.Controls.Add($l); $l }
$topo = New-Object Windows.Forms.Label; $topo.Dock = 'Top'; $topo.Height = 44; $topo.BackColor = 'Black'; $topo.ForeColor = 'White'; $topo.Text = '   NOVA Técnico'; $topo.TextAlign = 'MiddleLeft'; $topo.Font = Fonte 13 $true; $f.Controls.Add($topo)
$l1 = Rot 58 26 11 $true; $l2 = Rot 86 58 27 $true; $l3 = Rot 148 78 10.5 $false
$tx = New-Object Windows.Forms.TextBox; $tx.Location = New-Object Drawing.Point 22, 228; $tx.Size = New-Object Drawing.Size 250, 28; $tx.Font = Fonte 11 $false; $tx.Visible = $false; $f.Controls.Add($tx)
function Bot($t, $x, $y, $lar, $cheio, $acao) { $b = New-Object Windows.Forms.Button; $b.Text = $t; $b.Location = New-Object Drawing.Point $x, $y; $b.Size = New-Object Drawing.Size $lar, 40; $b.FlatStyle = 'Flat'; $b.Font = Fonte 10 $true; if ($cheio) { $b.BackColor = 'Black'; $b.ForeColor = 'White' }; $b.Add_Click($acao); $f.Controls.Add($b); $b }
$bt = Bot 'Tentar' 280 222 130 $true { if ($tx.Text.Trim() -match '^[\w.-]+(:\d+)?$') { $e = $tx.Text.Trim(); if ($e -notmatch ':') { $e += ':47814' }; $S.ends = @($e) + @($S.ends) } }; $bt.Visible = $false
$bp = Bot 'Parar' 20 275 120 $true { $S.parar = $true }; $bp.Visible = $false
$bd = Bot 'Gravar diagnóstico' 20 275 190 $false {
  $bd.Enabled = $false; $bd.Text = 'Lendo...'; [Windows.Forms.Application]::DoEvents()
  try { $pasta = if ($env:NOVA_ARQ) { Split-Path $env:NOVA_ARQ } else { [Environment]::GetFolderPath('Desktop') }; $S2 = $S; $x = & ([scriptblock]::Create($BASE)) | Out-String -Width 200; $n = Join-Path $pasta ('NOVA-diagnostico-' + (Get-Date -Format 'yyyyMMdd-HHmm') + '.json'); [IO.File]::WriteAllText($n, (ConvertTo-Json @{ nova_diagnostico = 1; pc = [Environment]::MachineName; usuario = [Environment]::UserName; base = $x }), (New-Object Text.UTF8Encoding $false)); $null = [Windows.Forms.MessageBox]::Show("Gravei em:`n$n`n`nLeve até o computador da NOVA e abra lá, no Técnico.", 'NOVA Técnico') } catch { $null = [Windows.Forms.MessageBox]::Show("Não consegui gravar: $($_.Exception.Message)", 'NOVA Técnico') }
  $bd.Enabled = $true; $bd.Text = 'Gravar diagnóstico' }
$bs = Bot 'Desconectar' 290 275 120 $false { $f.Close() }
$bsim = Bot 'Permitir' 20 275 150 $true { $S.permitiu = 'sim' }; $bnao = Bot 'Não permitir' 180 275 150 $false { $S.permitiu = 'nao' }; $bsim.Visible = $bnao.Visible = $false
$quem = $(if ($S.loja_nome) { $S.loja_nome } else { 'loja' })
$altura = $f.ClientSize.Height; $tm = New-Object Windows.Forms.Timer; $tm.Interval = 300
$tm.Add_Tick({
  if ($S.elevar) { $S.elevar = $false; $l1.Text = 'O Windows vai pedir a sua permissão'; $l3.Text = 'Responda Sim para a NOVA poder fazer o que você autorizou.'; [Windows.Forms.Application]::DoEvents()
    try { $arg = $S.sid + '|' + [Convert]::ToBase64String($S.k) + '|' + ((@($S.end) + @($S.ends) | Where-Object { $_ } | Select-Object -Unique) -join ','); Start-Process (Get-Process -Id $PID).Path -Verb RunAs -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$AQUI`" -Admin `"$arg`" -Pai $PID"; $S.resposta = 'sim' } catch { $S.resposta = 'nao' } }
  $on = $S.ligado; $roda = [bool]$S.passo; $l2.Visible = -not $on; $bp.Visible = $roda; $bd.Visible = -not $on; $tx.Visible = $bt.Visible = ($S.estado -eq 'sem_rede')
  if ($S.longe) {   # atendimento pela internet: quem esta lendo esta janela e o cliente
    $bd.Visible = $tx.Visible = $bt.Visible = $false; $ped = $S.estado -eq 'permitir' -and -not $S.permitiu; $bsim.Visible = $bnao.Visible = $ped; $bs.Visible = -not $ped; $alto = $ped -or $on -or $S.estado -in 'acabou', 'negou', 'sem_rede'; $l2.Visible = -not $alto
    $l1.Size = New-Object Drawing.Size 390, $(if ($ped) { 48 } else { 26 }); if ($ped) { $l1.BringToFront() }; $l3.Location = New-Object Drawing.Point 20, $(if ($ped) { 110 } elseif ($alto) { 92 } else { 148 }); $l3.Size = New-Object Drawing.Size 390, $(if ($alto) { 162 } else { 100 })
    if ($ped) { $l1.Text = "Deixar a $quem mexer neste computador?"; $l3.Text = "Vai poder: ver como o Windows está, mudar configurações, instalar programas e ver as janelas do conserto.`n`nNão vai poder: ver suas senhas, entrar em contas ou no banco.`n`nEsta janela fica sempre à vista. Fechou, acabou o acesso." }
    elseif ($S.estado -eq 'negou') { $l1.Text = 'Você não permitiu'; $l3.Text = 'Nada foi lido nem mudado neste computador. Pode fechar.' }
    elseif ($S.estado -eq 'acabou') { $l1.Text = $(if ($on) { 'O acesso acabou' } elseif ($S.http -eq 429) { 'O atendimento parou por hoje' } else { 'Este link não vale mais' }); $l3.Text = $(if ($on) { "A $quem não tem mais acesso, e o programa é apagado deste computador ao fechar." } else { "Fale com a $quem." }) }
    elseif ($on) { $l1.Text = $(if ($S.estado -eq 'caiu' -or $S.estado -eq 'sem_rede') { 'A conexão caiu. Tentando de novo...' } else { "Conectado à $quem" }); $l3.Text = $(if ($S.estado -eq 'caiu' -or $S.estado -eq 'sem_rede') { 'Pode deixar aberto. Continua sozinho quando a internet voltar.' } elseif ($roda) { 'Agora: ' + $S.passo } elseif ($S.texto) { $S.texto } else { 'Esperando. Nada está sendo mudado.' }) }
    elseif ($S.estado -eq 'sem_rede') { $l1.Text = $(if ($S.http -eq 503) { "A $quem não está atendendo agora" } else { 'Sem conexão com a ' + $quem }); $l3.Text = 'Confira a internet deste computador e deixe esta janela aberta. Tento de novo sozinho.' }
    else { $l1.Text = "Passe este código para a $quem"; if ($l2.Font.Size -gt 25) { $l2.Font = Fonte 24 $true }; $l2.Text = $Codigo; $l3.Text = $(if ($S.estado -eq 'procurando') { 'Conectando...' } else { "Nada sai deste computador antes de a $quem digitar o código e você permitir." }) }
  }
  elseif ($S.estado -eq 'sem_rede') { $l1.Text = 'Não achei a NOVA na rede'; $l2.Visible = $false; $l3.Text = 'Os dois computadores precisam estar na mesma rede, com a tela Técnico aberta na NOVA. Se souber o endereço, escreva aqui:' }
  elseif (-not $on -and $S.loja) { $l1.Text = 'Conectando à NOVA da loja'; $l2.Visible = $false; $l3.Text = 'Este computador foi liberado antes. Não precisa de código.' }
  elseif (-not $on) { $l1.Text = 'Digite este código na NOVA'; $l2.Text = $Codigo; $l3.Text = $(if ($S.estado -eq 'procurando') { 'Procurando a NOVA na rede...' } else { 'Achei a NOVA. Nada sai deste computador antes de o código ser digitado lá.' }) }
  else { $l1.Text = $(if ($S.estado -eq 'caiu') { 'A conexão caiu. Tentando de novo...' } elseif ($S.dono) { 'Conectado ao computador de ' + $S.dono } else { 'Conectado à NOVA' }); $l3.Location = New-Object Drawing.Point 20, 92; $l3.Size = New-Object Drawing.Size 390, 170; $l3.Text = $(if ($roda) { 'Agora: ' + $S.passo } elseif ($S.texto) { $S.texto } else { 'Esperando. Nada está sendo mudado.' }) }
  if ([bool]$S.recolhe -ne $S.foiParaOCanto) { $S.foiParaOCanto = [bool]$S.recolhe; $f.TopMost = $true; $f.ClientSize = New-Object Drawing.Size $f.ClientSize.Width, $(if ($S.recolhe) { $topo.Height } else { $altura }); $topo.Font = Fonte $(if ($S.recolhe) { 10 } else { 13 }) $true; if (-not $S.recolhe) { $topo.Text = '   NOVA Técnico' }; $f.Location = $(if ($S.recolhe) { New-Object Drawing.Point $w.Left, ($w.Bottom - $f.Height) } else { New-Object Drawing.Point ($w.Right - $f.Width - 14), ($w.Bottom - $f.Height - 14) }) }
  if ($S.recolhe) { $topo.Text = '   NOVA: ' + $l3.Text }   # recolhida, vira so uma faixa no canto, para nao tapar o programa
  if ($S.acabou -and $S.longe -and $S.estado -in 'acabou', 'negou' -and ((Get-Date) - $S.fimEm).TotalSeconds -lt 60) { $bs.Text = 'Fechar'; $bs.Visible = $true } elseif ($S.acabou) { $tm.Stop(); $f.Close() }
})
$rs = [runspacefactory]::CreateRunspace(); $rs.Open(); $rs.SessionStateProxy.SetVariable('S', $S); $ps = [powershell]::Create(); $ps.Runspace = $rs; $null = $ps.AddScript($NUCLEO.ToString() + "`nLaco"); $null = $ps.BeginInvoke()
$f.Add_Shown({ $tm.Start(); $f.Activate() }); $f.Add_FormClosing({ $S.sair = $true; $S.parar = $true }); [Windows.Forms.Application]::Run($f)
$t0 = Get-Date; while (-not $S.acabou -and ((Get-Date) - $t0).TotalSeconds -lt 8) { Start-Sleep -Milliseconds 100 }
if ($S.reiniciar) {
  Add-Type -AssemblyName System.Security; $d = Join-Path $env:LOCALAPPDATA 'NOVA-Tecnico'; $null = New-Item -ItemType Directory $d -Force; Copy-Item $AQUI (Join-Path $d 'NOVA-Tecnico.ps1') -Force
  $g = ConvertTo-Json @{ sid = $S.sid; k = [Convert]::ToBase64String($S.k); ends = @(@($S.end) + @($S.ends) | Where-Object { $_ } | Select-Object -Unique); arq = $S.arq; nome = $S.loja_nome }; [IO.File]::WriteAllBytes((Join-Path $d 'volta.dat'), [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($g), $null, 'CurrentUser'))
  $r1 = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'; if (-not (Test-Path $r1)) { $null = New-Item $r1 }
  Set-ItemProperty $r1 'NOVA-Tecnico' "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"$d\NOVA-Tecnico.ps1`" -Voltar `"$d\volta.dat`""
  & shutdown.exe /r /t 15 /c 'NOVA Tecnico: reiniciando para terminar o que foi autorizado.'
} else { Remove-Item (Join-Path $env:LOCALAPPDATA 'NOVA-Tecnico') -Recurse -Force -ErrorAction SilentlyContinue }
if ((Split-Path $AQUI -Leaf) -match '^NOVA-Tecnico-(\d+|local)\.ps1$') { Remove-Item $AQUI -Force -ErrorAction SilentlyContinue }
if ($S.longe -and $S.ligado -and -not $S.reiniciar -and $S.arq -and (Split-Path $S.arq -Leaf) -match '^NOVA-Tecnico( ?\(\d+\))?\.cmd$') { Remove-Item $S.arq -Force -ErrorAction SilentlyContinue }   # pela internet, o que a pessoa baixou some no fim

<# NOVA Tecnico: o programinha que roda no computador que precisa de ajuda (src/tecnico.js e quem fala com ele).
   Janela sempre visivel, codigo de conexao novo a cada vez, tudo cifrado, nada fica instalado. So conversa com a NOVA de quem digitou o codigo.
   Comando de investigacao passa pela conferencia SoLe (arvore do proprio PowerShell): se mudar qualquer coisa, e recusado aqui. #>
param([string]$Admin = '', [string]$Voltar = '', [string]$Codigo = '', [int]$Pai = 0, [switch]$SemJanela)
$ENDERECOS = @()   #ENDERECOS#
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
        if ($c -notmatch '^(?i)(Get|Test|Select|Where|Sort|Group|Measure|Format|Compare|Resolve|ConvertTo|ConvertFrom|Find)-\w+$|^(?i)(Out-String|Out-Null|Write-Output|Write-Host|Join-Path|Split-Path|ForEach-Object)$') { return "$c pode mudar o computador" }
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
  function Posta([string]$end, [string]$corpo, [int]$seg) {
    $r = [Net.WebRequest]::Create("http://$end/nova-tecnico"); $r.Method = 'POST'; $r.ContentType = 'application/json'; $r.Proxy = $null; $r.Timeout = $seg * 1000; $r.ReadWriteTimeout = $seg * 1000; $b = $enc.GetBytes($corpo); $r.ContentLength = $b.Length
    $o = $r.GetRequestStream(); $o.Write($b, 0, $b.Length); $o.Close(); $s = $r.GetResponse(); $l = New-Object IO.StreamReader($s.GetResponseStream(), $enc); $x = $l.ReadToEnd(); $l.Close(); $s.Close(); $x
  }
  function Fala($msg, [int]$seg = 35) {
    $S.n = [Math]::Max([long]$S.n + 1, [long]([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalMilliseconds); $msg['n'] = $S.n; $msg['ver'] = '1'
    $corpo = ConvertTo-Json @{ v = 1; s = $S.sid; p = $S.papel; d = (Sela $S.k ('c' + $S.papel) (ConvertTo-Json $msg -Depth 6 -Compress)) } -Compress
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
'@
  function Roda($m) {
    $ruim = ''; if ($m.so_leitura) { $ruim = SoLe $m.comando; if ($ruim) { return @{ t = 'fim'; id = $m.id; recusado = $ruim; codigo = -1; saida = '' } } }
    $id = "$($m.id)" -replace '\W', ''; $ps = Join-Path $S.pasta "$id.ps1"; $sai = Join-Path $S.pasta "$id.out"; $err = Join-Path $S.pasta "$id.err"
    $modo = if ($m.so_leitura -or $m.base) { 'Continue' } else { 'Stop' }; $cmd = if ($m.base) { $BASE } else { "$($m.comando)" }
    $txt = "`$ErrorActionPreference='$modo'; `$ProgressPreference='SilentlyContinue'; `$env:NOVA_PASTA='$($S.pasta -replace "'", "''")'`ntry { [Console]::OutputEncoding = New-Object Text.UTF8Encoding `$false } catch {}; `$OutputEncoding = New-Object Text.UTF8Encoding `$false; [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072`n$(if ($modo -eq 'Stop') { $AJUDAS })`n`$global:LASTEXITCODE = 0`ntry { & {`n$cmd`n} 2>&1 | Out-String -Width 200 -Stream } catch { 'ERRO: ' + `$_.Exception.Message; exit 1 }`nif (`$LASTEXITCODE) { exit `$LASTEXITCODE }`n"
    [IO.File]::WriteAllText($ps, $txt, (New-Object Text.UTF8Encoding $true)); $exe = (Get-Process -Id $PID).Path; if ($exe -notmatch '(powershell|pwsh)') { $exe = 'powershell.exe' }
    $o = @{ FilePath = $exe; PassThru = $true; RedirectStandardOutput = $sai; RedirectStandardError = $err; ArgumentList = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$ps`"" }; if ($env:OS -eq 'Windows_NT') { $o.WindowStyle = 'Hidden' }
    $p = Start-Process @o; $null = $p.Handle; $t0 = Get-Date; $lim = [Math]::Max(10, [int]$m.seg); $S.passo = "$($m.titulo)"; $ult = $t0; $parou = ''
    $le = { param($f) try { $fs = [IO.File]::Open($f, 'Open', 'Read', 'ReadWrite'); $sr = New-Object IO.StreamReader($fs, $enc); $q = $sr.ReadToEnd(); $sr.Close(); $q } catch { '' } }
    while (-not $p.HasExited) {
      Start-Sleep -Milliseconds 250; $ag = Get-Date
      if (($ag - $t0).TotalSeconds -gt $lim) { $parou = 'tempo' } elseif ($S.parar) { $parou = 'parado' }
      elseif (($ag - $ult).TotalSeconds -ge 3) { $ult = $ag; $q = & $le $sai; if ($q.Length -gt 1500) { $q = $q.Substring($q.Length - 1500) }; try { $r = Fala @{ t = 'andando'; id = $m.id; saida = $q } 15; if ($r -and $r.t -eq 'parar') { $parou = 'parado' } elseif ($r -and $r.t -eq 'adeus') { $parou = 'parado'; $S.sair = $true } } catch {} }
      if ($parou) { try { if ($env:OS -eq 'Windows_NT') { & taskkill.exe /pid $p.Id /t /f 2>&1 | Out-Null } else { $p.Kill() } } catch {}; $null = $p.WaitForExit(5000); break }
    }
    $S.passo = ''; $S.parar = $false; $p.WaitForExit(); $q = (& $le $sai); $e = (& $le $err).Trim(); if ($e) { $q += "`n" + $e }; if ($q.Length -gt 60000) { $q = $q.Substring(0, 30000) + "`n[...]`n" + $q.Substring($q.Length - 29000) }
    Remove-Item $ps, $sai, $err -Force -ErrorAction SilentlyContinue
    @{ t = 'fim'; id = $m.id; codigo = $(if ($parou) { -2 } else { $p.ExitCode }); parou = $parou; saida = $q; seg = [int]((Get-Date) - $t0).TotalSeconds }
  }
  function Foto { Add-Type -AssemblyName System.Drawing, System.Windows.Forms; $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object Drawing.Bitmap $r.Width, $r.Height; $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size); $w = [Math]::Min(1600, $r.Width); $c = New-Object Drawing.Bitmap $b, $w, ([int]($r.Height * $w / $r.Width)); $ms = New-Object IO.MemoryStream; $c.Save($ms, [Drawing.Imaging.ImageFormat]::Jpeg); $g.Dispose(); $b.Dispose(); $c.Dispose(); [Convert]::ToBase64String($ms.ToArray()) }
  function EhAdmin { try { (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) } catch { $false } }
  function NovaPasta([bool]$adm) {
    if ($adm -and $env:OS -eq 'Windows_NT') { $d = Join-Path $env:ProgramData ('NOVA-Tecnico-' + [Guid]::NewGuid().ToString('N')); $x = New-Object Security.AccessControl.DirectorySecurity; $x.SetSecurityDescriptorSddlForm('O:BAD:PAI(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)'); if ($PSVersionTable.PSVersion.Major -lt 6) { $null = [IO.Directory]::CreateDirectory($d, $x) } else { $null = New-Item -ItemType Directory $d; Set-Acl $d $x } }
    else { $d = Join-Path ([IO.Path]::GetTempPath()) ('nova-tecnico-' + [Guid]::NewGuid().ToString('N')); $null = New-Item -ItemType Directory $d }
    $d
  }

  # ---------- o laco ----------
  function Laco {
    $S.pasta = NovaPasta ($S.papel -eq 'a'); $adm = EhAdmin; $pend = $null; $falhas = 0; $sumiu = Get-Date
    while (-not $S.sair) {
      if ($S.papel -eq 'a' -and $S.pai -and -not (Get-Process -Id $S.pai -ErrorAction SilentlyContinue)) { break }
      try {
        if (-not $S.end) { $S.estado = 'procurando'; foreach ($e in @($S.ends)) { try { $r = [Net.WebRequest]::Create("http://$e/ping"); $r.Proxy = $null; $r.Timeout = 2500; $x = $r.GetResponse(); $x.Close(); $S.end = $e; break } catch {} }; if (-not $S.end) { $S.estado = 'sem_rede'; Start-Sleep 2; continue } }
        $ola = @{ t = $(if ($S.ligado) { 'espera' } else { 'ola' }); admin = $adm; pc = [Environment]::MachineName; usuario = [Environment]::UserName; win = [Environment]::OSVersion.Version.ToString(); voltou = [bool]$S.voltou }
        if ($S.resposta) { $ola.admin_resposta = $S.resposta; $S.resposta = '' }
        $m = if ($pend) { Fala $pend } else { Fala $ola }; $pend = $null; $falhas = 0; $sumiu = Get-Date
        if (-not $m) { $S.estado = 'codigo'; Start-Sleep -Milliseconds 1500; continue }
        $S.ligado = $true; $S.voltou = $false; $S.estado = 'ligado'; if ($m.texto) { $S.texto = "$($m.texto)" }; if ($m.dono) { $S.dono = "$($m.dono)" }
        switch ($m.t) {
          'rodar' { $pend = Roda $m }
          'foto' { try { $pend = @{ t = 'fim'; id = $m.id; codigo = 0; foto = (Foto) } } catch { $pend = @{ t = 'fim'; id = $m.id; codigo = 1; saida = "$($_.Exception.Message)" } } }
          'elevar' { $S.elevar = $true }
          'reiniciar' { $S.reiniciar = $true; $null = Fala @{ t = 'indo' }; $S.sair = $true }
          'adeus' { $S.sair = $true; $S.tchau = $true }
        }
      } catch {
        $falhas++; $S.erro = "$($_.Exception.Message)"; if ($S.papel -eq 'a' -and ((Get-Date) - $sumiu).TotalSeconds -gt 180) { break }
        if ($S.ligado) { $S.estado = 'caiu' }; if ($falhas -ge 3) { $S.end = '' }; Start-Sleep 2
      }
    }
    if ($S.ligado -and -not $S.tchau -and -not $S.reiniciar) { try { $null = Fala @{ t = 'tchau' } 4 } catch {} }
    try { Remove-Item $S.pasta -Recurse -Force -ErrorAction SilentlyContinue } catch {}; $S.acabou = $true
  }
}

# ---------- comeco ----------
$S = [hashtable]::Synchronized(@{ ends = $ENDERECOS; end = ''; sid = ''; papel = 'u'; k = $null; n = 0; estado = 'procurando'; texto = ''; passo = ''; parar = $false; sair = $false; resposta = ''; pai = $Pai; ligado = $false; voltou = $false; dono = ''; erro = '' })
$AQUI = $MyInvocation.MyCommand.Path
if ($Admin) {   # a copia com permissao de administrador: sem janela propria, quem mostra tudo e a janela principal; morre com ela
  $p = $Admin.Split('|'); $S.papel = 'a'; $S.sid = $p[0]; $S.k = [Convert]::FromBase64String($p[1]); $S.ends = $p[2].Split(','); $S.ligado = $true; . $NUCLEO; Laco; exit
}
if ($Voltar) {   # depois de reiniciar: a conexao guardada (cifrada para este usuario do Windows) vale uma vez so
  try { Add-Type -AssemblyName System.Security; $g = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($Voltar), $null, 'CurrentUser')) | ConvertFrom-Json; $S.sid = $g.sid; $S.k = [Convert]::FromBase64String($g.k); $S.ends = @($g.ends); $S.voltou = $true; $S.ligado = $true } catch { exit } finally { Remove-Item $Voltar -Force -ErrorAction SilentlyContinue }
}
. $NUCLEO
if (-not $S.k) {
  $r = [Security.Cryptography.RandomNumberGenerator]::Create(); $b = New-Object byte[] 16; $r.GetBytes($b); $S.sid = ($b[0..7] | ForEach-Object { $_.ToString('x2') }) -join ''; $alf = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  if (-not $Codigo) { $Codigo = (($b[8..15] | ForEach-Object { $alf[$_ -band 31] }) -join '').Insert(4, '-') }; $S.k = Chaves $Codigo $S.sid
}
if ($SemJanela) { "CODIGO $Codigo"; Laco; exit }   # so para os testes automaticos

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
$tm = New-Object Windows.Forms.Timer; $tm.Interval = 300
$tm.Add_Tick({
  if ($S.elevar) { $S.elevar = $false; $l1.Text = 'O Windows vai pedir a sua permissão'; $l3.Text = 'Responda Sim para a NOVA poder fazer o que você autorizou.'; [Windows.Forms.Application]::DoEvents()
    try { $arg = $S.sid + '|' + [Convert]::ToBase64String($S.k) + '|' + ((@($S.end) + @($S.ends) | Where-Object { $_ } | Select-Object -Unique) -join ','); Start-Process (Get-Process -Id $PID).Path -Verb RunAs -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$AQUI`" -Admin `"$arg`" -Pai $PID"; $S.resposta = 'sim' } catch { $S.resposta = 'nao' } }
  $on = $S.ligado; $roda = [bool]$S.passo; $l2.Visible = -not $on; $bp.Visible = $roda; $bd.Visible = -not $on; $tx.Visible = $bt.Visible = ($S.estado -eq 'sem_rede')
  if ($S.estado -eq 'sem_rede') { $l1.Text = 'Não achei a NOVA na rede'; $l2.Visible = $false; $l3.Text = 'Os dois computadores precisam estar na mesma rede, com a tela Técnico aberta na NOVA. Se souber o endereço, escreva aqui:' }
  elseif (-not $on) { $l1.Text = 'Digite este código na NOVA'; $l2.Text = $Codigo; $l3.Text = $(if ($S.estado -eq 'procurando') { 'Procurando a NOVA na rede...' } else { 'Achei a NOVA. Nada sai deste computador antes de o código ser digitado lá.' }) }
  else { $l1.Text = $(if ($S.estado -eq 'caiu') { 'A conexão caiu. Tentando de novo...' } elseif ($S.dono) { 'Conectado ao computador de ' + $S.dono } else { 'Conectado à NOVA' }); $l3.Location = New-Object Drawing.Point 20, 92; $l3.Size = New-Object Drawing.Size 390, 170; $l3.Text = $(if ($roda) { 'Agora: ' + $S.passo } elseif ($S.texto) { $S.texto } else { 'Esperando. Nada está sendo mudado.' }) }
  if ($S.acabou) { $tm.Stop(); $f.Close() }
})
$rs = [runspacefactory]::CreateRunspace(); $rs.Open(); $rs.SessionStateProxy.SetVariable('S', $S); $ps = [powershell]::Create(); $ps.Runspace = $rs; $null = $ps.AddScript($NUCLEO.ToString() + "`nLaco"); $null = $ps.BeginInvoke()
$f.Add_Shown({ $tm.Start(); $f.Activate() }); $f.Add_FormClosing({ $S.sair = $true; $S.parar = $true }); [Windows.Forms.Application]::Run($f)
$t0 = Get-Date; while (-not $S.acabou -and ((Get-Date) - $t0).TotalSeconds -lt 8) { Start-Sleep -Milliseconds 100 }
if ($S.reiniciar) {
  Add-Type -AssemblyName System.Security; $d = Join-Path $env:LOCALAPPDATA 'NOVA-Tecnico'; $null = New-Item -ItemType Directory $d -Force; Copy-Item $AQUI (Join-Path $d 'NOVA-Tecnico.ps1') -Force
  $g = ConvertTo-Json @{ sid = $S.sid; k = [Convert]::ToBase64String($S.k); ends = @(@($S.end) + @($S.ends) | Where-Object { $_ } | Select-Object -Unique) }; [IO.File]::WriteAllBytes((Join-Path $d 'volta.dat'), [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($g), $null, 'CurrentUser'))
  $r1 = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'; if (-not (Test-Path $r1)) { $null = New-Item $r1 }
  Set-ItemProperty $r1 'NOVA-Tecnico' "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"$d\NOVA-Tecnico.ps1`" -Voltar `"$d\volta.dat`""
  & shutdown.exe /r /t 15 /c 'NOVA Tecnico: reiniciando para terminar o que foi autorizado.'
} else { Remove-Item (Join-Path $env:LOCALAPPDATA 'NOVA-Tecnico') -Recurse -Force -ErrorAction SilentlyContinue }
if ((Split-Path $AQUI -Leaf) -match '^NOVA-Tecnico-(\d+|local)\.ps1$') { Remove-Item $AQUI -Force -ErrorAction SilentlyContinue }

// NOVA — saúde do notebook: bateria (carga e desgaste), discos (espaço e saúde), memória, dias sem reiniciar,
// atualização pendente, programas que iniciam com o Windows, arquivos temporários, temperatura (se o Windows informar)
// e o antivírus (Windows Defender: ligado, assinaturas, última verificação, ameaças). Só leitura, de graça, sem admin.
// A "varredura" pede ao Windows Defender uma verificação rápida; se o Windows exigir administrador, abre a
// Segurança do Windows para você clicar em "Verificação rápida".
const os = require('os');
const { execFile } = require('child_process');
const IS_WIN = process.platform === 'win32';
const ps = (script, ms = 30000) => new Promise((res, rej) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout: ms, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' }, (e, out, err) => e ? rej(new Error(String(err || e.message).trim().slice(0, 300))) : res(out)));

const COLETA = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$o = [ordered]@{}
$b = Get-CimInstance Win32_Battery | Select-Object -First 1
if ($b) { $o.bat_carga = [int]$b.EstimatedChargeRemaining; $o.bat_status = [int]$b.BatteryStatus }
$full = (Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1).FullChargedCapacity
$des = (Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData | Select-Object -First 1).DesignedCapacity
if ($full -and $des) { $o.bat_cheia = [int64]$full; $o.bat_projeto = [int64]$des }
elseif ($b) {
  # sem acesso às classes da bateria: o relatório do próprio Windows (powercfg) tem a capacidade de projeto e a atual
  $x = Join-Path $env:TEMP 'nova-bateria.xml'
  powercfg /batteryreport /xml /output $x | Out-Null
  if (Test-Path $x) { [xml]$r = Get-Content $x -Raw; $bb = @($r.BatteryReport.Batteries.Battery)[0]; if ($bb -and $bb.DesignCapacity -and $bb.FullChargeCapacity) { $o.bat_cheia = [int64]$bb.FullChargeCapacity; $o.bat_projeto = [int64]$bb.DesignCapacity }; Remove-Item $x -Force }
}
$o.discos = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { [ordered]@{ d = $_.DeviceID; total = [math]::Round($_.Size/1GB,1); livre = [math]::Round($_.FreeSpace/1GB,1) } })
$o.fisicos = @(Get-PhysicalDisk | ForEach-Object { [ordered]@{ nome = $_.FriendlyName; tipo = [string]$_.MediaType; saude = [string]$_.HealthStatus; op = [string]($_.OperationalStatus -join ',') } })
$o.boot = (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('o')
$o.reboot_pendente = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending')
$o.inicializacao = @(Get-CimInstance Win32_StartupCommand).Count
$t = 0; Get-ChildItem $env:TEMP -Recurse -File -Force -ErrorAction SilentlyContinue | Select-Object -First 20000 | ForEach-Object { $t += $_.Length }; $o.temp_mb = [math]::Round($t/1MB)
$tz = Get-CimInstance -Namespace root\wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object -First 1
if ($tz -and $tz.CurrentTemperature) { $o.temp_c = [math]::Round($tz.CurrentTemperature/10 - 273.15) }
$mp = Get-MpComputerStatus
if ($mp) { $o.av = [ordered]@{ ligado = [bool]$mp.AntivirusEnabled; tempo_real = [bool]$mp.RealTimeProtectionEnabled; assinatura_dias = [int]$mp.AntivirusSignatureAge; ultima_rapida = if ($mp.QuickScanEndTime) { $mp.QuickScanEndTime.ToString('o') } else { '' }; ultima_completa = if ($mp.FullScanEndTime) { $mp.FullScanEndTime.ToString('o') } else { '' } } }
$th = @(Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -gt (Get-Date).AddDays(-30) })
if ($mp) { $o.ameacas_30d = $th.Count }
$o | ConvertTo-Json -Depth 5 -Compress`;

// transforma os números em avisos simples (verde/amarelo/vermelho)
function avaliar(d, agora = Date.now()) {
  const itens = [];
  const add = (nivel, area, texto, dica) => itens.push({ nivel, area, texto, dica });
  if (d.bat_carga != null) {
    const desg = d.bat_cheia && d.bat_projeto ? Math.max(0, Math.round(100 * (1 - d.bat_cheia / d.bat_projeto))) : null;
    const tom = desg == null ? 'ok' : desg >= 40 ? 'ruim' : desg >= 25 ? 'atencao' : 'ok';
    add(tom, 'Bateria', `${d.bat_carga}% de carga${desg != null ? ` · desgaste de ${desg}%` : ''}`, tom === 'ruim' ? 'a bateria já perdeu bastante capacidade; pode valer trocar' : tom === 'atencao' ? 'evite deixar sempre em 100% na tomada' : '');
  }
  for (const x of d.discos || []) {
    const pct = x.total ? Math.round(100 * x.livre / x.total) : 100;
    add(pct < 8 ? 'ruim' : pct < 15 ? 'atencao' : 'ok', `Disco ${x.d}`, `${x.livre} GB livres de ${x.total} GB (${pct}%)`, pct < 15 ? 'libere espaço: diga "limpa o PC" (temporários, Downloads antigos, duplicados)' : '');
  }
  for (const f of d.fisicos || []) if (f.saude && !/healthy|saudavel|íntegro|integro/i.test(f.saude)) add('ruim', 'Saúde do disco', `${f.nome}: ${f.saude}`, 'faça backup já e verifique o disco');
  if (d.boot) { const dias = Math.floor((agora - Date.parse(d.boot)) / 864e5); add(dias >= 14 ? 'atencao' : 'ok', 'Reinício', dias ? `ligado há ${dias} dia${dias > 1 ? 's' : ''} sem reiniciar` : 'reiniciado hoje', dias >= 14 ? 'reiniciar de vez em quando deixa o Windows mais leve' : ''); }
  if (d.reboot_pendente) add('atencao', 'Atualização', 'o Windows está esperando reiniciar para terminar uma atualização', 'reinicie quando puder');
  if (d.ram_pct != null) add(d.ram_pct >= 90 ? 'ruim' : d.ram_pct >= 80 ? 'atencao' : 'ok', 'Memória', `${d.ram_pct}% em uso de ${d.ram_gb} GB`, d.ram_pct >= 80 ? 'feche programas que não está usando' : '');
  if (d.temp_c != null && d.temp_c > 0 && d.temp_c < 120) add(d.temp_c >= 90 ? 'ruim' : d.temp_c >= 80 ? 'atencao' : 'ok', 'Temperatura', `${d.temp_c} °C`, d.temp_c >= 80 ? 'deixe as saídas de ar livres; limpeza interna pode ajudar' : '');
  if (d.inicializacao != null) add(d.inicializacao > 15 ? 'atencao' : 'ok', 'Inicialização', `${d.inicializacao} programa(s) abrem junto com o Windows`, d.inicializacao > 15 ? 'desligue os que não precisa no Gerenciador de Tarefas → Inicializar' : '');
  if (d.temp_mb != null) add(d.temp_mb > 5000 ? 'atencao' : 'ok', 'Temporários', `${(d.temp_mb / 1024).toFixed(1)} GB em arquivos temporários`, d.temp_mb > 5000 ? 'diga "limpa o PC" e eu mostro o que dá para mandar para a Lixeira' : '');
  if (d.av) {
    const dias = d.av.ultima_rapida ? Math.floor((agora - Date.parse(d.av.ultima_rapida)) / 864e5) : null;
    const prob = !d.av.ligado || !d.av.tempo_real;
    add(prob ? 'ruim' : (d.av.assinatura_dias > 7 || dias == null || dias > 14) ? 'atencao' : 'ok', 'Antivírus', prob ? 'proteção do Windows Defender DESLIGADA' : `ligado · última verificação ${dias == null ? 'nunca' : dias === 0 ? 'hoje' : 'há ' + dias + ' dia(s)'}${d.av.assinatura_dias > 7 ? ` · definições com ${d.av.assinatura_dias} dias` : ''}`, prob ? 'ligue em Segurança do Windows' : dias == null || dias > 14 ? 'faça uma varredura' : '');
    if (d.ameacas_30d > 0) add('ruim', 'Ameaças', `${d.ameacas_30d} ameaça(s) detectada(s) nos últimos 30 dias`, 'abra a Segurança do Windows → Histórico de proteção');
  }
  const ruins = itens.filter(i => i.nivel === 'ruim').length, atn = itens.filter(i => i.nivel === 'atencao').length;
  return { geral: ruins ? 'ruim' : atn ? 'atencao' : 'ok', resumo: ruins ? `${ruins} problema(s) e ${atn} ponto(s) de atenção` : atn ? `${atn} ponto(s) de atenção` : 'tudo certo', itens };
}

let cache = null;
async function coletar() {
  const ram = Math.round(100 * (1 - os.freemem() / os.totalmem()));
  const base = { ram_pct: ram, ram_gb: +(os.totalmem() / 1073741824).toFixed(1) };
  if (!IS_WIN) return { ...base, boot: new Date(Date.now() - os.uptime() * 1000).toISOString() };
  let d = {}; try { d = JSON.parse((await ps(COLETA, 60000)).trim() || '{}'); } catch (_) {}
  if (d.discos && !Array.isArray(d.discos)) d.discos = [d.discos];
  if (d.fisicos && !Array.isArray(d.fisicos)) d.fisicos = [d.fisicos];
  return { ...base, ...d };
}
async function notebook_saude({ forcar = false } = {}) {
  if (!forcar && cache && Date.now() - cache.t < 10 * 60000) return cache.r;
  const dados = await coletar();
  const r = { verificado: new Date().toISOString(), ...avaliar(dados) };
  // limpeza segura: se temporários velhos + Downloads esquecidos passam de 1 GB, sugere (vai tudo para a Lixeira, depois do sim)
  try {
    const l = await Promise.race([require('./limpeza').resumoRapido(), new Promise(res => setTimeout(() => res(null), 20000))]);
    if (l && l.bytes > 1073741824) {
      r.itens.push({ nivel: 'atencao', area: 'Limpeza', texto: `${l.tamanho} em temporários velhos e Downloads esquecidos`, dica: 'diga "limpa o PC": eu mostro o que é e, depois do seu sim, mando para a Lixeira' });
      if (r.geral === 'ok') { r.geral = 'atencao'; r.resumo = r.itens.filter(i => i.nivel === 'atencao').length + ' ponto(s) de atenção'; }
    }
  } catch (_) {}
  cache = { t: Date.now(), r };
  return r;
}
// varredura de vírus (Windows Defender, verificação rápida). Sem administrador o Windows pode recusar: aí abre a tela dele.
let varrendo = false;
async function notebook_varredura() {
  if (!IS_WIN) throw new Error('Só no Windows.');
  if (varrendo) return { ja_rodando: true };
  varrendo = true;
  try {
    const caminho = String.raw`$p = Join-Path $env:ProgramFiles 'Windows Defender\MpCmdRun.exe'; if (-not (Test-Path $p)) { 'SEM'; exit }; $r = & $p -Scan -ScanType 1 2>&1 | Out-String; "COD:$LASTEXITCODE"; $r`;
    let out = '';
    try { out = await ps(caminho, 30 * 60000); } catch (e) { out = 'ERRO:' + e.message; }
    if (/^SEM/.test(out) || /ERRO:|COD:(?!0)/.test(out) && !/COD:2\b/.test(out)) {
      try { await new Promise(r => execFile('cmd.exe', ['/c', 'start', '', 'windowsdefender://threat'], { windowsHide: true }, () => r())); } catch (_) {}
      return { feita: false, abriu_seguranca_do_windows: true, motivo: 'o Windows não deixou iniciar a verificação por aqui (precisa de administrador)' };
    }
    cache = null;
    // código 2 = encontrou ameaça (o Defender já age sozinho)
    return { feita: true, encontrou_ameacas: /COD:2\b/.test(out) || /found\s+[1-9]|ameaça/i.test(out), detalhe: out.replace(/COD:\d+/, '').trim().slice(-400) };
  } finally { varrendo = false; }
}

const TOOLS = { notebook_saude, notebook_varredura };
module.exports = { TOOLS, _t: { avaliar } };

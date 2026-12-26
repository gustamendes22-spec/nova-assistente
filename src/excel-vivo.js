// Instância nova do Excel. Apenas o programa fixo vai para o PowerShell.
// Os dados vêm pelo stdin em JSON, nunca viram código nem fórmulas.
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const script=String.raw`
$ErrorActionPreference='Stop'
function Reply($s){[Console]::WriteLine($s);[Console]::Out.Flush()}
if (-not [type]::GetTypeFromProgID('Excel.Application')) { Reply 'absent'; exit }
$xl=$null; $wb=$null; $saved=$false
try {
  $xl=New-Object -ComObject Excel.Application
  $xl.AutomationSecurity=3
  Reply 'ok'
  while ($null -ne ($line=[Console]::ReadLine())) {
    $m=ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)))
    if ($m.open) {
      $wb=$xl.Workbooks.Open($m.open,0,$false)
      if ($wb.ReadOnly) { throw 'Somente leitura' }
      $ws=$wb.Worksheets.Item(1)
      $xl.Visible=$true
    } elseif ($m.row) {
      if ($xl.ActiveWorkbook.FullName -ne $wb.FullName) { throw 'A janela do Excel mudou' }
      $j=1
      foreach ($v in $m.values) {
        $c=$ws.Cells.Item([int]$m.row,$j)
        if ($v -is [string]) {
          if ($v.Length) { $c.NumberFormat='@';$c.Value2=[string]$v; if ($c.HasFormula) { throw 'Fórmula inesperada' } }
        } else { $c.Value2=[double]$v }
        $j++
      }
      [void]$ws.Cells.Item([int]$m.row,1).Select()
    } elseif ($m.save) {
      [void]$ws.Cells.Item(1,1).Select()
      $wb.Save(); $saved=$true
    }
    Reply 'ok'
    if ($saved) { break }
  }
} catch { Reply 'error' }
finally {
  if ($null -eq $wb -and $null -ne $xl) { $xl.Quit() }
  if ($xl) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl) }
}
`;
async function start(){
  const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-STA','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,stdio:['pipe','pipe','ignore']});
  const lines=createInterface({input:child.stdout});
  let pending,ended=false;
  const onEnd=()=>{ended=true;pending?.('error')};
  child.on('error',onEnd);child.once('close',onEnd);child.stdin.on('error',onEnd);
  lines.on('line',s=>pending?.(s.trim()));
  const close=()=>child.stdin.end();
  const send=msg=>new Promise((resolve,reject)=>{
    const clock=setTimeout(()=>{child.kill();pending?.('error')},35000);
    pending=s=>{
      clearTimeout(clock);pending=null;
      if(s==='ok'||(!msg&&s==='absent'))return resolve(s);
      reject(Error('O Excel parou de responder. Confira a janela e a cópia parcial em Documentos antes de tentar novamente.'));
    };
    if(ended)return pending('error');
    if(msg)child.stdin.write(Buffer.from(JSON.stringify(msg)).toString('base64')+'\n');
  });
  try{if(await send()==='absent'){close();return null}return {send,close}}
  catch(e){close();throw e}
}
module.exports={start};

# Monta um programinha com um navegador por dentro (WebView2), como o WhatsApp do Windows: o conteúdo fica numa janela filha de outro processo.
param([string]$Pasta,[string]$Pagina)
$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$zip=Join-Path $Pasta 'w.zip'
Invoke-WebRequest -UseBasicParsing 'https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.2792.45' -OutFile $zip
Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($zip,(Join-Path $Pasta 'w'))
foreach($n in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){ $f=Get-ChildItem (Join-Path $Pasta 'w') -Recurse -Filter $n | Where-Object { $_.FullName -match '\\lib\\net4' } | Select-Object -First 1; Copy-Item $f.FullName (Join-Path $Pasta $n) }
$f=Get-ChildItem (Join-Path $Pasta 'w') -Recurse -Filter 'WebView2Loader.dll' | Where-Object { $_.FullName -match 'win-x64' } | Select-Object -First 1; Copy-Item $f.FullName (Join-Path $Pasta 'WebView2Loader.dll')
$cs=@"
using System; using System.Windows.Forms; using Microsoft.Web.WebView2.WinForms;
public static class P { [STAThread] public static void Main() {
  var f = new Form { Text = "WhatsApp", Width = 1100, Height = 720, Left = 20, Top = 20, StartPosition = FormStartPosition.Manual };
  var w = new WebView2 { Dock = DockStyle.Fill, Source = new Uri(Environment.GetEnvironmentVariable("NOVA_URL")) }; f.Controls.Add(w); Application.Run(f); } }
"@
Add-Type -TypeDefinition $cs -OutputAssembly (Join-Path $Pasta 'WhatsAppWeb.exe') -OutputType WindowsApplication -ReferencedAssemblies 'System.Windows.Forms','System.Drawing',(Join-Path $Pasta 'Microsoft.Web.WebView2.Core.dll'),(Join-Path $Pasta 'Microsoft.Web.WebView2.WinForms.dll')
'PRONTO'

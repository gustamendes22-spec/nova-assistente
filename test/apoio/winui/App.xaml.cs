// Programa de teste feito como o WhatsApp do Windows: WinUI com o navegador embutido numa janela solta.
using System;
using Microsoft.UI.Xaml;
namespace Falso;
public partial class App : Application {
  Window w;
  public App() { InitializeComponent(); }
  protected override void OnLaunched(LaunchActivatedEventArgs a) { w = new MainWindow(); w.Activate(); }
}

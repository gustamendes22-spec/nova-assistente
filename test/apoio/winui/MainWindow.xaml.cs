using System;
using Microsoft.UI.Xaml;
namespace Falso;
public sealed partial class MainWindow : Window {
  public MainWindow() { InitializeComponent(); AppWindow.MoveAndResize(new Windows.Graphics.RectInt32(40, 30, 960, 660)); pagina.Source = new Uri(Environment.GetEnvironmentVariable("NOVA_URL")); }
}

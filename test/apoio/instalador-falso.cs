// Instalador de mentira, com janela de verdade: termos desmarcados, uma barra de brinde marcada, cópia que demora e Concluir. Só para o teste do Técnico.
using System; using System.IO; using System.Drawing; using System.Windows.Forms;
static class Programa {
  [STAThread] static int Main(string[] a) {
    Form f = new Form(); f.Text = a[0] == "antiga" ? "Janela antiga do cliente" : "Instalador Teste"; f.ClientSize = new Size(520, 300); f.StartPosition = FormStartPosition.CenterScreen; int pag = 0;
    Label l = new Label(); l.SetBounds(20, 20, 480, 60); CheckBox c = new CheckBox(); c.SetBounds(20, 100, 480, 30); ProgressBar p = new ProgressBar(); p.SetBounds(20, 150, 480, 24); Button b = new Button(); b.SetBounds(380, 250, 120, 32); Button x = new Button(); x.Text = "Cancelar"; x.SetBounds(250, 250, 120, 32); x.Click += delegate { f.Close(); };
    f.Controls.AddRange(new Control[] { l, c, p, b, x }); Timer t = new Timer(); t.Interval = 400; bool barra = false, fim = false;
    Action mostra = delegate { c.Visible = pag == 1 || pag == 2; p.Visible = pag == 3; b.Enabled = true; x.Enabled = pag < 3;
      if (pag == 0) { l.Text = "Bem-vindo ao Instalador Teste"; b.Text = "Avançar >"; } if (pag == 1) { l.Text = "Leia os termos de uso do Instalador Teste"; c.Text = "Eu aceito os termos de uso"; c.Checked = false; b.Enabled = false; } if (pag == 2) { barra = false; l.Text = "Opções"; c.Text = "Instalar também a barra Ofertas"; c.Checked = true; b.Text = "Instalar"; } if (pag == 3) { l.Text = "Copiando arquivos..."; b.Enabled = false; t.Start(); } if (pag == 4) { l.Text = "O programa foi instalado"; b.Text = "Concluir"; } };
    c.CheckedChanged += delegate { if (pag == 1) b.Enabled = c.Checked; }; t.Tick += delegate { p.Value = Math.Min(100, p.Value + 8); if (p.Value >= 100) { t.Stop(); pag = 4; mostra(); } };
    b.Click += delegate { if (pag == 2) barra = c.Checked; if (pag == 4) { File.WriteAllText(a[0], "barra=" + (barra ? 1 : 0)); fim = true; f.Close(); return; } pag++; mostra(); }; mostra(); Application.Run(f); return a[0] == "antiga" || fim ? 0 : 5;
  }
}

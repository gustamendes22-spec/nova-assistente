# filma um pedaço do topo da tela o mais rápido que der, guardando na memória; depois mede em cada foto onde o robô começa e termina
param([int]$X,[int]$W,[int]$H,[int]$Ms,[string]$Saida,[string]$Sinal)
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;using System.Collections.Generic;using System.Diagnostics;using System.Drawing;using System.Drawing.Imaging;using System.IO;using System.Runtime.InteropServices;using System.Text;
public static class Filma{
 [DllImport("user32.dll")]static extern bool SetProcessDPIAware();[DllImport("dwmapi.dll")]static extern int DwmFlush();
 static void Corre(byte[] p,int i,int st,int W,int y,out int a,out int b){a=-1;b=-1;for(int x=0;x<W;x++){int o=y*st+x*4;bool fundo=p[o]<40&&p[o+1]>215&&p[o+2]<40;if(!fundo){if(a<0)a=x;b=x;}}}
 public static void Vai(int X,int W,int H,int ms,string saida,string sinal){SetProcessDPIAware();var L=new List<Bitmap>();var T=new List<long>();File.WriteAllText(sinal,"1");var s=Stopwatch.StartNew();long t0=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
  while(s.ElapsedMilliseconds<ms){DwmFlush();var m=new Bitmap(W,H,PixelFormat.Format32bppRgb);using(var g=Graphics.FromImage(m))g.CopyFromScreen(X,0,0,0,new Size(W,H),CopyPixelOperation.SourceCopy);L.Add(m);T.Add(t0+s.ElapsedMilliseconds);}
  var o=new StringBuilder();for(int i=0;i<L.Count;i++){var d=L[i].LockBits(new Rectangle(0,0,W,H),ImageLockMode.ReadOnly,PixelFormat.Format32bppRgb);var p=new byte[d.Stride*H];Marshal.Copy(d.Scan0,p,0,p.Length);L[i].UnlockBits(d);int a,b;Corre(p,i,d.Stride,W,60,out a,out b);int f=-1;for(int y=H-1;y>=0;y--){int q=y*d.Stride+(W/2)*4;if(!(p[q]<40&&p[q+1]>215&&p[q+2]<40)){f=y;break;}}
   o.AppendLine(T[i]+" "+a+" "+b+" "+f);using(var r=new Bitmap(L[i],W*2/5,H*2/5))r.Save(saida+"-"+i+".jpg",ImageFormat.Jpeg);}
  File.WriteAllText(saida+".txt",o.ToString());}
}
'@
[Filma]::Vai($X,$W,$H,$Ms,$Saida,$Sinal)

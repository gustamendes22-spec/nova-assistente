# Só para o teste no Windows do gerador: tira uma foto da memória do núcleo (sem derrubar o Windows), no mesmo formato de uma tela azul, com o código que o teste escolhe.
param([string]$Arquivo, [uint32]$Codigo = 0xD1)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Viva {
  [StructLayout(LayoutKind.Sequential)] struct C { public uint Versao, Codigo; public UIntPtr P1, P2, P3, P4; public IntPtr Arquivo, Evento; public uint Opcoes, Paginas; }
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct T { public int N; public long L; public int A; }
  [DllImport("ntdll")] static extern int NtSystemDebugControl(int c, ref C e, int n, IntPtr s, int m, IntPtr r);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFile(string f, uint a, uint s, IntPtr p, uint c, uint o, IntPtr t);
  [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h); [DllImport("kernel32")] static extern IntPtr GetCurrentProcess();
  [DllImport("advapi32")] static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t); [DllImport("advapi32", CharSet = CharSet.Unicode)] static extern bool LookupPrivilegeValue(string s, string n, out long l); [DllImport("advapi32")] static extern bool AdjustTokenPrivileges(IntPtr t, bool d, ref T n, int l, IntPtr a, IntPtr b);
  public static string Vai(string f, uint cod) {
    IntPtr t; OpenProcessToken(GetCurrentProcess(), 0x28, out t); T p = new T(); p.N = 1; p.A = 2; LookupPrivilegeValue(null, "SeDebugPrivilege", out p.L); AdjustTokenPrivileges(t, false, ref p, 0, IntPtr.Zero, IntPtr.Zero);
    IntPtr h = CreateFile(f, 0x10000000, 0, IntPtr.Zero, 2, 0xA0000080, IntPtr.Zero); C c = new C(); c.Versao = 1; c.Codigo = cod; c.P1 = (UIntPtr)3; c.P2 = (UIntPtr)2; c.Arquivo = h;
    int r = NtSystemDebugControl(37, ref c, Marshal.SizeOf(typeof(C)), IntPtr.Zero, 0, IntPtr.Zero); CloseHandle(h); return "0x" + r.ToString("X8"); }
}
'@
"resultado $([Viva]::Vai($Arquivo, $Codigo)) bytes $((Get-Item $Arquivo).Length)"

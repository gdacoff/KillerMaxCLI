using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Windows.Forms;
using System.Linq;

internal static class Launcher {
  private static string Quote(string s) {
    if (s.Length > 0 && !s.Any(c => Char.IsWhiteSpace(c) || c == '"')) return s;
    var b = new StringBuilder("\""); int slashes=0;
    foreach (char c in s) {
      if(c=='\\') { slashes++; continue; }
      if(c=='"') { b.Append('\\',slashes*2+1); b.Append('"'); }
      else { b.Append('\\',slashes); b.Append(c); }
      slashes=0;
    }
    b.Append('\\',slashes*2); b.Append('"'); return b.ToString();
  }
  private static string Folder() {
    using(var dialog=new FolderBrowserDialog()) {
      dialog.Description="Choose the project folder for KillerMaxCLI. The terminal and Desktop share this workspace.";
      dialog.ShowNewFolderButton=true;
      dialog.SelectedPath=Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
      return dialog.ShowDialog()==DialogResult.OK?dialog.SelectedPath:null;
    }
  }
  [STAThread] static int Main(string[] args) {
    try {
      var root=AppDomain.CurrentDomain.BaseDirectory;
      var node=Path.Combine(root,"runtime","node.exe");
      if(!File.Exists(node)) throw new FileNotFoundException("MAX runtime is missing. Run Setup again.");
      string cwd=Environment.CurrentDirectory;
      string[] child;
#if DESKTOP
      if(args.Length==0) { cwd=Folder(); if(cwd==null)return 0; }
      else if(args.Length==1) cwd=Path.GetFullPath(args[0]);
      else throw new ArgumentException("Choose one project folder.");
      if(!Directory.Exists(cwd))throw new DirectoryNotFoundException("Choose an existing project folder.");
      child=new[]{Path.Combine(root,"app","scripts","desktop-cli.js"),cwd};
#else
      if(args.Length==1 && args[0]=="--choose-folder") {
        cwd=Folder(); if(cwd==null)return 0;
        args=new[]{"--continue"};
      }
      child=new[]{Path.Combine(root,"app","src","cli","index.js")}.Concat(args).ToArray();
#endif
      var psi=new ProcessStartInfo(node,String.Join(" ",child.Select(Quote).ToArray()));
      psi.UseShellExecute=false;psi.WorkingDirectory=cwd;
#if DESKTOP
      psi.CreateNoWindow=true;psi.RedirectStandardOutput=true;psi.RedirectStandardError=true;
      using(var p=new Process()) {
        p.StartInfo=psi; string err="";
        p.ErrorDataReceived+=(s,e)=>{if(e.Data!=null)err+=e.Data+"\n";};
        p.OutputDataReceived+=(s,e)=>{};
        p.Start();p.BeginErrorReadLine();p.BeginOutputReadLine();p.WaitForExit();
        if(p.ExitCode!=0) throw new Exception(String.IsNullOrWhiteSpace(err)?"Desktop could not start.":err.Trim());
        return p.ExitCode;
      }
#else
      using(var p=Process.Start(psi)) { p.WaitForExit();return p.ExitCode; }
#endif
    } catch(Exception e) {
#if DESKTOP
      MessageBox.Show(e.Message,"KillerMaxCLI",MessageBoxButtons.OK,MessageBoxIcon.Error);
#else
      Console.Error.WriteLine(e.Message);
#endif
      return 1;
    }
  }
}
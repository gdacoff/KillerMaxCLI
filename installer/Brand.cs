using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
class Brand {
  static Color C(string c){return ColorTranslator.FromHtml(c);}
  static GraphicsPath Crest(float cx,float cy,float s) {
    var p=new GraphicsPath();
    // Same swept wings and downward centre as the MAX desktop insignia.
    p.StartFigure();p.AddBezier(0,1.65f,.02f,1.65f,.045f,1.625f,.075f,1.594f);
    p.AddLine(.075f,1.594f,.75f,.91f);p.AddBezier(.75f,.91f,.875f,.784f,.905f,.64f,.861f,.474f);
    p.AddLine(.861f,.474f,.704f,-.048f);p.AddBezier(.704f,-.048f,.676f,-.15f,.706f,-.214f,.836f,-.269f);
    p.AddBezier(.836f,-.269f,1.70f,-.617f,2.43f,-1.05f,2.97f,-1.625f);
    p.AddBezier(2.97f,-1.625f,2.39f,-1f,1.49f,-.786f,.449f,-.465f);
    p.AddBezier(.449f,-.465f,.252f,-.404f,.278f,-.267f,.326f,-.106f);
    p.AddLine(.326f,-.106f,.488f,.49f);p.AddBezier(.488f,.49f,.52f,.611f,.484f,.673f,.392f,.763f);
    p.AddLine(.392f,.763f,0,1.14f);p.AddLine(0,1.14f,-.392f,.763f);
    p.AddBezier(-.392f,.763f,-.484f,.673f,-.52f,.611f,-.488f,.49f);p.AddLine(-.488f,.49f,-.326f,-.106f);
    p.AddBezier(-.326f,-.106f,-.278f,-.267f,-.252f,-.404f,-.449f,-.465f);
    p.AddBezier(-.449f,-.465f,-1.49f,-.786f,-2.39f,-1f,-2.97f,-1.625f);
    p.AddBezier(-2.97f,-1.625f,-2.43f,-1.05f,-1.70f,-.617f,-.836f,-.269f);
    p.AddBezier(-.836f,-.269f,-.706f,-.214f,-.676f,-.15f,-.704f,-.048f);
    p.AddLine(-.704f,-.048f,-.861f,.474f);p.AddBezier(-.861f,.474f,-.905f,.64f,-.875f,.784f,-.75f,.91f);
    p.AddLine(-.75f,.91f,0,1.65f); p.CloseFigure();
    using(var m=new Matrix(s,0,0,s,cx,cy)) p.Transform(m);return p;
  }
  static void Mark(Graphics g,float cx,float cy,float s) {
    using(var p=Crest(cx,cy,s)){
      for(int w=14;w>1;w-=3)using(var pen=new Pen(Color.FromArgb(8,C("#ff183c")),w*s/40))g.DrawPath(pen,p);
      using(var b=new LinearGradientBrush(p.GetBounds(),C("#ff8790"),C("#8e0029"),90f))g.FillPath(b,p);
      using(var pen=new Pen(C("#ff4866"),1.2f*s/40))g.DrawPath(pen,p);
    }
  }
  static void Text(Graphics g,string s,float x,float y,float size,Color color,FontStyle style=FontStyle.Regular) {
    using(var f=new Font("Segoe UI",size,style,GraphicsUnit.Pixel))using(var b=new SolidBrush(color))g.DrawString(s,f,b,x,y);
  }
  static Bitmap IconImage(int n) {var b=new Bitmap(n,n,PixelFormat.Format32bppArgb);using(var g=Graphics.FromImage(b)){g.SmoothingMode=SmoothingMode.AntiAlias;g.Clear(Color.Transparent);using(var back=new SolidBrush(C("#1b0a12")))g.FillEllipse(back,1,1,n-2,n-2);Mark(g,n/2f,n/2f,n/7f);}return b;}
  [DllImport("user32.dll")]static extern bool DestroyIcon(IntPtr h);
  static void Main(string[] a) {
    var dir=a[0];Directory.CreateDirectory(dir);
    using(var b=new Bitmap(492,942,PixelFormat.Format24bppRgb))using(var g=Graphics.FromImage(b)) {
      g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
      using(var bg=new LinearGradientBrush(new Rectangle(0,0,492,942),C("#13080e"),C("#380b19"),55f))g.FillRectangle(bg,0,0,492,942);
      var r=new Random(31);
      for(int i=0;i<130;i++){int x=r.Next(492),y=r.Next(70,790);using(var sb=new SolidBrush(Color.FromArgb(r.Next(18,115),C("#ff9d87"))))g.FillEllipse(sb,x,y,r.Next(1,4),r.Next(1,4));}
      using(var p=new Pen(Color.FromArgb(75,C("#f03c58")),2))for(int j=0;j<3;j++){g.TranslateTransform(246,430);g.RotateTransform(-32+j*31);g.DrawEllipse(p,-218,-68-j*8,436,136+j*16);g.ResetTransform();}
      using(var p=new Pen(Color.FromArgb(50,C("#ff9677")),1))g.DrawEllipse(p,61,239,370,370);
      Mark(g,246,430,72);
      Text(g,"KillerMaxCLI",28,46,46,C("#fff2ee"),FontStyle.Bold);
      Text(g,"EXTERM",31,105,22,C("#ff6075"),FontStyle.Bold);
      using(var p=new Pen(C("#a92640"),2))g.DrawLine(p,30,160,462,160);
      Text(g,"Lead  +  Coder",31,727,33,C("#fff2ee"),FontStyle.Bold);
      Text(g,"One workspace.",31,777,27,C("#c3aab3"));
      Text(g,"0.1.0  /  PUBLIC BETA",31,865,22,C("#ff8b95"),FontStyle.Bold);
      b.Save(Path.Combine(dir,"wizard.png"),ImageFormat.Png);
    }
    using(var b=IconImage(128)){b.Save(Path.Combine(dir,"small.png"),ImageFormat.Png);var h=b.GetHicon();using(var icon=Icon.FromHandle(h))using(var stream=File.Create(Path.Combine(dir,"max.ico")))icon.Save(stream);DestroyIcon(h);}
  }
}
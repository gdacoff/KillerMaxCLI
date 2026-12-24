using System;
using System.IO;
using Microsoft.Win32;
using System.Linq;
using System.Runtime.InteropServices;
using System.Collections.Generic;

// Preserve unrelated PATH entries, raw variable references and the registry
// value kind. Only remove the exact directory this installer added.
internal static class PathHelper {
 const string State=@"Software\gdacoff\KillerMaxCLI-Terminal";
 const string Env="Environment";
 [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
 static extern IntPtr SendMessageTimeout(IntPtr h,uint msg,IntPtr wp,string lp,uint flags,uint timeout,out IntPtr result);
 static void Notify(){try{IntPtr result;SendMessageTimeout(new IntPtr(0xffff),0x1a,IntPtr.Zero,"Environment",2,1000,out result);}catch{}}
 static string Key(string p) {
   return Environment.ExpandEnvironmentVariables(p.Trim().Trim('"')).TrimEnd('\\','/');
 }
 static bool Contains(string input,string target) {
   return input.Split(';').Any(v=>String.Equals(Key(v),Key(target),StringComparison.OrdinalIgnoreCase));
 }
 static string Add(string input,string target) {
   if(Contains(input,target))return input;
   return input.Length==0?target:input+";"+target;
 }
 static string Remove(string input,string target) {
   var list=input.Split(';').ToList();
   for(int i=list.Count-1;i>=0;i--) {
     if(String.Equals(list[i],target,StringComparison.OrdinalIgnoreCase)){list.RemoveAt(i);break;}
   }
   return String.Join(";",list.ToArray());
 }
 static string GetRaw(RegistryKey env,out RegistryValueKind kind,out bool had) {
   object o=env.GetValue("Path",null,RegistryValueOptions.DoNotExpandEnvironmentNames);
   had=o!=null; kind=had?env.GetValueKind("Path"):RegistryValueKind.ExpandString;
   if(had && !(o is string))throw new Exception("User PATH is not a string.");
   if(kind!=RegistryValueKind.String && kind!=RegistryValueKind.ExpandString)throw new Exception("Unknown PATH registry type.");
   return had?(string)o:"";
 }
 static void Unmanage(RegistryKey env,RegistryKey state) {
   var owned=state.GetValue("ManagedPath") as string;
   if(String.IsNullOrEmpty(owned))return;
   RegistryValueKind kind; bool had; string value=GetRaw(env,out kind,out had);
   string updated=Remove(value,owned);
   if(value!=updated) {
      bool created=Convert.ToInt32(state.GetValue("CreatedPath",0))==1;
      if(created && updated.Length==0)env.DeleteValue("Path",false);
      else env.SetValue("Path",updated,kind);
   }
   state.DeleteValue("ManagedPath",false);state.DeleteValue("CreatedPath",false);
 }
 static void Test() {
   string target=@"D:\MAX Terminal";string initial=@"%LOCALAPPDATA%\Microsoft\WindowsApps;C:\Other;;";
   if(Remove(Add(initial,target),target)!=initial)throw new Exception("Preservation test failed");
   if(Add(target,target)!=target||Add(target.ToLowerInvariant(),target)!=target.ToLowerInvariant())throw new Exception("Idempotence failed");
   if(Remove(initial,target)!=initial)throw new Exception("Foreign PATH changed");
   if(Remove(target+";"+initial+";"+target,target)!=target+";"+initial)throw new Exception("Remove only one failed");
   if(Remove(Add("",target),target)!="")throw new Exception("Empty PATH test failed");
   Console.WriteLine("PATH preservation tests passed");
 }
 static int Main(string[] args) {
  try {
   if(args.Length==1 && args[0]=="--selftest"){Test();return 0;}
   if(args.Length!=2||(args[0]!="add"&&args[0]!="remove"))return 2;
   string target=Path.GetFullPath(args[1]).TrimEnd('\\');
   if(target.IndexOf(';')>=0||!File.Exists(Path.Combine(target,"kil.exe")))throw new Exception("Invalid CLI install path.");
   using(var env=Registry.CurrentUser.CreateSubKey(Env))using(var state=Registry.CurrentUser.CreateSubKey(State)){
      if(args[0]=="remove"){Unmanage(env,state);Notify();return 0;}
      string old=state.GetValue("ManagedPath") as string;
      if(!String.IsNullOrEmpty(old)&&!String.Equals(old,target,StringComparison.OrdinalIgnoreCase))Unmanage(env,state);
      RegistryValueKind kind;bool had;string value=GetRaw(env,out kind,out had);
      if(Contains(value,target)){Notify();return 0;}
      // Record ownership before writing. If the write fails, remove the
      // ownership marker so uninstall cannot remove an unrelated entry.
      state.SetValue("ManagedPath",target);state.SetValue("CreatedPath",had?0:1,RegistryValueKind.DWord);
      try{env.SetValue("Path",Add(value,target),kind);}catch{state.DeleteValue("ManagedPath",false);state.DeleteValue("CreatedPath",false);throw;}
      Notify();return 0;
   }
  } catch(Exception e){Console.Error.WriteLine(e.Message);return 1;}
 }
}
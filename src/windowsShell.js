import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';

// ShellExecute through the existing desktop Explorer process, NOT Start-Process
// from MAX's own process tree. This survives closure/crash of MAX and job objects.
export function quoteWindowsArg(value){
  const text=String(value);
  if(text && !/[\s"]/u.test(text))return text;
  return '"'+text.replace(/(\\*)"/g,'$1$1\\"').replace(/(\\+)$/g,'$1$1')+'"';
}
const psLiteral=value=>"'"+String(value).replaceAll("'","''")+"'";
export function explorerCommand(file,args,cwd,visible){
  const parameters=args.map(quoteWindowsArg).join(' ');
  return "$ErrorActionPreference='Stop'; $s=New-Object -ComObject Shell.Application; $h=0; $d=$s.Windows().FindWindowSW(0,0,8,[ref]$h,1); if(-not $d){throw 'Interactive Explorer is unavailable'}; $d.Document.Application.ShellExecute("+[psLiteral(file),psLiteral(parameters),psLiteral(cwd),"'open'",visible?'1':'0'].join(',')+");";
}
export async function launchViaExplorer(file,args=[],{cwd=os.homedir(),visible=true,platform=process.platform,spawnFn=spawn,timeout=10000}={}){
  if(platform!=='win32')throw new Error('Independent Explorer launch is available only on Windows.');
  if(typeof file!=='string'||!file||!Array.isArray(args)||args.some(x=>typeof x!=='string'))throw new TypeError('Invalid launch arguments');
  const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const encoded=Buffer.from(explorerCommand(file,args,cwd,visible),'utf16le').toString('base64');
  return new Promise((resolve,reject)=>{
    let settled=false,child,timer;
    const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve({opened:true,independent:true});};
    try{child=spawnFn(powershell,['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-EncodedCommand',encoded],{cwd:os.homedir(),windowsHide:true,stdio:'ignore',shell:false});}
    catch{finish(new Error('Could not launch through Explorer. Open the command manually.'));return;}
    child.once('error',()=>finish(new Error('Could not launch through Explorer. Open the command manually.')));
    child.once('close',code=>finish(code===0?null:new Error('Explorer did not accept the launch. Open the command manually.')));
    timer=setTimeout(()=>{if(!settled){try{child.kill?.();}catch{}finish(new Error('Explorer did not respond. Open the command manually.'));}},timeout);
    timer.unref?.();
  });
}

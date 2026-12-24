import fs from 'node:fs';
import path from 'node:path';
import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writeJson} from '../src/atomic.js';
import {claimSessionLock,releaseSessionLock} from '../src/session/processLock.js';
import {runtimePath,waitForRuntime} from './desktop-runtime.js';
import {openDesktopWindow} from './desktop.js';
const workerPath=fileURLToPath(new URL('./desktop.js',import.meta.url));
export async function runDesktopHost(workspacePath,{forkFn=fork,openWindow=openDesktopWindow,restartDelay=900,initialPort=1420,onEvent=()=>{}}={}){
 const workspace=path.resolve(workspacePath);
 const lock={session:{id:'desktop-host'},sessionManager:{globalDir:path.join(workspace,'.killermax')}};
 if(!claimSessionLock(lock)){
   const active=await waitForRuntime(workspace);
   if(active)openWindow(active.url);
   return null;
 }
 const file=runtimePath(workspace),logfile=path.join(workspace,'.killermax','desktop-host.log');
 const log=(message)=>{try{
   if(fs.existsSync(logfile)&&fs.statSync(logfile).size>128_000)fs.writeFileSync(logfile,'');
   fs.appendFileSync(logfile,new Date().toISOString()+' '+message+'\n');
 }catch{}onEvent(message);};
 let worker=null,port=initialPort,readyUrl=null,firstWindow=true,stopping=false,timer=null,failures=0;
 const stop=()=>{if(stopping)return;stopping=true;clearTimeout(timer);if(worker?.connected)worker.disconnect();else release();};
 const release=()=>{try{releaseSessionLock(lock);}catch{}};
 const start=()=>{
   if(stopping)return;
   log('Starting desktop worker');
   try{
    worker=forkFn(workerPath,[workspace],{cwd:workspace,env:{...process.env,KM_DESKTOP_MANAGED:'1',KM_DESKTOP_PORT:String(port)},stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});
   }catch{log('Worker launch failed');timer=setTimeout(start,Math.max(restartDelay,3000));return;}
   const current=worker;let started=false,handled=false;
   current.on('message',message=>{
     if(message?.type!=='ready'||!Number.isInteger(message.port)||message.port<1||message.port>65535||message.url!=='http://127.0.0.1:'+message.port||stopping)return;
     // Keep the original URL stable on restarts; the worker uses the same port.
     const changed=readyUrl&&readyUrl!==message.url;port=message.port;readyUrl=message.url;started=true;failures=0;
     try{writeJson(file,{workspace,hostPid:process.pid,workerPid:current.pid,url:readyUrl,updatedAt:new Date().toISOString()});}catch{log('Runtime file could not be written');}
     log('Desktop worker ready on port '+port);
     if(firstWindow||changed){firstWindow=false;try{openWindow(readyUrl);}catch{log('Browser launch failed');}}
   });
   const ended=(code,signal)=>{
     if(handled)return;handled=true;log('Desktop worker ended (code '+String(code)+', signal '+String(signal)+')');
     if(stopping){release();return;}
     if(!started)failures++;
     timer=setTimeout(start,Math.max(restartDelay,Math.min(15000,failures*2000)));
   };
   current.once('error',()=>ended(null,'launch-error'));current.once('exit',ended);
 };
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 process.once('exit',release);
 start();
 return {stop,get worker(){return worker;},get url(){return readyUrl;}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 runDesktopHost(process.argv[2]||process.cwd()).catch(error=>{console.error(error.message);process.exitCode=1;});
}

import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {sameWorkspace} from '../src/session/manager.js';
import {isPidAlive} from '../src/session/processLock.js';
export const runtimePath=workspace=>path.join(workspace,'.killermax','desktop-runtime.json');
// Fingerprint the installed runtime, not only the HTML entry point. Backend-only
// changes must trigger the same safe worker restart as a new Desktop bundle.
export function readBuildId(base=fileURLToPath(new URL('..',import.meta.url))){
 const hash=createHash('sha256');const files=['package.json'];
 function collect(relative,{include=()=>true,skip=()=>false}={}){
   for(const entry of fs.readdirSync(path.join(base,relative),{withFileTypes:true})){
     const name=relative+'/'+entry.name;
     if(skip(name))continue;
     if(entry.isDirectory())collect(name,{include,skip});
     else if(entry.isFile()&&include(name))files.push(name);
   }
 }
 // The legacy binary patcher and non-runtime backup files are never shipped.
 collect('src',{include:n=>n.endsWith('.js'),skip:n=>n==='src/patcher'});
 collect('scripts',{include:n=>/\.(?:js|mjs)$/.test(n)});
 if(!fs.existsSync(path.join(base,'desktop/dist/index.html')))throw new Error('Desktop build is missing. Run npm run build.');
 collect('desktop/dist');
 for(const name of files.sort()){
   hash.update(name+'\0');
   hash.update(createHash('sha256').update(fs.readFileSync(path.join(base,name))).digest());
 }
 return hash.digest('hex');
}
export function readRuntime(workspace){
 try{
   const data=JSON.parse(fs.readFileSync(runtimePath(workspace),'utf8'));
   const url=new URL(data.url);
   if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!url.port||!sameWorkspace(data.workspace,workspace)||!isPidAlive(data.hostPid))return null;
   return data;
 }catch{return null;}
}
export async function healthyRuntime(workspace){
 const data=readRuntime(workspace);if(!data)return null;
 try{const response=await fetch(data.url+'/api/status',{signal:AbortSignal.timeout(1800),redirect:'error'});const status=await response.json();return response.ok&&status.ok&&sameWorkspace(status.workspace,workspace)?{...data,buildId:status.buildId||null,canRestart:status.canRestart===true}:null;}catch{return null;}
}
export async function waitForRuntime(workspace,{timeout=18000,buildId=null}={}){
 const until=Date.now()+timeout;
 do{const data=await healthyRuntime(workspace);if(data&&(!buildId||data.buildId===buildId))return data;await delay(400);}while(Date.now()<until);
 return null;
}

import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {launchViaExplorer} from '../src/windowsShell.js';
import {healthyRuntime,waitForRuntime,readBuildId} from './desktop-runtime.js';
import {findBrowserPath,launchDesktop} from './desktop.js';
const root=fileURLToPath(new URL('..',import.meta.url));
const host=fileURLToPath(new URL('./desktop-host.js',import.meta.url));
export async function startPersistentDesktop(workspacePath){
 const workspace=path.resolve(workspacePath||root);
 if(!fs.statSync(workspace).isDirectory())throw new Error('Choose a project folder.');
 if(process.platform!=='win32')return launchDesktop({workspacePath:workspace});
 let existing=await healthyRuntime(workspace);
 if(existing){
   const wanted=readBuildId();
   if(existing.buildId&&existing.buildId!==wanted&&existing.canRestart){
     const response=await fetch(existing.url+'/api/runtime/restart',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedWorkerPid:existing.workerPid,expectedBuildId:existing.buildId}),signal:AbortSignal.timeout(8000)});
     const result=await response.json();if(!response.ok||!result.ok)throw new Error(result.error||'MAX is busy. Finish the active task before updating.');
     existing=await waitForRuntime(workspace,{timeout:25000,buildId:wanted});if(!existing)throw new Error('Desktop update is still starting. Try Desktop.cmd again.');
   }
   const browser=findBrowserPath();
   if(browser)await launchViaExplorer(browser,['--app='+existing.url,'--window-size=1440,900'],{cwd:workspace,visible:true});
   return existing;
 }
 // Launch hidden from the desktop Explorer process rather than the calling
 // terminal's job. The supervisor owns the worker and opens the visible GUI.
 await launchViaExplorer(process.execPath,[host,workspace],{cwd:workspace,visible:false});
 const ready=await waitForRuntime(workspace);
 if(!ready)throw new Error('MAX did not start. Check .killermax/desktop-host.log in the project.');
 return ready;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 startPersistentDesktop(process.argv[2]||root).then(info=>console.log('KillerMax Desktop: '+info.url)).catch(error=>{console.error(error.message);process.exitCode=1;});
}

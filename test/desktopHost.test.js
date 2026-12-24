import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {runDesktopHost} from '../scripts/desktop-host.js';
import {healthyRuntime,waitForRuntime,runtimePath} from '../scripts/desktop-runtime.js';
import {explorerCommand,quoteWindowsArg} from '../src/windowsShell.js';
test('Explorer launches fixed commands from interactive shell, safely quotes project paths',()=>{
 assert.equal(quoteWindowsArg('D:/a folder/'),'"D:/a folder/"');
 assert.match(explorerCommand('C:/Program Files/node.exe',['D:/a folder/host.js',"D:/user's files"],'D:/a folder',false),/FindWindowSW/);
 assert.ok(explorerCommand('C:/Windows/System32/cmd.exe',['/d','/k','codex','login'],'D:/test',true).includes('/d /k codex login'));
});
test('isolated Desktop supervisor restarts a crashed worker at the same URL without opening duplicate UI or losing data',{skip:existsSync(new URL('../desktop/dist/index.html',import.meta.url))?false:'Build Desktop first'},async t=>{
 const workspace=mkdtempSync(join(tmpdir(),'km-host-'));const opened=[],sessionId='recovery-'+randomUUID();
 const host=await runDesktopHost(workspace,{initialPort:0,restartDelay:250,openWindow:url=>opened.push(url)});
 t.after(async()=>{const child=host.worker;host.stop();if(child&&child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),delay(4000)]);rmSync(workspace,{recursive:true,force:true,maxRetries:5,retryDelay:200});});
 const first=await waitForRuntime(workspace,{timeout:15000});assert.ok(first);
 const created=await (await fetch(first.url+'/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:sessionId,title:'QA durable conversation',prompt:'offline fixture'})})).json();
 assert.equal(created.ok,true);
 const child=host.worker;assert.equal(child.pid,first.workerPid);assert.ok(child.kill());
 let next;
 for(let i=0;i<80;i++){await delay(200);const candidate=await healthyRuntime(workspace);if(candidate&&candidate.workerPid!==first.workerPid){next=candidate;break;}}
 assert.ok(next,'worker was not restarted');assert.equal(next.url,first.url);assert.equal(opened.length,1);
 const restored=await (await fetch(next.url+'/api/sessions/'+sessionId)).json();
 assert.equal(restored.session.messages[0].content,'offline fixture');
 await fetch(next.url+'/api/sessions/'+sessionId,{method:'DELETE'});
 const logs=readFileSync(join(workspace,'.killermax','desktop-host.log'),'utf8');
 assert.match(logs,/worker ended/);assert.match(logs,/worker ready on port/);
 const status=await (await fetch(next.url+'/api/status')).json();assert.ok(status.buildId);assert.equal(status.canRestart,true);
 const wrong=await fetch(next.url+'/api/runtime/restart',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedWorkerPid:0,expectedBuildId:status.buildId})});assert.equal(wrong.status,409);
 const update=await (await fetch(next.url+'/api/runtime/restart',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedWorkerPid:next.workerPid,expectedBuildId:status.buildId})})).json();assert.equal(update.restarting,true);
 let updated;for(let i=0;i<80;i++){await delay(200);const r=await healthyRuntime(workspace);if(r&&r.workerPid!==next.workerPid){updated=r;break;}}assert.ok(updated);assert.equal(updated.url,next.url);assert.equal(opened.length,1);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {claimWorkspaceLock,releaseWorkspaceLock,workspaceLocked} from '../src/session/workspaceLock.js';
import {ApiServer} from '../src/server/apiServer.js';
import {SessionManager} from '../src/session/manager.js';
import {ConfigManager} from '../src/config.js';
import {runRecorded} from '../src/session/run.js';
import {GitSandbox} from '../src/git/sandbox.js';

const lockModule=new URL('../src/session/workspaceLock.js',import.meta.url).href;
const cli=fileURLToPath(new URL('../src/cli/index.js',import.meta.url));
function fixture(t){
 const base=mkdtempSync(join(tmpdir(),'km-workspace-lock-'));
 t.after(()=>{if(resolve(base).startsWith(resolve(tmpdir())+'\\\\'))rmSync(base,{recursive:true,force:true});});
 const a=join(base,'a'),b=join(base,'b');mkdirSync(a);mkdirSync(b);
 return {base,a,b};
}
async function contender(workspace){
 const script=`import {claimWorkspaceLock,releaseWorkspaceLock} from ${JSON.stringify(lockModule)};
 let lease;process.on('message',m=>{if(m==='go'){lease=claimWorkspaceLock(process.argv[1],'child');process.send({won:!!lease});}
 if(m==='release'){releaseWorkspaceLock(lease);process.disconnect();}
 if(m==='crash')process.exit(0);});process.send('ready');`;
 const p=spawn(process.execPath,['--input-type=module','-e',script,workspace],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 const ready=await once(p,'message');assert.equal(ready[0],'ready');return p;
}
async function race(workspace){
 const contenders=await Promise.all([contender(workspace),contender(workspace)]);
 const waits=contenders.map(p=>once(p,'message'));contenders.forEach(p=>p.send('go'));
 const results=await Promise.all(waits);
 assert.equal(results.filter(([m])=>m.won).length,1);
 return {winner:contenders[results.findIndex(([m])=>m.won)],contenders};
}
async function closeRace(r){
 const closes=r.contenders.map(p=>once(p,'exit'));r.contenders.forEach(p=>p.send('release'));await Promise.all(closes);
}

test('two processes cannot acquire the same workspace simultaneously; stale owner recovery is also exclusive',async t=>{
 const {a,b}=fixture(t);
 let r=await race(a);
 assert.equal(workspaceLocked(a),true);assert.equal(claimWorkspaceLock(a),null);
 const other=claimWorkspaceLock(b);assert.ok(other);releaseWorkspaceLock(other);
 // Deliberately exit only our test owner without cleanup, then race two
 // fresh processes against the same stale generation.
 const loser=r.contenders.find(p=>p!==r.winner);
 const exits=r.contenders.map(p=>once(p,'exit'));loser.send('release');r.winner.send('crash');await Promise.all(exits);
 assert.equal(workspaceLocked(a),false);
 r=await race(a);assert.equal(workspaceLocked(a),true);
 await closeRace(r);assert.equal(workspaceLocked(a),false);
});
test('workspace lease blocks other entrypoints before adapter launch, even without any session lock',async t=>{
 const {base,a}=fixture(t);
 const sm=new SessionManager({workspacePath:a,globalDir:join(base,'sessions')});
 const config=new ConfigManager(a);config.load();
 let calls=0;
 const server=new ApiServer({workspacePath:a,sessionManager:sm,port:0,adapters:{get:()=>({run:async()=>{calls++;return {output:'offline'}}})}});
 server.skillRegistry.bridgePaths=[];server.skillRegistry.globalPath=server.pluginManager.globalPath=join(base,'empty');
 await server.start();t.after(()=>server.stop());
 const request=async(endpoint,body={})=>{const r=await fetch(server.url+'/api/'+endpoint,{method:'POST',body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 const sandbox=new GitSandbox({repoPath:a,storage:join(base,'checkpoints')});const cp=sandbox.createCheckpoint('before');
 const p=await contender(a),reply=once(p,'message');p.send('go');assert.equal((await reply)[0].won,true);
 try{
  assert.equal((await request('task',{sessionId:'different',mode:'coder',prompt:'offline'})).status,409);
  assert.equal((await request('deepwork/start',{goal:'offline'})).status,409);
  assert.equal((await request('checkpoint',{label:'blocked'})).status,409);
  assert.equal((await request('undo/'+cp.id)).status,409);
  assert.equal(calls,0);
  await assert.rejects(runRecorded({workspacePath:a,config,sessionManager:sm,prompt:'offline',execute:async()=>{throw Error('must not launch')}}),/Workspace is busy/);
  assert.throws(()=>sandbox.createCheckpoint('blocked'),/Workspace is busy/);
  assert.throws(()=>sandbox.undo(cp.id),/Workspace is busy/);
  const cliResult=spawnSync(process.execPath,[cli,'checkpoint','blocked'],{cwd:a,encoding:'utf8',env:{...process.env,NO_COLOR:'1'}});
  assert.notEqual(cliResult.status,0);assert.match(cliResult.stdout+cliResult.stderr,/Workspace is busy/);
 }finally{const exit=once(p,'exit');p.send('release');await exit;}
 assert.equal((await request('task',{sessionId:'different',mode:'coder',prompt:'offline'})).status,200);
 assert.equal(calls,1);
 assert.equal(workspaceLocked(a),false);
});
test('configured response language uses only fixed prefixes and does not change raw session history',async t=>{
 const {base,a}=fixture(t);
 const sm=new SessionManager({workspacePath:a,globalDir:join(base,'sessions')});const prompts=[];
 const server=new ApiServer({workspacePath:a,sessionManager:sm,port:0,adapters:{get:()=>({run:async({prompt})=>{prompts.push(prompt);return {output:'offline'}}})}});
 server.skillRegistry.bridgePaths=[];server.skillRegistry.globalPath=server.pluginManager.globalPath=join(base,'empty');
 await server.start();t.after(()=>server.stop());
 for(const [lang,name] of [['ru','Russian'],['en','English'],['zh','Chinese'],['ja','Japanese'],['de','German'],['fr injected','']]){
  const id='lang-'+prompts.length;
  const r=await fetch(server.url+'/api/task',{method:'POST',body:JSON.stringify({sessionId:id,mode:'coder',prompt:'raw goal',lang})});
  assert.equal(r.status,200);assert.equal(sm.getSession(id).messages[0].content,'raw goal');
  const prompt=prompts.at(-1);
  if(name)assert.ok(prompt.includes('Answer in '+name+'.'));else assert.doesNotMatch(prompt,/Answer in fr|fr injected/);
 }
});


test('DeepWork aborted outcome records a stop and preserves any completed partial output',async t=>{
 const {base,a}=fixture(t),sm=new SessionManager({workspacePath:a,globalDir:join(base,'sessions')});
 const config=new ConfigManager(a);config.load();
 for(const content of ['', 'actual partial result']){
  const id=content?'partial':'empty';
  const result=await runRecorded({workspacePath:a,sessionManager:sm,config,sessionId:id,prompt:'raw task',agent:'deepwork',
   execute:async()=>({aborted:true,success:false,content,metadata:{rounds:content?1:0}})});
  assert.equal(result.aborted,true);
  const last=sm.getSession(id).messages.at(-1);
  assert.equal(last.metadata.status,'aborted');assert.equal(last.metadata.partial,Boolean(content));
  assert.equal(last.content,content||'Task stopped.');assert.equal(workspaceLocked(a),false);
 }
});

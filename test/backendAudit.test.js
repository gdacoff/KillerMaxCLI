
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync,writeFileSync,readFileSync,mkdirSync,renameSync,symlinkSync,unlinkSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {ApiServer} from '../src/server/apiServer.js';
import {SessionManager} from '../src/session/manager.js';
import {claimSessionLock,releaseSessionLock} from '../src/session/processLock.js';

async function serverFixture(t,run){
 const workspace=mkdtempSync(join(tmpdir(),'km-backend-audit-'));
 const sm=new SessionManager({workspacePath:workspace,globalDir:join(workspace,'global')});
 const server=new ApiServer({workspacePath:workspace,port:0,sessionManager:sm,adapters:{get:()=>({run})}});
 server.skillRegistry.bridgePaths=[];server.skillRegistry.globalPath=server.pluginManager.globalPath=join(workspace,'empty');
 await server.start();
 t.after(async()=>{await server.stop();if(resolve(workspace).startsWith(resolve(tmpdir())+'\\'))rmSync(workspace,{recursive:true,force:true});});
 const post=async(path,body={})=>{const r=await fetch(server.url+'/api/'+path,{method:'POST',body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 const get=path=>fetch(server.url+'/api/'+path).then(r=>r.json());
 return {workspace,sm,server,post,get};
}
test('Desktop cannot start a second workspace task, DeepWork, snapshot or rollback during an independently locked console session',async t=>{
 let launches=0,snapshots=0,rollbacks=0;
 const {sm,server,post}=await serverFixture(t,async()=>{launches++;return {output:'offline'}});
 server.gitSandbox.createSnapshot=()=>{snapshots++;return {id:'sample'}};
 server.gitSandbox.undo=()=>{rollbacks++;return {restored:true}};
 const session=sm.createSession({id:'cli-session',customTitle:'CLI'});
 const lock={session,sessionManager:sm};assert.ok(claimSessionLock(lock));
 try{
  assert.equal((await post('task',{sessionId:'different',mode:'coder',prompt:'offline'})).status,409);
  assert.equal((await post('deepwork/start',{sessionId:'different',goal:'offline'})).status,409);
  assert.equal((await post('checkpoint',{label:'qa'})).status,409);
  assert.equal((await post('undo/sample')).status,409);
  assert.deepEqual([launches,snapshots,rollbacks],[0,0,0]);
 }finally{releaseSessionLock(lock);}
 assert.equal((await post('task',{sessionId:'different',mode:'coder',prompt:'offline'})).status,200);
 assert.equal((await post('checkpoint',{label:'qa'})).status,201);
 assert.equal((await post('undo/sample')).status,200);
 assert.deepEqual([launches,snapshots,rollbacks],[1,1,1]);
});

test('DeepWork stop remains active until the cancelled adapter settles and no new work races its cleanup',async t=>{
 const started=Promise.withResolvers(),unwind=Promise.withResolvers(),cancelled=Promise.withResolvers();
 const {post,get,server}=await serverFixture(t,async({signal})=>{
  started.resolve();await new Promise(r=>signal.addEventListener('abort',r,{once:true}));cancelled.resolve();await unwind.promise;throw signal.reason;
 });
 try{
 const start=await post('deepwork/start',{sessionId:'deep',goal:'offline',durationMinutes:1,budgetUsd:1});
 assert.equal(start.status,200);await started.promise;
 const stop=await post('deepwork/stop');assert.equal(stop.stopped,true);await cancelled.promise;
 const status=await get('deepwork/status');assert.equal(status.active,true);assert.equal(status.stopping,true);
 assert.equal((await post('task',{sessionId:'other',mode:'coder',prompt:'offline'})).status,409);
 assert.equal((await post('undo/sample')).status,409);
 }finally{unwind.resolve();}
 for(let i=0;i<50&&server.workspaceBusy();i++)await delay(20);
 assert.equal(server.workspaceBusy(),false);
 assert.equal((await get('deepwork/status')).active,false);
 assert.equal((await post('deepwork/stop')).stopped,false);
});
test('session reservation prevents creation over an ID already locked by another MAX window',async t=>{
 const {sm,post}=await serverFixture(t,async()=>({output:'offline'}));
 const lock={session:{id:'reserved'},sessionManager:sm};assert.ok(claimSessionLock(lock));
 try{assert.equal((await post('sessions',{id:'reserved',title:'not saved'})).status,409);assert.equal(sm.getSession('reserved'),null);}
 finally{releaseSessionLock(lock);}
 assert.equal((await post('sessions',{id:'reserved',title:'saved'})).status,201);
 assert.equal(sm.getSession('reserved').title,'saved');
});

test('legacy UI translation is pure and never retains or trusts arbitrary text in its cache',async t=>{
 const {workspace,post}=await serverFixture(t,async()=>{throw Error('No inference allowed')});
 const cache=join(workspace,'.killermax','i18n-cache.json');
 const opaque='opaque private text, never persisted';
 assert.equal(existsSync(cache),false);
 const first=await post('i18n/translate',{targetLang:'en',strings:['Wallpapers',opaque,'__proto__']});
 assert.equal(first.status,200);assert.equal(first.translations[opaque],opaque);
 assert.equal(Object.hasOwn(first.translations,'__proto__'),true);assert.equal(existsSync(cache),false);
 const historic=JSON.stringify({en:{[opaque]:'untrusted cached replacement'}});writeFileSync(cache,historic);
 const second=await post('i18n/translate',{targetLang:'en',strings:[opaque]});
 assert.equal(second.translations[opaque],opaque);assert.equal(readFileSync(cache,'utf8'),historic);
 assert.equal((await post('i18n/translate',{targetLang:'constructor',strings:[opaque]})).status,400);
});

test('assets cannot traverse an out-of-category junction or use Windows device names',async t=>{
 const {workspace,server,post}=await serverFixture(t,async()=>({output:'offline'}));
 const category=join(workspace,'.killermax','assets','wallpapers');
 const backup=join(workspace,'.killermax','assets','wallpapers-qa-original');
 const other=join(workspace,'outside-catalogue');
 mkdirSync(other);writeFileSync(join(other,'private.txt'),'qa fixture only');
 // Both the junction target and renamed directory are synthetic fixtures
 // within this disposable workspace. No user files are accessed.
 assert.ok(resolve(category).startsWith(resolve(workspace)+'\\'));
 assert.ok(resolve(other).startsWith(resolve(workspace)+'\\'));
 renameSync(category,backup);
 symlinkSync(other,category,'junction');
 try{
  assert.equal((await fetch(server.url+'/api/assets/file/wallpapers/private.txt')).status,409);
  assert.equal((await fetch(server.url+'/api/assets/list')).status,409);
  assert.equal((await post('assets/upload',{category:'wallpapers',filename:'new.txt',content:'no'})).status,409);
  assert.deepEqual(readdirSync(other),['private.txt']);
 }finally{unlinkSync(category);renameSync(backup,category);}
 assert.equal((await post('assets/upload',{category:'wallpapers',filename:'CON.txt',content:'no'})).status,400);
 assert.equal((await post('assets/upload',{category:'wallpapers',filename:'../relative.txt',content:'no'})).status,400);
 assert.equal((await post('assets/upload',{category:'wallpapers',filename:'malformed.txt',dataUrl:'not valid!'})).status,400);
 assert.equal((await post('assets/upload',{category:'wallpapers',filename:'invalid.txt',content:123})).status,400);
 assert.equal((await post('assets/upload',{category:'wallpapers',filename:'valid.txt',content:'ok'})).status,201);
 assert.equal((await fetch(server.url+'/api/assets/file/wallpapers/valid.txt')).status,200);
});

test('unknown CLI labels never silently fall back to AGY and prompt-only custom role edits retain engine/model',async t=>{
 const {post,server}=await serverFixture(t,async()=>({output:'offline'}));
 assert.equal((await post('roles?cached=1',{leadCli:'Codex',leadModel:'known',customRoles:{helper:{tool:'codex',model:'helper-model',prompt:'first'}}})).status,200);
 assert.equal((await post('roles?cached=1',{leadCli:'stale or invalid'})).status,400);
 assert.equal(server.config.getRole('lead').tool,'codex');assert.equal(server.config.getRole('lead').model,'known');
 assert.equal((await post('roles?cached=1',{roles:[{name:'helper',prompt:'second'}]})).status,200);
 const helper=server.config.getRole('helper');assert.equal(helper.tool,'codex');assert.equal(helper.model,'helper-model');assert.equal(helper.prompt,'second');
});

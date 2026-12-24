import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loginSpec,listLoginSpecs,openLoginTerminal} from '../src/adapters/login.js';
import {ApiServer} from '../src/server/apiServer.js';
import {SessionManager} from '../src/session/manager.js';

test('auth launcher uses only seven fixed documented commands, never arbitrary arguments',async()=>{
 assert.equal(listLoginSpecs().length,7);
 for(const spec of listLoginSpecs()){let script='';const got=await openLoginTerminal(spec,{platform:'win32',spawnFn:(_,args)=>{script=Buffer.from(args.at(-1),'base64').toString('utf16le');const em=new EventEmitter();queueMicrotask(()=>em.emit('close',0));return em;}});assert.equal(got.independent,true);assert.ok(script.includes('/d /k '+[spec.command,...spec.args].join(' ')));assert.match(script,/FindWindowSW/);assert.doesNotMatch(script,/logout|signout|taskkill/i);}
 assert.deepEqual(loginSpec('antigravity').args,['login']);
 assert.deepEqual(loginSpec('opencode').args,['auth','login']);
 assert.equal(loginSpec('agy & arbitrary'),null);
 let launched;
 const result=await openLoginTerminal({tool:'opencode',command:'malicious',args:['extra']},{platform:'win32',spawnFn:(cmd,args,opts)=>{
   launched={cmd,args,opts};const em=new EventEmitter();queueMicrotask(()=>em.emit('close',0));return em;
 }});
 assert.equal(result.command,'opencode auth login');assert.equal(result.opened,true);
 const launchScript=Buffer.from(launched.args.at(-1),'base64').toString('utf16le');
 assert.match(launchScript,/FindWindowSW/);
 assert.match(launchScript,/\/d \/k opencode auth login/);
 assert.doesNotMatch(launchScript,/malicious|extra/);
 assert.equal(launched.opts.shell,false);
 await assert.rejects(openLoginTerminal({tool:'xyz'},{platform:'win32'}),/Unsupported/);
});
test('setup probes draft CLI roles without saving or starting inference; login launches only on explicit POST',async t=>{
 const workspacePath=mkdtempSync(join(tmpdir(),'km-setup-'));
 const calls=[],launches=[];
 const adapter=tool=>({tool,getCommand:()=>tool,isAvailable:async()=>true,metadataRunner:async(command,args)=>{
  calls.push([command,args]);if(args[0]==='models')return {code:0,stdout:tool==='agy'?'gemini-4-neon-high  Gemini\n':'opencode/deepseek-v4.1-flash-free\n'};
  if(args[0]==='--version')return {code:0,stdout:tool==='agy'?'1.6.3':'opencode 2.4.4'};
  return {code:0,stdout:tool==='agy'?'Signed in':'[{"id":"deepseek"}]'};
 },run:async()=>{throw Error('Generation is forbidden in setup QA');}});
 const agy=adapter('agy'),oc=adapter('opencode');
 const registry={get:t=>['agy','antigravity'].includes(t)?agy:t==='opencode'?oc:null,checkAll:async()=>[{tool:'agy',installed:true},{tool:'opencode',installed:true}]};
 const server=new ApiServer({workspacePath,port:0,sessionManager:new SessionManager({workspacePath,globalDir:join(workspacePath,'sessions')}),adapters:registry,loginLauncher:async spec=>{launches.push(spec);return {opened:true};}});
 await server.start();t.after(async()=>{await server.stop();rmSync(workspacePath,{recursive:true,force:true});});
 const get=async path=>(await fetch(server.url+'/api/'+path)).json();
 const post=async(path,body)=>{const res=await fetch(server.url+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:res.status,...await res.json()};};
 const base=await get('setup');assert.equal(base.providers.length,7);assert.equal(base.roles[0].tool,'agy');
 const initial=server.config.getRole('lead');assert.equal(launches.length,0);
 const draft={lead:{tool:'agy',model:'gemini-4-neon-high'},coder:{tool:'opencode',model:'opencode/deepseek-v4.1-flash-free'}};
 const verified=await post('setup/probe',draft);
 assert.equal(verified.status,200);assert.equal(verified.roles[0].catalog,'listed');assert.equal(verified.roles[1].authentication,'configured');
 assert.deepEqual(server.config.getRole('lead'),initial);assert.equal(launches.length,0);
 assert.ok(calls.every(([,args])=>['models','--version','auth','login'].includes(args[0])));
 assert.equal((await post('setup/login',{tool:'agy',args:['anything']})).status,400);
 assert.equal((await post('setup/login',{tool:'agy & other'})).status,400);
 const auth=await get('setup/auth?tool=agy');assert.equal(auth.authentication,'signed-in');
 const existing=await post('setup/login',{tool:'opencode'});assert.equal(existing.alreadyConnected,true);assert.equal(existing.opened,false);assert.equal(launches.length,0);
 const signed=await post('setup/login',{tool:'agy'});assert.equal(signed.authenticated,true);assert.equal(launches.length,0);
 const launched=await post('setup/login',{tool:'opencode',force:true});
 assert.equal(launched.opened,true);assert.equal(launched.authenticated,false);assert.equal(launches.length,1);assert.equal((await post('setup/login',{tool:'opencode',force:true})).alreadyOpened,true);assert.equal(launches.length,1);assert.deepEqual(launches[0].args,['auth','login']);
 const saved=await post('roles',{revision:base.revision,...draft});
 assert.equal(saved.status,200);assert.equal(server.config.getRole('lead').model,draft.lead.model);
 assert.equal((await get('setup')).roles[0].model,draft.lead.model);
});

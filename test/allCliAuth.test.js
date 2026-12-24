import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCliAuthentication,fetchCatalog,parseCatalog} from '../src/adapters/connectivity.js';
import {buildModelDescriptor} from '../src/server/apiServer.js';
const fake=(tool,reply)=>({tool,getCommand:()=>tool,isAvailable:async()=>true,metadataRunner:reply});
test('Claude and Cursor use only documented status commands, redact private fields',async()=>{
 const a=fake('claude',async(_,args)=>{assert.deepEqual(args,['auth','status','--json']);return {code:0,stdout:JSON.stringify({loggedIn:true,email:'private@example.test',token:'secret'})};});
 const c=fake('cursor',async(_,args)=>{assert.deepEqual(args,['status','--format','json']);return {code:0,stdout:JSON.stringify({isAuthenticated:false,message:'private@example.test'})};});
 const ca=await checkCliAuthentication(a),cu=await checkCliAuthentication(c);
 assert.equal(ca.authentication,'signed-in');assert.equal(cu.authentication,'not-signed-in');
 assert.doesNotMatch(JSON.stringify({ca,cu}),/private@example|secret/);
 const error=await checkCliAuthentication(fake('claude',async()=>({code:1,stderr:'permission denied',stdout:'{"loggedIn":false}'})));
 assert.equal(error.authentication,'unknown');
});
test('Cursor catalogue checks only real models command, filters unrelated lines',async()=>{
 const a=fake('cursor',async(_,args)=>{assert.deepEqual(args,['models']);return {code:0,stdout:['Available models:','auto  Auto','claude-3.7-sonnet - Claude','gpt-6-sol  GPT','sk-secret-token  secret','login required'].join('\n')};});
 const result=await fetchCatalog(a);assert.deepEqual(result.models,['auto','claude-3.7-sonnet','gpt-6-sol']);assert.equal(result.verified,true);
 assert.deepEqual(parseCatalog('cursor','Not authenticated'),[]);
});
test('a provider catalogue never silently swaps the selected engine based on ID text',()=>{
 assert.equal(buildModelDescriptor('claude-sonnet-5.5','lead',{tool:'codex'}).engine,'Codex');
 assert.equal(buildModelDescriptor('gemini-4-neon-high','lead',{tool:'cursor'}).engine,'Cursor Agent');
 assert.equal(buildModelDescriptor('opencode/deepseek-v4.1-flash-free','coder',{tool:'opencode'}).engine,'OpenCode');
});

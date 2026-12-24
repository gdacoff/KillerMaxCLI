import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Writable,PassThrough} from 'node:stream';
import {fetchCodexModelIds,parseCodexModels} from '../src/adapters/codexCatalog.js';

function fakeServer(respond) {
  const calls=[];
  let ended=false,stopped=false,spawnArgs=null;
  const spawnFn=(command,args,options)=>{
    spawnArgs={command,args,options};
    const child=new EventEmitter();
    child.stdout=new PassThrough();
    child.stdin=new Writable({
      write(chunk,encoding,callback){
        for(const line of String(chunk).trim().split('\n')){
          const message=JSON.parse(line);
          calls.push(message);
          queueMicrotask(()=>{
            const response=message.method==="account/read"?{id:message.id,result:{account:{type:"chatgpt",planType:"plus",email:"private@example.test",workspaceName:"private-workspace"}}}:respond(message,calls);
            if(response!==undefined)child.stdout.write(JSON.stringify(response)+'\n');
          });
        }
        callback();
      },
    });
    child.stdin.once('finish',()=>{ended=true;queueMicrotask(()=>child.emit('close',0));});
    return child;
  };
  return {calls,spawnFn,stopFn:()=>{stopped=true;},get ended(){return ended;},get stopped(){return stopped;},get spawnArgs(){return spawnArgs;}};
}
test('Codex parser extracts only visible model IDs, deduplicates and never echoes metadata',()=>{
  assert.equal(parseCodexModels({}),null);
  assert.deepEqual(parseCodexModels({data:[{model:'gpt-6.3-astra',description:'private@example.test token-value'},null,{model:'gpt-6.3-astra'},
    {model:'gpt-6-sol',hidden:true},{model:'private@example.test'},{model:'invalid whitespace'},{id:'must-not-use-display-id'}]}),['gpt-6.3-astra']);
});
test('Codex metadata app-server initializes, pages only model/list, closes own stdin normally',async()=>{
  const server=fakeServer(message=>{
    if(message.method==='initialize')return {id:message.id,result:{userAgent:'private@example.test'}};
    if(message.method==='initialized')return;
    if(message.method==='model/list'&&!message.params.cursor)return {id:message.id,result:{
      data:[{model:'gpt-6.3-astra',id:'sentinel-token'},{model:'hidden-model',hidden:true}],nextCursor:'opaque-cursor'}};
    if(message.method==='model/list')return {id:message.id,result:{data:[{model:'gpt-6-sol'}],nextCursor:null}};
    throw Error('Forbidden request');
  });
  const result=await fetchCodexModelIds('codex',{spawnFn:server.spawnFn,stopFn:server.stopFn,timeout:1000});
  assert.deepEqual(result,{verified:true,models:['gpt-6.3-astra','gpt-6-sol'],issue:null,account:{type:'chatgpt',plan:'plus'}});
  assert.deepEqual(server.calls.map(m=>m.method),['initialize','initialized','account/read','model/list','model/list']);
  assert.deepEqual(server.calls[2].params,{refreshToken:false});
  assert.deepEqual(server.calls[3].params,{includeHidden:false,limit:100});
  assert.equal(server.calls[4].params.cursor,'opaque-cursor');
  assert.equal(server.ended,true);assert.equal(server.stopped,false);
  assert.deepEqual(server.spawnArgs.args,['app-server','--listen','stdio://','-c','analytics.enabled=false']);
  assert.doesNotMatch(JSON.stringify(result),/private@|private-workspace|sentinel|cursor/);
});
test('Codex catalogue timeout/abort/partial failure never reports guessed or incomplete models',async()=>{
  const stall=fakeServer(()=>undefined);
  assert.deepEqual(await fetchCodexModelIds('codex',{spawnFn:stall.spawnFn,stopFn:stall.stopFn,timeout:20}),{verified:false,models:[],issue:'timeout'});
  assert.equal(stall.ended,true);assert.equal(stall.stopped,false);
  const controller=new AbortController(),cancel=fakeServer(()=>undefined);
  const pending=fetchCodexModelIds('codex',{spawnFn:cancel.spawnFn,stopFn:cancel.stopFn,signal:controller.signal});
  controller.abort();
  assert.deepEqual(await pending,{verified:false,models:[],issue:'aborted'});
  assert.equal(cancel.ended,true);
  const partial=fakeServer(message=>message.method==='initialize'?{id:message.id,result:{}}:message.method==='model/list'?
    (message.params.cursor?{id:message.id,error:{code:-32603,message:'private@example.test'}}:{id:message.id,result:{data:[{model:'a-model'}],nextCursor:'cursor'}}):undefined);
  assert.deepEqual(await fetchCodexModelIds('codex',{spawnFn:partial.spawnFn,stopFn:partial.stopFn}),{verified:false,models:[],issue:'failed',account:{type:'chatgpt',plan:'plus'}});
});

test('Codex catalogue preserves only supported native effort and default',async()=>{
 const server=fakeServer(m=>m.method==='initialize'?{id:m.id,result:{}}:m.method==='model/list'?{id:m.id,result:{data:[
  {model:'gpt-test',defaultReasoningEffort:'high',supportedReasoningEfforts:[{reasoningEffort:'ultra',description:'private@example.test'},{reasoningEffort:'high'},{reasoningEffort:'invalid-key'},{reasoningEffort:'high'}]},
  {model:'gpt-other',defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'low'}]},
  {model:'hidden-model',hidden:true,supportedReasoningEfforts:[{reasoningEffort:'max'}]}
 ]}}:undefined);
 const result=await fetchCodexModelIds('codex',{spawnFn:server.spawnFn,stopFn:server.stopFn});
 assert.deepEqual(result.reasoning['gpt-test'],{levels:['high','ultra'],default:'high'});assert.deepEqual(result.account,{type:'chatgpt',plan:'plus'});
 assert.deepEqual(result.reasoning['gpt-other'],{levels:['low'],default:null});
 assert.equal(result.reasoning['hidden-model'],undefined);
 assert.doesNotMatch(JSON.stringify(result),/private@|invalid-key/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { AntigravityAdapter } from '../src/adapters/antigravity.adapter.js';
import { OpencodeAdapter } from '../src/adapters/opencode.adapter.js';
import { parseCatalog,fetchCatalog,checkTeamConnectivity,printConnectivity,assertCatalogModel } from '../src/adapters/connectivity.js';

const good=(stdout='')=>({code:0,stdout,stderr:''});
const missing={code:1,stdout:'Not signed in',stderr:''};
const blocked={code:1,stdout:'Not signed in',stderr:'PermissionDenied'};
const config={getRole:role=>role==='lead'?{tool:'agy',model:'retired-1-model'}:{tool:'opencode',model:'opencode/free-model'}};

function adapters({agyStatus=good('Signed in as private@example.test'),openCodeStatus=good('[{"provider":"deepseek","account":"private@example.test","value":"secret-value"}]')}={}) {
  const calls=[];
  const create=(Adapter,kind)=> {
    const adapter=new Adapter({metadataRunner:async (command,args)=>{
      calls.push({kind,args});
      if(args[0]==='models') return kind==='agy'?good('Model ID\tDescription\ngemini-4-neon-high\tNeon High\nclaude-opus-5-5-low\tExample\n'):good('opencode/free-model\ndeepseek/provider-model\n');
      if(args[0]==='--version') return good(kind==='agy'?'1.6.3':'opencode v2.4.4');
      if(args[0]==='login') return agyStatus;
      if(args[0]==='auth') return openCodeStatus;
      throw new Error('unexpected metadata command');
    }});
    adapter.isAvailable=()=>true;
    return adapter;
  };
  const agy=create(AntigravityAdapter,'agy'),oc=create(OpencodeAdapter,'opencode');
  return {agy,oc,calls,registry:{get:tool=>['agy','antigravity'].includes(tool)?agy:oc,checkAll:async()=>[{tool:'agy',installed:true},{tool:'opencode',installed:true}]}};
}

test('live metadata distinguishes signed-in, local credentials, missing model and listed model; no secrets or prompts',async()=>{
  const {registry,calls}=adapters();
  const report=await checkTeamConnectivity(config,registry);
  assert.equal(report.verifiedInference,false);
  const [lead,coder]=report.roles;
  assert.equal(lead.version,'1.6.3');
  assert.equal(lead.authentication,'signed-in');
  assert.equal(lead.catalog,'missing');
  assert.deepEqual(lead.modelsPreview,['gemini-4-neon-high','claude-opus-5-5-low']);
  assert.equal(coder.version,'v2.4.4');
  assert.equal(coder.authentication,'configured');
  assert.equal(coder.credentialCount,1);
  assert.equal(coder.catalog,'listed');
  for(const payload of [JSON.stringify(report),printConnectivity(report)]) {
    assert.doesNotMatch(payload,/private@example\.test|secret-value/);
    assert.doesNotMatch(payload,/verified inference: true/);
  }
  assert.deepEqual(calls.map(x=>x.args.join(' ')).sort(),[
    '--version','--version','auth list --format json','login --status','models','models',
  ]);
});

test('permissions failure cannot be reported as a signed-out account',async()=>{
  const {registry}=adapters({agyStatus:blocked});
  assert.equal((await checkTeamConnectivity(config,registry)).roles[0].authentication,'unknown');
  const second=adapters({agyStatus:missing});
  assert.equal((await checkTeamConnectivity(config,second.registry)).roles[0].authentication,'not-signed-in');
});

test('metadata parser ignores headings, suspicious lines, account IDs and non-model text',()=>{
  assert.deepEqual(parseCatalog('agy','Model ID\tLabel\n gemini-4-neon-high\tNeon\naccount@example.test\tEmail\nError: failed\n'),['gemini-4-neon-high']);
  assert.deepEqual(parseCatalog('opencode','opencode/free-model\nuser@example.test/key\nRandom text\n deepseek/provider-model\n'),['opencode/free-model','deepseek/provider-model']);
});

test('model catalogue cache never injects a stale default, then refuses known missing models before launching inference',async()=>{
  const {agy,oc,calls}=adapters();
  assert.deepEqual(await agy.listModels(),['gemini-4-neon-high','claude-opus-5-5-low']);
  assert.deepEqual(await agy.listModels(),['gemini-4-neon-high','claude-opus-5-5-low']);
  assert.equal(calls.filter(x=>x.kind==='agy'&&x.args[0]==='models').length,1);
  await assert.rejects(agy.run({prompt:'fixture not sent',model:'retired-1-model'}),/not listed.*No model request was started/);
  await assert.rejects(oc.run({prompt:'fixture not sent',model:'opencode/missing'}),/not listed.*No model request was started/);
  assert.ok(calls.every(x=>x.args[0]==='models'));
  await assertCatalogModel(agy,'gemini-4-neon-high');
});

test('selected model is not rejected when metadata could not be established; catalogue status stays unknown',async()=>{
  const adapter=new AntigravityAdapter({metadataRunner:async()=>({code:1,stdout:'',stderr:'Connection refused'})});
  assert.deepEqual(await adapter.listModels(),[]);
  await assertCatalogModel(adapter,'unverified-model');
});

test('AGY default/auto does not pass a fictitious --model name',()=>{
  const adapter=new AntigravityAdapter();
  for(const model of ['auto','default']) assert.deepEqual(adapter.getArgs({prompt:'x',model}),['-p','x','--output-format','stream-json']);
});

test('connectivity API returns sanitized metadata without loading real CLI providers',async()=>{
  const { ApiServer }=await import('../src/server/apiServer.js');
  const {SessionManager}=await import('../src/session/manager.js');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const workspace=await mkdtemp(join(tmpdir(),'kil-connectivity-api-'));
  const {registry,calls}=adapters();
  const server=new ApiServer({port:0,workspacePath:workspace,adapters:registry,
    sessionManager:new SessionManager({workspacePath:workspace,globalDir:join(workspace,'sessions')})});
  try {
    await server.start();
    const response=await fetch(server.url+'/api/team/connectivity',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    assert.equal(response.status,200);
    const report=await response.json();
    assert.equal(report.ok,true);
    assert.equal(report.verifiedInference,false);
    assert.equal(report.roles.length,2);
    assert.doesNotMatch(JSON.stringify(report),/private@example\.test|secret-value/);
    assert.equal(calls.length,6);
  } finally {await server.stop();await rm(workspace,{recursive:true,force:true,maxRetries:4});}
});



test('team preflight validates both roles before any model run or task hook',async()=>{
  const {TeamPipeline}=await import('../src/orchestrator/pipeline.js');
  const {agy,oc,registry,calls}=adapters();
  const runs=[],hooks=[];
  agy.run=async()=>{runs.push('lead');return {output:'fixture lead'};};
  oc.run=async()=>{runs.push('coder');return {output:'fixture coder'};};
  const invalid={getRole:role=>role==='lead'?{tool:'agy',model:'gemini-4-neon-high'}:{tool:'opencode',model:'opencode/missing'}};
  await assert.rejects(new TeamPipeline().runTeamTask({
    prompt:'fixture only, never sent',config:invalid,registry,
    pluginManager:{runHook:async(...args)=>hooks.push(args)},
  }),/Coder preflight:.*opencode\/missing.*No model request was started/);
  assert.deepEqual(runs,[]);
  assert.deepEqual(hooks,[]);
  assert.deepEqual(calls.map(x=>x.kind+':'+x.args.join(' ')).sort(),['agy:models','opencode:models']);
  // A corrected choice can use the same verified catalogues from preflight.
  const valid={getRole:role=>role==='lead'?{tool:'agy',model:'gemini-4-neon-high'}:{tool:'opencode',model:'opencode/free-model'}};
  await new TeamPipeline().runTeamTask({prompt:'fixture only',config:valid,registry});
  assert.deepEqual(runs,['lead','coder']);
  assert.equal(calls.length,2);
});

test('missing Coder executable prevents Lead from running',async()=>{
  const {TeamPipeline}=await import('../src/orchestrator/pipeline.js');
  const {agy,oc,registry}=adapters();
  let launched=0;
  agy.run=oc.run=async()=>{launched++;return {output:'fixture'};};
  oc.isAvailable=()=>false;
  const valid={getRole:role=>role==='lead'?{tool:'agy',model:'gemini-4-neon-high'}:{tool:'opencode',model:'opencode/free-model'}};
  await assert.rejects(new TeamPipeline().runTeamTask({prompt:'never sent',config:valid,registry}),
    /Coder preflight:.*CLI executable.*not found.*Neither agent was started/);
  assert.equal(launched,0);
});

test('Desktop task endpoint clearly reports invalid Coder configuration before any model launch',async()=>{
  const { ApiServer }=await import('../src/server/apiServer.js');
  const {SessionManager}=await import('../src/session/manager.js');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const workspace=await mkdtemp(join(tmpdir(),'kil-team-preflight-api-'));
  const {registry,agy,oc,calls}=adapters();
  let launched=0;
  agy.run=oc.run=async()=>{launched++;return {output:'fixture'};};
  const server=new ApiServer({port:0,workspacePath:workspace,adapters:registry,
    sessionManager:new SessionManager({workspacePath:workspace,globalDir:join(workspace,'sessions')})});
  server.skillRegistry.globalPath=server.pluginManager.globalPath=join(workspace,'empty');
  server.skillRegistry.bridgePaths=[];
  try {
    server.config.load();
    server.config.setRole('lead','agy','gemini-4-neon-high');
    server.config.setRole('coder','opencode','opencode/missing');
    await server.start();
    const response=await fetch(server.url+'/api/task',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mode:'team',prompt:'fixture only, never sent'}),
    });
    assert.equal(response.status,502);
    const result=await response.json();
    assert.equal(result.ok,false);
    assert.match(result.error,/Coder preflight:.*opencode\/missing.*No model request was started/);
    assert.equal(launched,0);
    assert.equal(calls.length,2);
    const session=server.sessionManager.getSession(result.sessionId);
    assert.equal(session.messages.at(-1).metadata.status,'error');
  } finally {await server.stop();await rm(workspace,{recursive:true,force:true,maxRetries:4});}
});

test('Codex uses read-only login status and actual version without a fabricated model catalogue',async()=>{
  const {CodexAdapter}=await import('../src/adapters/codex.adapter.js');
  const {checkCliAuthentication,catalogKind}=await import('../src/adapters/connectivity.js');
  const calls=[];
  const codex=new CodexAdapter({catalogRunner:async()=>({verified:true,models:['custom-model','gpt-6-sol'],issue:null}),metadataRunner:async (command,args)=>{
    assert.equal(command,'codex');calls.push(args.join(' '));
    if(args[0]==='--version')return good('codex-cli 0.169.0');
    if(args.join(' ')==='login status')return good('Logged in using ChatGPT\nprivate@example.test token-value');
    throw new Error('Unsupported metadata command');
  }});
  codex.isAvailable=()=>true;
  assert.equal(catalogKind(codex),'codex');
  const auth=await checkCliAuthentication(codex);
  assert.equal(auth.authentication,'signed-in');
  assert.equal(auth.credentialCount,null);
  assert.equal(auth.version,null);
  assert.deepEqual(calls,['login status']);
  calls.length=0;
  const report=await checkTeamConnectivity({getRole:()=>({tool:'codex',model:'custom-model'})},
    {get:()=>codex,checkAll:async()=>[{tool:'codex',installed:true}]});
  const role=report.roles[0];
  assert.equal(role.authentication,'signed-in');
  assert.equal(role.version,'0.169.0');
  assert.equal(role.catalog,'listed');
  assert.equal(role.catalogCount,2);
  assert.deepEqual(role.modelsPreview,['custom-model','gpt-6-sol']);
  assert.equal(role.verifiedInference,false);
  assert.deepEqual(calls,['--version','login status']);
  assert.doesNotMatch(JSON.stringify(report),/private@example\.test|token-value/);
});

test('Codex distinguishes signed-out from permission, timeout and unrecognized failures',async()=>{
  const {CodexAdapter}=await import('../src/adapters/codex.adapter.js');
  const {checkCliAuthentication}=await import('../src/adapters/connectivity.js');
  for(const [status,expected] of [
    [{code:1,stdout:'',stderr:'Not logged in'},'not-signed-in'],
    [{code:1,stdout:'Not logged in',stderr:'Access is denied'},'unknown'],
    [{code:1,stdout:'Not logged in',timeout:true},'unknown'],
    [{code:0,stdout:'unexpected output'},'unknown'],
    [{code:0,stdout:'Logged in using an API key'},'signed-in'],
    [{code:0,stdout:'',stderr:'Logged in using ChatGPT'},'signed-in'],
  ]) {
    const adapter=new CodexAdapter({metadataRunner:async (_,args)=>{
      assert.deepEqual(args,['login','status']);
      return status;
    }});adapter.isAvailable=()=>true;
    assert.equal((await checkCliAuthentication(adapter)).authentication,expected);
  }
  let called=false;
  const adapter=new CodexAdapter({metadataRunner:async ()=>{called=true;return good();}});
  adapter.isAvailable=()=>false;
  assert.equal((await checkCliAuthentication(adapter)).authentication,'unknown');
  assert.equal(called,false);
});

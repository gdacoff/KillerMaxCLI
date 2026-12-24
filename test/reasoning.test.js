import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ConfigManager} from '../src/config.js';
import {CodexAdapter} from '../src/adapters/codex.adapter.js';
import {assertReasoningLevel,fetchCatalog} from '../src/adapters/connectivity.js';
import {ModelPicker} from '../src/cli/modelPicker.js';
import {TeamPipeline} from '../src/orchestrator/pipeline.js';
const meta={account:{type:'chatgpt',plan:'pro'},verified:true,models:['gpt-test','gpt-limited'],reasoning:{'gpt-test':{levels:['low','high','ultra'],default:'low'},'gpt-limited':{levels:['low'],default:'low'}},issue:null};
test('real Codex argument uses native model_reasoning_effort only when explicitly selected',()=>{
 const adapter=new CodexAdapter();
 assert.deepEqual(adapter.getArgs({prompt:'test',model:'gpt-test',reasoningEffort:'ultra'}),['exec','--skip-git-repo-check','-m','gpt-test','-c','model_reasoning_effort="ultra"','--','test']);
 assert.deepEqual(adapter.getArgs({prompt:'test',model:'default'}),['exec','--skip-git-repo-check','--','test']);
 assert.throws(()=>adapter.getArgs({prompt:'test',model:'gpt-test',reasoningEffort:'malicious'}),/Invalid/);
});
test('unsupported level is rejected before inference, including model-specific differences',async()=>{
 const adapter=new CodexAdapter({catalogRunner:async()=>meta});
 await assertReasoningLevel(adapter,'gpt-test','ultra');
 await assert.rejects(adapter.run({prompt:'never sent',model:'gpt-limited',reasoningEffort:'ultra'}),/No model request/);
});
test('CLI picker persists native selection and team pipeline applies shared configuration',async t=>{
 const cwd=mkdtempSync(join(tmpdir(),'km-reasoning-'));t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const cfg=new ConfigManager(cwd);cfg.load();cfg.setRole('lead','codex','gpt-test');
 let actual;
 const adapter={tool:'codex',getCommand:()=> 'codex',catalogRunner:async()=>meta,listModels:async()=> (await fetchCatalog(adapter)).models,run:async opts=>{actual=opts;return {output:'ok'};}};
 const registry={get:tool=>tool==='codex'?adapter:null};
 const picker=new ModelPicker({config:cfg,registry});await picker.open();
 picker.prevEffort();assert.equal(picker.selectedReasoning,'ultra');await picker.applySelection();
 const reload=new ConfigManager(cwd);reload.load();assert.equal(reload.getRole('lead').reasoningEffort,'ultra');
 assert.equal(reload.listRoles().find(r=>r.name==='lead').reasoningEffort,'ultra');
 await new TeamPipeline().runLeadTask({prompt:'test',config:reload,registry,workspacePath:cwd});assert.equal(actual.reasoningEffort,'ultra');
 reload.setRole('lead','codex','gpt-limited');assert.equal(reload.getRole('lead').reasoningEffort,undefined);
 reload.setReasoningEffort('lead','low');reload.setReasoningEffort('lead','default');assert.equal(reload.getRole('lead').reasoningEffort,undefined);
});

test('plan filtering uses official account type, hides Ultra on Plus and unknown, checks again after downgrade',async()=>{
 const {parseCodexAccount,codexReasoningAccess}=await import('../src/adapters/codexPlan.js');
 assert.deepEqual(parseCodexAccount({account:{type:'chatgpt',planType:'plus',email:'private@example.test',workspaceName:'private'}}),{type:'chatgpt',plan:'plus'});
 assert.deepEqual(parseCodexAccount({account:{type:'chatgpt',planType:'private-secret'}}),{type:'chatgpt',plan:'unknown'});
 assert.deepEqual(parseCodexAccount({account:{type:'apiKey',key:'test-secret'}}),{type:'apiKey',plan:null});
 const m={levels:['low','max','ultra'],default:'low'};
 assert.deepEqual(codexReasoningAccess(m,{type:'chatgpt',plan:'plus'}).levels,['low','max']);
 assert.equal(codexReasoningAccess(m,{type:'chatgpt',plan:'plus'}).blocked.ultra,'plan');
 assert.equal(codexReasoningAccess(m,{type:'chatgpt',plan:'prolite'}).levels.at(-1),'ultra');
 assert.equal(codexReasoningAccess(m,{type:'chatgpt',plan:'enterprise'}).blocked.ultra,'unverified');
 assert.equal(codexReasoningAccess(m,undefined).blocked.ultra,'unverified');
 assert.equal(codexReasoningAccess(m,{type:'apiKey',plan:null}).levels.at(-1),'ultra');
 let plan='pro';
 const a=new CodexAdapter({catalogRunner:async()=>({...meta,account:{type:'chatgpt',plan}})});
 await assertReasoningLevel(a,'gpt-test','ultra');plan='plus';
 await assert.rejects(a.run({prompt:'never sent',model:'gpt-test',reasoningEffort:'ultra'}),/not available on the current ChatGPT plan/);
});

test('changing the named lead CLI keeps linked ensemble member and native effort synchronized',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'km-role-persist-'));t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const a=new ConfigManager(cwd);a.load();const before=a.getEnsemble().members.find(m=>m.id==='reviewer');
 a.transaction(()=>{a.setRole('lead','codex','gpt-test');a.setReasoningEffort('lead','high')},a.revision);
 const b=new ConfigManager(cwd);b.load();
 assert.equal(b.getRole('lead').tool,'codex');const m=b.getEnsemble().members.find(m=>m.id==='lead');
 assert.equal(m.tool,'codex');assert.equal(m.model,'gpt-test');assert.equal(m.reasoningEffort,'high');
 assert.deepEqual(b.getEnsemble().members.find(m=>m.id==='reviewer'),before);
 b.setRole('lead','codex','default');assert.equal(b.getEnsemble().members.find(m=>m.id==='lead').reasoningEffort,undefined);
});

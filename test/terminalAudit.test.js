import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ConfigManager} from '../src/config.js';
import {RoleModal} from '../src/cli/roleModal.js';
import {DurerModal} from '../src/cli/durerModal.js';
import {SessionManager} from '../src/session/manager.js';
const cli=fileURLToPath(new URL('../src/cli/index.js',import.meta.url));
function sandbox(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kil-terminal-audit-'));
 t.after(()=>{if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('kil-terminal-audit-'))fs.rmSync(dir,{recursive:true,force:true});});
 const env={...process.env,HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,TEMP:dir,TMP:dir,PATH:dir,NO_COLOR:'1',KILLERMAX_COLOR:'0',KILLERMAX_TRUST_PROJECT_PLUGINS:'0',DEEPSEEK_API_KEY:'',ANTHROPIC_AUTH_TOKEN:'',OPENROUTER_API_KEY:''};
 const run=(args,input)=>spawnSync(process.execPath,[cli,...args],{cwd:dir,env,input,encoding:'utf8',timeout:15000});
 return {dir,run};
}
test('real CLI processes valid queued commands only until explicit exit',t=>{
 const {dir,run}=sandbox(t);
 const result=run([], '/role set lead codex intended-model\n/ensemble budget 0 0\n/ensemble status\n/exit\n/role set lead agy accidental-model\n');
 assert.equal(result.status,0,result.stderr);
 const c=new ConfigManager(dir);c.load();
 assert.equal(c.getRole('lead').tool,'codex');assert.equal(c.getRole('lead').model,'intended-model');
 assert.equal(c.getEnsemble().budget.maxUsd,0);
 assert.match(result.stdout,/max \$0\.00 USD/);
 assert.doesNotMatch(result.stdout,/accidental-model/);
});
test('one shot -c is stripped instead of silently turning into a REPL or paid task',t=>{
 const {run}=sandbox(t);
 const result=run(['-c','ensemble','status'],'/exit\n');
 assert.equal(result.status,0,result.stderr);
 assert.match(result.stdout,/CLI Ensemble/);
 assert.doesNotMatch(result.stdout,/Type \/help/);
 const missing=run(['team'],'');
 assert.equal(missing.status,1);
 assert.match(missing.stderr,/Usage: kil team/);
});
test('changing custom role via setup persists and new tool uses native default',async t=>{
 const {dir}=sandbox(t);const c=new ConfigManager(dir);c.load();
 c.addCustomRole('reviewer','agy','original','review');
 const m=new RoleModal({config:c,registry:{get:()=>null}});await m.open();
 const role=m.roles.find(r=>r.name==='reviewer');m.cycleTool(role);
 assert.equal(role.model,'default');
 role.tool='codex';role.model='chosen';
 assert.equal(await m.saveAll(),true);
 const fresh=new ConfigManager(dir);fresh.load();
 assert.equal(fresh.getRole('reviewer').tool,'codex');
 assert.equal(fresh.getRole('reviewer').model,'chosen');
 m.close();
});
test('setup rejects a stale draft when another MAX window changes config',async t=>{
 const {dir}=sandbox(t);const a=new ConfigManager(dir);a.load();
 const m=new RoleModal({config:a,registry:{get:()=>null}});await m.open();
 const b=new ConfigManager(dir);b.load();b.setRole('lead','codex','default');
 m.roles.find(r=>r.name==='lead').model='wrong';
 assert.equal(await m.saveAll(),false);
 assert.match(m.statusMessage,/Save failed/);
 assert.equal(m.isOpen,true);
 const fresh=new ConfigManager(dir);fresh.load();assert.equal(fresh.getRole('lead').tool,'codex');
 m.close();
});
test('session archive only displays actionable sessions from the active workspace',async t=>{
 const {dir}=sandbox(t);const a=path.join(dir,'a'),b=path.join(dir,'b'),globalDir=path.join(dir,'global');
 fs.mkdirSync(a);fs.mkdirSync(b);
 const ma=new SessionManager({workspacePath:a,globalDir}),mb=new SessionManager({workspacePath:b,globalDir});
 const local=ma.createSession();mb.createSession();
 const m=new DurerModal({sessionManager:ma,workspacePath:a});await m.open();
 assert.deepEqual(m.sessions.map(s=>s.id),[local.id]);m.close();
});

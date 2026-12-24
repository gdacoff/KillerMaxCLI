import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { ConfigManager } from '../src/config.js';
import { TestWatchdog } from '../src/court/testWatchdog.js';
import { writeJson } from '../src/atomic.js';
import { EnsembleOrchestrator } from '../src/orchestrator/ensemble.js';
import { DeepWorkEngine } from '../src/orchestrator/deepWork.js';

function directory(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'km-workflow-'));
  t.after(() => fs.rmSync(dir,{force:true,recursive:true}));
  return dir;
}

const entry = fileURLToPath(new URL('../src/cli/index.js',import.meta.url));
test('CLI round trip on an unborn branch preserves Unicode, trailing spaces and untracked files', t=>{
  const cwd = directory(t);
  execFileSync('git',['init','-q'],{cwd});
  function cli(args,code=0) {
    const run = spawnSync(process.execPath,[entry,...args],{cwd,encoding:'utf8',timeout:15000});
    assert.equal(run.status,code,run.stderr || run.stdout);
    return run.stdout;
  }
  const file = path.join(cwd,'тест 01.js');
  fs.writeFileSync(file,'debugger;  \n');
  assert.match(cli(['judge'],1),/тест 01\.js:1/);
  assert.match(cli(['diff']),/\+debugger;  /);
  assert.match(cli(['checkpoint','before']),/#1/);
  fs.writeFileSync(file,'// after\n');
  fs.writeFileSync(path.join(cwd,'second.txt'),'new');
  assert.match(cli(['undo','1']),/#2/);
  assert.equal(fs.readFileSync(file,'utf8').trimEnd(),'debugger;');
  assert.ok(!fs.existsSync(path.join(cwd,'second.txt')));
  cli(['undo','2']);
  assert.equal(fs.readFileSync(path.join(cwd,'second.txt'),'utf8'),'new');
  assert.equal(fs.readFileSync(file,'utf8').trim(),'// after');
});

test('failed JSON serialization keeps the previous file and leaves no temporary files',t=>{
  const cwd = directory(t), file = path.join(cwd,'data.json');
  writeJson(file,{lastGood:true});
  const cycle = {};
  cycle.ref = cycle;
  assert.throws(()=>writeJson(file,cycle));
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{lastGood:true});
  assert.deepEqual(fs.readdirSync(cwd),['data.json']);
});

test('config recovery preserves successive corrupt versions', t=>{
  const config = new ConfigManager(directory(t));
  config.load();
  for (const text of ['corrupt one','corrupt two']) {
    fs.writeFileSync(config.configPath,text);
    config.load();
  }
  const backups = fs.readdirSync(config.configDir).filter(name=>name.includes('.bak'));
  assert.equal(backups.length,2);
  assert.deepEqual(backups.map(name=>fs.readFileSync(path.join(config.configDir,name),'utf8')).sort(),['corrupt one','corrupt two']);
});

test('watchdog serializes bursts and stops the running test when disabled',async t=>{
  const dir = directory(t);
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({scripts:{test:'node --test'}}));
  const runs = [];
  const watcher = new TestWatchdog({repoPath:dir,runner:(_,signal)=>new Promise(resolve=>{
    runs.push({resolve,signal});
    signal.addEventListener('abort',()=>resolve({passed:false}),{once:true});
  })});
  t.after(()=>watcher.stop());
  watcher.start();
  const first = watcher.run();
  await watcher.run();
  await watcher.run();
  assert.equal(runs.length,1);
  runs[0].resolve({passed:true});
  await first;
  assert.equal(runs.length,2);
  watcher.stop();
  assert.ok(runs[1].signal.aborted);
  assert.equal(watcher.status().result.passed,true);
});

test('one failed member cancels and joins its peers before returning',async ()=>{
  let joined = false;
  const registry = {get:tool=>({run:async ({signal})=>{
    if (tool==='one') throw Error('failed member');
    await new Promise(resolve=>signal.addEventListener('abort',()=>setTimeout(resolve,30),{once:true}));
    joined = true;
    return {output:'cancelled'};
  }})};
  const runner = new EnsembleOrchestrator({registry});
  await assert.rejects(runner.runParallel({prompt:'task',members:[{id:'one',tool:'one'},{id:'two',tool:'two'}]}),/failed member/);
  assert.equal(joined,true);
});

test('DeepWork preserves a complete result when a single round reaches the cap', async t=>{
  const workspacePath = directory(t);
  const registry = {get:()=>({run:async()=>({output:'completed result',costUsd:0.6})})};
  const engine = new DeepWorkEngine({config:new ConfigManager(workspacePath),registry});
  const result = await engine.run({prompt:'task',durationMs:4000,maxBudgetUsd:1,workspacePath});
  assert.equal(result.roundsCompleted,1);
  assert.equal(result.lastOutput,'completed result');
  assert.equal(result.spent.usd,1.2);
  assert.equal(result.timedOut,false);
});

test('creating a plugin twice never replaces an existing entry', async t=>{
  const {PluginManager} = await import('../src/plugins/manager.js');
  const workspacePath = directory(t);
  const plugins = new PluginManager({workspacePath});
  plugins.createPlugin({name:'local-test'});
  const file = path.join(plugins.projectPath,'local-test','index.js');
  fs.writeFileSync(file,'// existing code');
  assert.throws(()=>plugins.createPlugin({name:'local-test'}),/уже существует/);
  assert.equal(fs.readFileSync(file,'utf8'),'// existing code');
});

test('session picker keeps selection across reordering and confirms only the selected deletion', async t=>{
  const {DurerModal} = await import('../src/cli/durerModal.js');
  let sessions = [{id:'a',title:'one'},{id:'b',title:'two'}];
  const modal = new DurerModal({sessionManager:{
    listSessions:()=>sessions.slice(),
    deleteSession:id=>{sessions=sessions.filter(m=>m.id!==id);},
  }});
  await modal.open();
  t.after(()=>modal.close());
  modal.down();
  modal.requestDelete();
  assert.equal(sessions.length,2);
  sessions.reverse();
  modal.loadSessions();
  assert.equal(modal.sessions[modal.selectedIndex].id,'b');
  modal.up();
  assert.equal(modal.requestDelete(),undefined);
  assert.equal(sessions.length,2);
  assert.equal(modal.requestDelete(),'a');
  assert.deepEqual(sessions.map(s=>s.id),['b']);
});

test('CLI model detail selection survives restart and influences the next prompt',async t=>{
  const {ModelPicker} = await import('../src/cli/modelPicker.js');
  const {TeamPipeline} = await import('../src/orchestrator/pipeline.js');
  const workspacePath = directory(t);
  const config = new ConfigManager(workspacePath);
  let input;
  const registry = {get:()=>({listModels:async()=>['test'],run:async({prompt})=>{
    input = prompt;
    return {output:'done'};
  }})};
  const picker = new ModelPicker({config,registry});
  await picker.open();
  picker.nextEffort();
  await picker.applySelection();
  config.load();
  assert.equal(config.getRole('lead').effort,'low');
  await new TeamPipeline().runLeadTask({workspacePath,config,registry,prompt:'test'});
  assert.match(input,/Keep the response brief/);
});

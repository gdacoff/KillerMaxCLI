import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApiServer } from '../src/server/apiServer.js';
import { SessionManager } from '../src/session/manager.js';
import { claimSessionLock, releaseSessionLock } from '../src/session/processLock.js';
import { AntigravityAdapter } from '../src/adapters/antigravity.adapter.js';
import { DeepWorkEngine } from '../src/orchestrator/deepWork.js';
import { parseAntigravityUsage, fetchLiveDeepSeekBalance } from '../src/cli/usageModal.js';

async function setup(t, run) {
  const workspacePath = mkdtempSync(join(tmpdir(), 'km-tasks-'));
  const sessionManager = new SessionManager({ workspacePath, globalDir:join(workspacePath,'global') });
  const calls = [];
  const adapters = { get: tool => ({
    run: async opts => { calls.push({tool,...opts}); return run ? run(opts) : {output: tool + ' answer'}; },
  }) };
  const server = new ApiServer({port:0, workspacePath, sessionManager, adapters});
  server.skillRegistry.globalPath = server.pluginManager.globalPath = join(workspacePath,'empty');
  server.skillRegistry.bridgePaths = [];
  await server.start();
  t.after(() => server.stop());
  const post = async (endpoint, data) => {
    const response = await fetch(server.url + '/api/' + endpoint, {method:'POST', body:JSON.stringify(data)});
    return { status:response.status, ...await response.json() };
  };
  return { post, server, calls, sessionManager, workspacePath };
}

test('team reply survives reload with labels and both outputs, using the selected workspace', async t => {
  const {post, calls, sessionManager, workspacePath} = await setup(t);
  const {session} = await post('sessions',{title:'Новый диалог', id:'local-1'});
  assert.equal(session.messages.length,0);
  const result = await post('task',{sessionId:session.id,prompt:'Implement something'});
  assert.equal(result.status,200);
  assert.match(result.message.content,/antigravity answer[\s\S]+opencode answer/);
  assert.equal(calls[0].cwd,workspacePath);
  assert.match(calls[1].prompt,/antigravity answer/);
  const saved = sessionManager.getSession(session.id);
  assert.equal(saved.messages.length,2);
  assert.equal(saved.messages[1].id,result.message.id);
  assert.equal(saved.messages[1].agent,'team');
  assert.equal((await post('sessions',{id:'local-1'})).status,409);
});

test('abort cancels only the active job and skips the coder, including late successful replies', async t => {
  const ready = Promise.withResolvers();
  const {post,calls,server} = await setup(t, ({signal}) => new Promise(resolve => {
    ready.resolve();
    signal.addEventListener('abort', () => resolve({output:'late'}), {once:true});
  }));
  const pending = post('task',{sessionId:'one',prompt:'build'});
  await ready.promise;
  assert.equal((await post('task',{sessionId:'two',prompt:'other'})).status,409);
  assert.equal((await post('abort',{sessionId:'two'})).aborted,false);
  assert.equal((await post('abort',{sessionId:'one'})).aborted,true);
  assert.equal((await pending).aborted,true);
  assert.equal(calls.length,1);
  assert.equal(server.activeTask,null);
});

test('adapter error is not a successful message and subsequent tasks can run',async t=>{
  const {post,server} = await setup(t, () => { throw new Error('test failure'); });
  const result = await post('task',{mode:'coder',prompt:'test'});
  assert.equal(result.status,502);
  assert.equal(result.ok,false);
  assert.match(result.error,/test failure/);
  assert.equal(server.activeTask,null);
  assert.equal((await post('task',{mode:'unsupported',prompt:'test'})).status,400);
});

test('ensemble executes the saved pool in parallel instead of falling back to team',async t=>{
  const {post,calls} = await setup(t);
  const result = await post('task',{mode:'ensemble', prompt:'test'});
  assert.equal(result.status,200);
  assert.equal(result.message.agent,'ensemble');
  assert.ok(calls.length>=2);
  assert.ok(!calls[1].prompt.includes('antigravity answer'));
});

test('session locks are exclusive, protect deletion and never rely on activePid in data',async t=>{
  const {sessionManager,post} = await setup(t);
  const session = sessionManager.createSession();
  const args = {session,sessionManager};
  assert.ok(claimSessionLock(args));
  assert.equal(claimSessionLock(args),false);
  assert.throws(()=>sessionManager.deleteSession(session.id),/занят/);
  assert.ok(releaseSessionLock(args));
  assert.equal((await post('sessions',{id:'../file'})).status,400);
  assert.equal((await post('assets/upload',{category:'..',filename:'file.png',content:'x'})).status,400);
});

test('disabled extensions are excluded from CLI context, including plugin startup',async t=>{
  const {workspacePath,server,post} = await setup(t);
  const root = join(workspacePath,'.killermax');
  const skill = join(root,'skills','sample');
  const plugin = join(root,'plugins','sample');
  mkdirSync(skill,{recursive:true}); mkdirSync(plugin,{recursive:true});
  writeFileSync(join(skill,'SKILL.md'),'---\nname: sample\ndescription: test\ntriggers: [task]\n---\nExample.');
  writeFileSync(join(plugin,'plugin.json'), JSON.stringify({name:'sample',version:'1.0.0'}));
  writeFileSync(join(plugin,'index.mjs'),'throw new Error("not disabled")');
  await post('skills/toggle',{type:'skill',id:'sample',enabled:false});
  await post('skills/toggle',{type:'plugin',id:'sample',enabled:false});
  await server.loadExtensions();
  assert.equal(server.skillRegistry.buildContext('task'),'');
  assert.equal(server.pluginManager.errors.length,0);
  await post('skills/toggle',{type:'skill',id:'sample',enabled:true});
  await server.loadExtensions();
  assert.match(server.skillRegistry.buildContext('task'),/Example/);
});

test('final JSON record does not need a trailing line break',async ()=>{
  const adapter = new AntigravityAdapter({command:process.execPath,catalogPreflight:false});
  adapter.getArgs = () => ['-e','process.stdout.write(JSON.stringify({event:"result",result:{response:"ok"}}))'];
  assert.equal((await adapter.run({prompt:'test'})).output,'ok');
});

test('DeepWork expires during an in-flight call even when the CLI is silent',async t=>{
  const {workspacePath,server,calls}=await setup(t, ({signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  }));
  const engine=new DeepWorkEngine({config:server.config, registry:server.registry});
  const result = await engine.run({prompt:'work',durationMs:350,workspacePath});
  assert.equal(result.aborted,true);
  assert.equal(result.success,false);
  assert.equal(calls.length,1);
  assert.equal(engine.isRunning,false);
});

test('missing credentials and unavailable quotas never generate a fake balance', async ()=>{
  assert.equal((await fetchLiveDeepSeekBalance(null)).balance,null);
  assert.equal(parseAntigravityUsage('').gemini.weekly,null);
});

test('invalid role batches leave memory and disk unchanged, including earlier fields', async t => {
  const {post,server} = await setup(t);
  const original = server.config.load();
  const previous = readFileSync(server.config.configPath,'utf8');
  const response = await post('roles', {leadModel:'test-updated', ensemble:{members:[]}});
  assert.equal(response.ok,false);
  assert.deepEqual(server.config.getConfig(),original);
  assert.equal(readFileSync(server.config.configPath,'utf8'),previous);
  assert.equal((await post('roles',{customRoles:{constructor:{tool:'opencode'}}})).ok,false);
  assert.deepEqual(server.config.load(),original);
});

test('budget adjustments preserve role selection, custom titles and remaining limits', async t => {
  const {post,server} = await setup(t);
  assert.ok((await post('roles',{leadCli:'Codex',leadModel:'local-model',customRoles:{helper:{title:'Помощник',tool:'kimi',model:'local-kimi'}}})).ok);
  const before = server.config.getEnsemble();
  assert.ok((await post('roles',{ensemble:{budget:{maxUsd:0.5}}})).ok);
  server.config.load();
  assert.equal(server.config.getRole('lead').model,'local-model');
  assert.equal(server.config.getRole('lead').tool,'codex');
  assert.equal(server.config.getRole('helper').title,'Помощник');
  assert.deepEqual(server.config.getEnsemble(),{...before,budget:{...before.budget,maxUsd:0.5}});
});

test('recent history is bounded, available to both agents and isolated by dialog and workspace', async t => {
  const {post,server,calls,sessionManager} = await setup(t);
  const first = await post('task',{sessionId:'short-history',prompt:'original phrase',mode:'lead'});
  assert.equal(first.status,200);
  assert.equal(first.title,'Original phrase');
  await post('task',{sessionId:'short-history',prompt:'continue',mode:'team'});
  assert.match(calls[1].prompt,/original phrase/);
  assert.match(calls[2].prompt,/original phrase/);
  await post('task',{sessionId:'separate',prompt:'new',mode:'lead'});
  assert.doesNotMatch(calls.at(-1).prompt,/original phrase/);
  const session = sessionManager.getSession('short-history');
  session.workspace = join(server.workspacePath,'other');
  sessionManager.saveSession(session);
  const local = await fetch(server.url + '/api/sessions?workspace=current').then(r=>r.json());
  assert.deepEqual(local.sessions.map(s=>s.id),['separate']);
  const { recentHistory } = await import('../src/session/manager.js');
  assert.equal(recentHistory(session,server.workspacePath),'');
  session.messages[1].content = 'X'.repeat(50000);
  assert.ok(recentHistory(session,session.workspace).length < 2600);
});

test('visual settings preserve separate changes and imported themes exclude executable styles and links', async t => {
  const {server,post} = await setup(t);
  const {themeValues} = await import('../desktop/src/theme.js');
  const patch = themeValues({accentColor:'#013abc',glassOpacity:.35,glowIntensity:1.5,borderWidth:90,
    customCss:'ignored',customBgUrl:'ignored',wallpaperAsset:{dataUrl:'ignored'},textColor:'invalid'});
  assert.deepEqual(patch,{accentColor:'#013abc',glassOpacity:.35,glowIntensity:1.5});
  assert.ok((await post('visual-config', patch)).ok);
  await post('visual-config',{soundEnabled:false});
  const {config} = await fetch(server.url + '/api/visual-config').then(r=>r.json());
  assert.equal(config.soundEnabled,false);
  assert.equal(config.accentColor,'#013abc');
});

test('project skills are immediately usable, cannot silently overwrite a file and honor disabled state', async t => {
  const {post,calls} = await setup(t);
  const skill = {name:'my-helper', triggers:'uniqueaction',instructions:'follow the project convention'};
  assert.equal((await post('skills/create',skill)).status,201);
  assert.equal((await post('skills/create',{...skill,instructions:'replacement'})).ok,false);
  await post('task',{sessionId:'skill-on',mode:'lead',prompt:'uniqueaction'});
  assert.match(calls.at(-1).prompt,/follow the project convention/);
  await post('skills/toggle',{id:skill.name,type:'skill',enabled:false});
  await post('task',{sessionId:'skill-off',mode:'lead',prompt:'uniqueaction'});
  assert.doesNotMatch(calls.at(-1).prompt,/follow the project convention/);
});

test('Desktop does not reuse an occupied port or expose arbitrary project files',async t=>{
  const {server,workspacePath,sessionManager} = await setup(t);
  const {launchDesktop} = await import('../scripts/desktop.js');
  const {existsSync} = await import('node:fs');
  if (!existsSync(new URL('../desktop/dist/index.html',import.meta.url))) return t.skip('Build Desktop first');
  const desktop = await launchDesktop({open:false,workspacePath,sessionManager,port:server.port});
  t.after(()=>desktop.stop());
  assert.notEqual(desktop.port,server.port);
  assert.equal((await fetch(desktop.url)).status,200);
  assert.equal((await fetch(desktop.url+'/.killermax/config.json')).status,404);
  assert.equal((await fetch(desktop.url+'/api/status',{headers:{Origin:server.url}})).status,403);
  const status = await fetch(desktop.url+'/api/status').then(r=>r.json());
  assert.equal(status.workspace,workspacePath);
});


test('foreign workspace sessions cannot receive tasks, reset, or deletion', async t => {
  const {post, server, calls, sessionManager, workspacePath} = await setup(t);
  const first = sessionManager.createSession({id:'foreign-session'});
  first.workspace = join(workspacePath,'different-project');
  sessionManager.saveSession(first);
  const result = await post('task',{sessionId:first.id,prompt:'must not run'});
  assert.equal(result.status,409);
  assert.equal(calls.length,0);
  assert.equal((await post('sessions/'+first.id+'/reset',{})).status,409);
  assert.equal((await fetch(server.url+'/api/sessions/'+first.id,{method:'DELETE'})).status,409);
  assert.deepEqual(sessionManager.getSession(first.id).messages,[]);
});

test('project plugin code is not executed by default or enabled by a project settings file',async t=>{
  const {workspacePath,server,post}=await setup(t);
  server.pluginManager.trustProjectPlugins=false;
  const folder=join(workspacePath,'.killermax','plugins','untrusted');
  mkdirSync(folder,{recursive:true});
  writeFileSync(join(folder,'plugin.json'), JSON.stringify({name:'untrusted',version:'1.0.0'}));
  writeFileSync(join(folder,'index.mjs'),'throw new Error("must not run")');
  writeFileSync(join(workspacePath,'.killermax','skills-config.json'),JSON.stringify({disabledPlugins:[],trustProjectPlugins:true}));
  await server.loadExtensions();
  assert.equal(server.pluginManager.errors.length,0);
  assert.equal(server.pluginManager.get('untrusted').trustRequired,true);
  const {plugins}=await fetch(server.url+'/api/skills').then(r=>r.json());
  assert.equal(plugins.find(p=>p.id==='untrusted').enabled,false);
  assert.equal((await post('skills/toggle',{type:'plugin',id:'untrusted',enabled:true})).status,409);
});


test('reviewed project plugin loads only with explicit trust', async t => {
  const {workspacePath,server}=await setup(t);
  const folder=join(workspacePath,'.killermax','plugins','reviewed');
  mkdirSync(folder,{recursive:true});
  writeFileSync(join(folder,'plugin.json'), JSON.stringify({name:'reviewed',version:'1.0.0'}));
  writeFileSync(join(folder,'index.mjs'),'export default {}');
  server.pluginManager.trustProjectPlugins=false;
  await server.loadExtensions();
  assert.equal(server.pluginManager.get('reviewed').module,null);
  server.pluginManager.trustProjectPlugins=true;
  await server.loadExtensions();
  assert.equal(server.pluginManager.get('reviewed').trustRequired,false);
  assert.ok(server.pluginManager.get('reviewed').module);
});

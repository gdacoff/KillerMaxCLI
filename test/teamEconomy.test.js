import test from 'node:test';
import assert from 'node:assert/strict';
import { compactLogs, compactPair } from '../src/orchestrator/compact.js';
import { checkTeam, comparePrompts } from '../src/orchestrator/teamCheck.js';

const repeated = '  ERROR retry failed with ENOENT on input.json';
const many = Array(16).fill(repeated).join('\n');

test('only consecutive identical lines in a closed explicit log fence are compressed', () => {
  const input = 'Keep zeros; never overwrite existing files.\n~~~js\n'+many+'\n~~~\n' +
    '~~~log\n'+many+'\nUNIQUE WARNING\n'+repeated+'\n~~~\nWrite tests.';
  const actual = compactLogs(input);
  assert.ok(actual.includes('~~~js\n'+many+'\n~~~'));
  assert.ok(actual.includes('[KillerMax: 16 identical lines] '+repeated));
  assert.ok(actual.includes('UNIQUE WARNING\n'+repeated+'\n~~~\nWrite tests.'));
  assert.ok(actual.startsWith('Keep zeros; never overwrite existing files.'));
  assert.ok(actual.length < input.length);
});

test('open or ambiguous fences and indented code remain intact', () => {
  for (const input of [
    '~~~log\n'+many,
    '    ~~~log\n'+many+'\n    ~~~',
    '~~~~js\n~~~log\n'+many+'\n~~~\n~~~~',
    '~~~~log\n'+many+'\n~~~',
  ]) assert.equal(compactLogs(input), input);
});

test('longer closing fence and CRLF preserve unique log lines', () => {
  const input = '~~~logs\r\n'+many.replaceAll('\n','\r\n')+'\r\nUNIQUE\r\n~~~~\r\nAfter';
  const actual = compactLogs(input);
  assert.ok(actual.includes('[KillerMax: 16 identical lines] '+repeated+'\r\n'));
  assert.ok(actual.endsWith('UNIQUE\r\n~~~~\r\nAfter'));
});

test('compact handoff preserves roles, history, skills, constraints and the plan', () => {
  const task = 'Fix the bug while preserving zeros and order; never remove existing tests. The task has a long enough verbatim prefix for echo elimination.';
  const code = '~~~js\nconst task = "'+task+'";\n~~~';
  const pair = compactPair({
    prompt:task,history:'Prior decision: no API calls.\n\n',skills:'SKILL: add tests.',
    leadPrompt:'CUSTOM LEAD',coderPrompt:'CUSTOM CODER',conversational:false,
    leadRole:{tool:'agy'},coderRole:{tool:'opencode'},leadModel:'fixture-lead',coderModel:'fixture-coder',
  });
  const plan = task+'\n\nCheck null handling.\n'+code+'\nPreserve unique output.';
  const result = pair.coder(plan);
  assert.ok(pair.lead.includes('CUSTOM LEAD'));
  assert.ok(pair.lead.includes('agy / fixture-lead'));
  assert.ok(result.includes('CUSTOM CODER'));
  assert.ok(result.includes('opencode / fixture-coder'));
  assert.ok(result.includes('Prior decision: no API calls.'));
  assert.ok(result.includes('SKILL: add tests.'));
  assert.ok(result.includes('Check null handling.'));
  assert.ok(result.includes(code), 'Task text inside source code must not be rewritten');
  assert.ok(result.includes('Preserve unique output.'));
  assert.ok(result.endsWith('Original Task: '+task));
  assert.ok(result.includes('[Original Task repeated; see below.]'));
});

test('offline doctor transfers a plan using two subprocesses in both modes and compares literal prompt sizes', async () => {
  const report = await checkTeam();
  assert.equal(report.encoding,'o200k_base');
  for (const v of [report.verification,report.fullVerification]) {
    assert.equal(v.processes,2);
    assert.equal(v.handedOff,true);
    assert.equal(v.verified,true);
    assert.equal(v.sum,19);
  }
  assert.equal(report.verification.compact,true);
  assert.equal(report.fullVerification.compact,false);
  assert.equal(report.rows.length,3);
  for (const row of report.rows) {
    assert.ok(row.compact < row.full);
    assert.ok(row.independent > row.bare);
    assert.equal(row.totals.compact,row.compact+row.output);
    assert.equal(row.independentToCompact,row.independent/row.compact);
  }
  assert.ok(report.rows[2].bare > 2*report.rows[2].compact);
});

test('prompt benchmark includes the same history and skill context in standalone and team trials', async () => {
  const short = await comparePrompts('Fix a bug.','Add regression tests.','Done.');
  const longer = await comparePrompts('Fix a bug.','Add regression tests.','Done.', {
    history:'Previous dialogue: preserve the API.\n',skills:'Test skill: add coverage.\n'
  });
  assert.equal(longer.bare,short.bare);
  for (const key of ['independent','full','compact']) assert.ok(longer[key] > short[key]);
  assert.equal(longer.output,short.output);
});


test('desktop team endpoint toggles economy and returns the offline doctor report', async () => {
  const { ApiServer } = await import('../src/server/apiServer.js');
  const { SessionManager } = await import('../src/session/manager.js');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const workspacePath = await mkdtemp(join(tmpdir(),'kil-team-api-'));
  const server = new ApiServer({port:0,workspacePath,
    sessionManager:new SessionManager({workspacePath,globalDir:join(workspacePath,'sessions')}),
    adapters:{get:()=>({isAvailable:()=>true,run:()=>{throw Error('real adapter must never run');}})},
  });
  const request = async (endpoint, body) => {
    const response = await fetch(server.url+endpoint,body===undefined?undefined:{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    });
    return {status:response.status,data:await response.json()};
  };
  try {
    await server.start();
    assert.equal((await request('/api/team')).data.compact,true);
    assert.equal((await request('/api/team',{compact:'no'})).status,400);
    assert.equal((await request('/api/team',{compact:false})).data.compact,false);
    assert.equal((await request('/api/team')).data.compact,false);
    const results = await Promise.all([request('/api/team/check',{}),request('/api/team/check',{})]);
    for (const {status,data} of results) {
      assert.equal(status,200);
      assert.equal(data.verification.verified,true);
      assert.equal(data.fullVerification.verified,true);
      assert.ok(data.rows.every(row=>row.independent>0));
    }
  } finally {
    await server.stop();
    await rm(workspacePath,{recursive:true,force:true,maxRetries:4});
  }
});

test('actual doctor and economy CLI entry points work in a disposable workspace', async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const cli = fileURLToPath(new URL('../src/cli/index.js',import.meta.url));
  const workspace = await mkdtemp(join(tmpdir(),'kil-team-cli-'));
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{
    cwd:workspace,encoding:'utf8',timeout:30000,
  });
  try {
    const result = run('doctor');
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/sum\.json/);
    assert.match(result.stdout,/o200k_base/);
    assert.match(result.stdout,/офлайн|Офлайн/);
    assert.match(run('economy','off').stdout,/off/);
    assert.match(run('economy').stdout,/off/);
    assert.match(run('economy','on').stdout,/on/);
  } finally {
    await rm(workspace,{recursive:true,force:true,maxRetries:4});
  }
});


import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ModelPicker } from '../src/cli/modelPicker.js';
import { StepFormatter } from '../src/cli/stepFormatter.js';
import { smoothWrite, ThrottledUpdater } from '../src/cli/smoothStreamer.js';
import { htmlToMarkdown } from '../src/browser/reader.js';
import { EnsembleOrchestrator } from '../src/orchestrator/ensemble.js';
import { BudgetGuard } from '../src/orchestrator/budgetGuard.js';
import { parseAgentMessage } from '../desktop/src/cliMessageParser.js';

test('interactive CLI exits cleanly on piped commands', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'kil-repl-'));
  const r = spawnSync(process.execPath, [resolve('src/cli/index.js')], {
    input: '/help\n/exit\n', encoding: 'utf8', cwd, timeout: 20000,
    env: { ...process.env, HOME: cwd, USERPROFILE: cwd },
  });
  assert.equal(r.status, 0, r.error?.message || r.stderr);
  assert.match(r.stdout, /\/team/);
});

test('ensemble passes each role its own instructions and records spending', async () => {
  const registry = new Map([['local', { run: async ({ prompt }) => ({output: prompt, costUsd: 0.01}) }]]);
  const members = ['a','b'].map(id => ({id, prompt:id, tool:'local'}));
  const engine = new EnsembleOrchestrator({registry});
  const result = await engine.runParallel({prompt:'task', members});
  assert.deepEqual(result.responses.map(r=>r.output), ['a\n\ntask','b\n\ntask']);
  assert.equal(result.spent.usd, 0.02);
  await assert.rejects(engine.runParallel({prompt:'task', members, budgetGuard:new BudgetGuard({maxTokens:1})}), /budget/i);
});

test('picker filters models and applies the selection to the active role', async () => {
  let saved;
  const config = { getRole: () => ({ tool:'local', model:'one' }), setRole: (...args) => { saved=args; } };
  const registry = new Map([['local', { listModels: async () => ['one','two'] }]]);
  const picker = new ModelPicker({config, registry});
  await picker.open();
  picker.toggleRole();
  picker.typeChar('tw');
  await picker.applySelection();
  assert.deepEqual(saved, ['coder','local','two']);
});

test('chunked steps preserve details and the desktop separates command output', () => {
  const f = new StepFormatter();
  f.feed('● Re');
  f.feed('ad file\n  hello');
  f.flush();
  assert.equal(f.hasDetails(),true);
  f.toggleExpand();
  assert.match(f.renderAll(),/hello/);
  const msg = parseAgentMessage({content:'> read file\nResult'});
  assert.equal(msg.steps[0].action,'read');
  assert.equal(msg.cleanText,'Result');
});

test('throttle flushes latest value and streaming respects cancellation', async () => {
  const chunks = [];
  const u = new ThrottledUpdater(c=>chunks.push(c),1000);
  u.call('a'); u.call('b'); u.call('c'); u.flush();
  await smoothWrite('no', {writeFn:c=>chunks.push(c), isAborted:()=>true});
  assert.deepEqual(chunks,['a','c']);
});

test('document reader preserves links and removes scripts', () => {
  const md = htmlToMarkdown('<script>hidden</script><a href="/docs">Docs</a>',{url:'https://example.org/'});
  assert.equal(md,'[Docs](https://example.org/docs)');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { ClaudeAdapter } from '../src/adapters/claude.adapter.js';
import { CursorAdapter } from '../src/adapters/cursor.adapter.js';
import { CodexAdapter } from '../src/adapters/codex.adapter.js';
import { CopilotAdapter } from '../src/adapters/copilot.adapter.js';
import { KimiAdapter } from '../src/adapters/kimi.adapter.js';
import { AntigravityAdapter } from '../src/adapters/antigravity.adapter.js';

test('AntigravityAdapter generates expected CLI args with stream-json and models', async () => {
  const adapter = new AntigravityAdapter({metadataRunner:async()=>({code:0,stdout:'gemini-4-neon-high\tNeon High\n',stderr:''})});
  assert.equal(adapter.name, 'agy');
  assert.equal(adapter.defaultModel, 'gemini-3.8-flash-high');

  const argsDefault = adapter.getArgs({ prompt: 'hello' });
  assert.deepEqual(argsDefault, ['-p', 'hello', '--output-format', 'stream-json']);

  const argsWithModel = adapter.getArgs({ prompt: 'hello', model: 'claude-opus-4-6-thinking' });
  assert.deepEqual(argsWithModel, ['-p', 'hello', '--output-format', 'stream-json', '--model', 'claude-opus-4-6-thinking']);

  const models = await adapter.listModels();
  assert.ok(Array.isArray(models) && models.length > 0);
  assert.deepEqual(models,['gemini-4-neon-high']);
  assert.ok(!models.includes('gemini-3.8-flash-high'));
});

test('ClaudeAdapter generates expected CLI args and models', async () => {
  const adapter = new ClaudeAdapter();
  assert.equal(adapter.name, 'claude');
  assert.equal(adapter.defaultModel, 'claude-3-7-sonnet');

  const argsDefault = adapter.getArgs({ prompt: 'test prompt' });
  assert.deepEqual(argsDefault, ['-p', 'test prompt']);

  const argsWithModel = adapter.getArgs({ prompt: 'test prompt', model: 'claude-3-5-haiku' });
  assert.deepEqual(argsWithModel, ['-p', 'test prompt', '--model', 'claude-3-5-haiku']);

  const models = await adapter.listModels();
  assert.ok(Array.isArray(models) && models.length > 0);
  assert.ok(models.includes('claude-3-7-sonnet'));
});

test('CursorAdapter generates expected CLI args and models', async () => {
  const adapter = new CursorAdapter({metadataRunner:async()=>({code:0,stdout:'auto  Automatic\nclaude-3.7-sonnet  Claude\n'})});
  assert.equal(adapter.name, 'cursor');
  assert.equal(adapter.defaultModel, 'auto');

  const argsAuto = adapter.getArgs({ prompt: 'build ui', model: 'auto' });
  assert.deepEqual(argsAuto, ['-p', 'build ui']);

  const argsSonnet = adapter.getArgs({ prompt: 'build ui', model: 'claude-3.7-sonnet' });
  assert.deepEqual(argsSonnet, ['-p', 'build ui', '--model', 'claude-3.7-sonnet']);

  const models = await adapter.listModels();
  assert.ok(models.includes('auto'));
  assert.ok(models.includes('claude-3.7-sonnet'));
});

test('CodexAdapter generates expected CLI args and models', async () => {
  const adapter = new CodexAdapter({catalogRunner:async()=>({verified:true,models:['gpt-6.3-astra','gpt-6-sol'],issue:null})});
  assert.equal(adapter.name, 'codex');
  assert.equal(adapter.defaultModel, 'default');

  const args = adapter.getArgs({ prompt: 'optimize algorithm', model: 'o1' });
  assert.deepEqual(args, [
    'exec',
    '--skip-git-repo-check',
    '-m',
    'o1',
    '--', 'optimize algorithm',
  ]);

  const models = await adapter.listModels();
  assert.ok(models.includes('gpt-6.3-astra'));
  assert.ok(models.includes('gpt-6-sol'));
});

test('CopilotAdapter generates expected CLI args and models', async () => {
  const adapter = new CopilotAdapter();
  assert.equal(adapter.name, 'copilot');
  assert.equal(adapter.defaultModel, 'gpt-4o');

  const args = adapter.getArgs({ prompt: 'refactor code', model: 'claude-3.5-sonnet' });
  assert.deepEqual(args, ['-p', 'refactor code', '--silent', '--model', 'claude-3.5-sonnet']);

  const models = await adapter.listModels();
  assert.ok(models.includes('gpt-4o'));
});

test('KimiAdapter generates expected CLI args and models', async () => {
  const adapter = new KimiAdapter();
  assert.equal(adapter.name, 'kimi');
  assert.equal(adapter.defaultModel, 'kimi-k3.1-pro');

  const args = adapter.getArgs({ prompt: 'research paper', model: 'kimi-k3-pro' });
  assert.deepEqual(args, ['-p', 'research paper', '-m', 'kimi-k3-pro']);

  const models = await adapter.listModels();
  assert.ok(models.includes('kimi-k3.1-pro'));
});

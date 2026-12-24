import test from 'node:test';
import assert from 'node:assert/strict';
import { BaseAdapter } from '../src/adapters/base.adapter.js';
import { AdapterRegistry } from '../src/adapters/registry.js';
import defaultRegistry from '../src/adapters/registry.js';

class FakeAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({
      name: 'fake',
      tool: 'fake',
      command: 'kil-missing-binary-for-tests',
      ...options,
    });
  }

  getArgs() {
    return ['--version'];
  }
}

test('BaseAdapter is abstract', () => {
  assert.throws(() => new BaseAdapter({ name: 'x' }), /abstract/);
});

test('BaseAdapter.isAvailable resolves absolute and PATH binaries', () => {
  assert.equal(new FakeAdapter({ command: process.execPath }).isAvailable(), true);
  assert.equal(new FakeAdapter({ command: 'kil-missing-binary-for-tests' }).isAvailable(), false);
  assert.equal(new FakeAdapter({ command: '/definitely/missing/kil-binary' }).isAvailable(), false);
});

test('BaseAdapter.run rejects invalid prompts and launch failures', async () => {
  const adapter = new FakeAdapter();
  await assert.rejects(adapter.run({ prompt: '' }), /must be a non-empty string/);
  await assert.rejects(
    adapter.run({ prompt: 'hello' }),
    /failed to launch "kil-missing-binary-for-tests"/,
  );
});

test('AdapterRegistry registers names, tools and aliases', () => {
  const adapter = new FakeAdapter({ name: 'agy', tool: 'antigravity' });
  const registry = new AdapterRegistry([adapter]);

  assert.equal(registry.get('agy'), adapter);
  assert.equal(registry.get('ANTIGRAVITY'), adapter);
  assert.equal(registry.get('missing'), null);
  assert.equal(registry.has('agy'), true);
  assert.equal(registry.list().length, 1);

  registry.register(adapter, 'legacy');
  assert.equal(registry.get('legacy'), adapter);
  assert.equal(registry.list().length, 1);
});

test('AdapterRegistry rejects invalid adapters', () => {
  const registry = new AdapterRegistry();
  assert.throws(() => registry.register(null), /must expose a run/);
  assert.throws(() => registry.register({ run() {} }), /string "name"/);
});

test('checkAll() reports availability once per tool and isolates failures', async () => {
  const healthy = new FakeAdapter({ name: 'healthy', tool: 'healthy', command: process.execPath });
  const missing = new FakeAdapter({ name: 'missing', tool: 'missing' });
  const broken = {
    name: 'broken',
    tool: 'broken',
    command: 'broken',
    run() {},
    isAvailable() {
      throw new Error('probe failed');
    },
  };

  const registry = new AdapterRegistry([healthy, missing]);
  registry.register(healthy, 'healthy-alias');
  registry.register(broken);

  const entries = await registry.checkAll();
  assert.deepEqual(entries.map((entry) => entry.tool), ['healthy', 'missing', 'broken']);

  const byTool = Object.fromEntries(entries.map((entry) => [entry.tool, entry]));
  assert.equal(byTool.healthy.installed, true);
  assert.equal(byTool.healthy.binary, process.execPath);
  assert.equal(byTool.missing.installed, false);
  assert.equal(byTool.broken.installed, false);
  assert.match(byTool.broken.error, /probe failed/);
});

test('default registry exposes all 7 tools and aliases without duplicates', async () => {
  assert.ok(defaultRegistry.get('agy'));
  assert.ok(defaultRegistry.get('antigravity'));
  assert.ok(defaultRegistry.get('opencode'));
  assert.ok(defaultRegistry.get('oc'));
  assert.ok(defaultRegistry.get('claude'));
  assert.ok(defaultRegistry.get('claude-code'));
  assert.ok(defaultRegistry.get('cursor'));
  assert.ok(defaultRegistry.get('agent'));
  assert.ok(defaultRegistry.get('cursor-agent'));
  assert.ok(defaultRegistry.get('codex'));
  assert.ok(defaultRegistry.get('copilot'));
  assert.ok(defaultRegistry.get('github-copilot'));
  assert.ok(defaultRegistry.get('kimi'));
  assert.ok(defaultRegistry.get('kimi-code'));

  const entries = await defaultRegistry.checkAll();
  assert.deepEqual(
    entries.map((entry) => entry.tool).sort(),
    ['agy', 'claude', 'codex', 'copilot', 'cursor', 'kimi', 'opencode']
  );
});

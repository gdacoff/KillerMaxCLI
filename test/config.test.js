import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConfigManager, DEFAULT_CONFIG } from '../src/config.js';

function makeManager() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-config-'));
  const manager = new ConfigManager(dir);
  return {
    manager,
    dir,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('load() creates defaults and persists them', () => {
  const { manager, dir, cleanup } = makeManager();
  try {
    const loaded = manager.load();
    assert.deepEqual(loaded.roles, DEFAULT_CONFIG.roles);
    assert.ok(fs.existsSync(path.join(dir, '.killermax', 'config.json')));
  } finally {
    cleanup();
  }
});

test('setRole and setPrompt persist across instances', () => {
  const { manager, dir, cleanup } = makeManager();
  try {
    manager.setRole('coder', 'opencode', 'deepseek/deepseek-chat');
    manager.setPrompt('coder', 'Write tests first.');

    const reloaded = new ConfigManager(dir).load();
    assert.equal(reloaded.roles.coder.tool, 'opencode');
    assert.equal(reloaded.roles.coder.model, 'deepseek/deepseek-chat');
    assert.equal(reloaded.roles.coder.prompt, 'Write tests first.');
  } finally {
    cleanup();
  }
});

test('addCustomRole validates names and rejects duplicates', () => {
  const { manager, cleanup } = makeManager();
  try {
    const role = manager.addCustomRole('reviewer', 'agy', 'gemini', 'Review the diff.');
    assert.deepEqual(role, { tool: 'agy', model: 'gemini', prompt: 'Review the diff.' });
    assert.throws(() => manager.addCustomRole('reviewer', 'agy', 'gemini'), /already exists/);
    assert.throws(() => manager.addCustomRole('bad name', 'agy', 'gemini'), /Invalid role name/);
    assert.throws(() => manager.setRole('missing', 'agy', 'gemini'), /Unknown role/);
    assert.throws(() => manager.setRole('lead', '', 'gemini'), /tool must be a non-empty string/);
  } finally {
    cleanup();
  }
});

test('listRoles includes built-in and custom roles', () => {
  const { manager, cleanup } = makeManager();
  try {
    manager.addCustomRole('reviewer', 'agy', 'gemini');
    const roles = manager.listRoles();
    assert.deepEqual(roles.map((role) => role.name), ['lead', 'coder', 'reviewer']);
    assert.equal(roles.at(-1).custom, true);
  } finally {
    cleanup();
  }
});

test('normalization drops reserved keys and invalid entries', () => {
  const { manager, cleanup } = makeManager();
  try {
    fs.mkdirSync(path.join(manager.rootDir, '.killermax'), { recursive: true });
    const raw = `{
      "roles": {
        "lead": { "tool": "agy", "model": "gemini", "prompt": 42 },
        "__proto__": { "tool": "evil", "model": "evil" },
        "constructor": { "tool": "evil", "model": "evil" },
        "bad name": { "tool": "evil", "model": "evil" }
      },
      "customRoles": { "helper": { "tool": "opencode", "model": "m", "prompt": "help" } },
      "settings": { "memorySaver": false, "worktree": "yes", "injected": true }
    }`;
    fs.writeFileSync(manager.configPath, raw, 'utf8');

    const loaded = manager.load();
    assert.equal(loaded.roles.lead.prompt, DEFAULT_CONFIG.roles.lead.prompt);
    assert.ok(!Object.hasOwn(loaded.roles, '__proto__'));
    assert.ok(!Object.hasOwn(loaded.roles, 'constructor'));
    assert.ok(!Object.hasOwn(loaded.roles, 'bad name'));
    assert.deepEqual(Object.keys(loaded.customRoles), ['helper']);
    assert.deepEqual(loaded.settings, { memorySaver: false, worktree: true });
  } finally {
    cleanup();
  }
});

test('corrupt config is backed up and replaced with defaults', () => {
  const { manager, cleanup } = makeManager();
  try {
    fs.mkdirSync(path.join(manager.rootDir, '.killermax'), { recursive: true });
    fs.writeFileSync(manager.configPath, '{not json', 'utf8');

    const loaded = manager.load();
    assert.deepEqual(loaded.roles, DEFAULT_CONFIG.roles);
    assert.ok(fs.existsSync(`${manager.configPath}.bak`));
  } finally {
    cleanup();
  }
});

test('getConfig returns a defensive copy', () => {
  const { manager, cleanup } = makeManager();
  try {
    const snapshot = manager.getConfig();
    snapshot.roles.lead.prompt = 'tampered';
    assert.notEqual(manager.getRole('lead').prompt, 'tampered');
  } finally {
    cleanup();
  }
});

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = path.join(ROOT, 'src', 'cli', 'index.js');
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-cli-'));

after(() => fs.rmSync(workspace, { recursive: true, force: true, maxRetries:5, retryDelay:150 }));

function run(args, options = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: options.cwd ?? workspace,
    encoding: 'utf8',
    timeout: 30_000,
    // Exercise model discovery without starting an installed account's CLI.
    env: { ...process.env, NO_COLOR:'1', ...(args.includes('--models') ? {PATH:workspace} : {}) },
  });
}

test('--version prints the package version', () => {
  const result = run(['--version']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), '0.1.0');
});

test('--help documents commands and options', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /--status/);
  assert.match(result.stdout, /--models/);
});

test('unknown options fail with a helpful message', () => {
  const result = run(['--nope']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown option: --nope/);
});

test('--status prints binaries and configuration', () => {
  const result = run(['--status']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Binaries/);
  assert.match(result.stdout, /agy:/);
  assert.match(result.stdout, /opencode:/);
  assert.match(result.stdout, /Configuration/);
  assert.match(result.stdout, /lead/);
  assert.match(result.stdout, /workspace:/);
  assert.doesNotMatch(result.stdout, /opencode\/opencode\//);
});

test('--models reports adapter support without crashing', () => {
  const result = run(['--models']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /agy/);
  assert.match(result.stdout, /opencode/);
  assert.match(result.stdout, /listModels\(\)|•/);
});

test('status script is wired through npm', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.status, 'node src/cli/index.js --status');
  assert.equal(pkg.scripts.models, 'node src/cli/index.js --models');
  assert.equal(pkg.scripts.test, 'node --test');
  assert.equal(pkg.exports['.'], './src/index.js');
  assert.ok(fs.existsSync(path.join(ROOT, pkg.exports['.'])));
});

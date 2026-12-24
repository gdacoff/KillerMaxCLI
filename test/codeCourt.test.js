import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { CodeCourt } from '../src/court/codeCourt.js';

function git(cwd, args) {
  return execSync(`git ${args}`, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
}

function createTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-court-test-'));
  git(dir, 'init -b main');
  git(dir, 'config user.email "coder@killermax.test"');
  git(dir, 'config user.name "KillerMax Coder"');
  git(dir, 'config commit.gpgsign false');
  fs.writeFileSync(path.join(dir, 'app.js'), 'export const value = 1;\n');
  git(dir, 'add app.js');
  git(dir, 'commit -m "baseline"');
  return dir;
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {}
}

test('judge reports actual added lines, without including deleted text', async () => {
  const result = await new CodeCourt().judge({
    diff: 'diff --git a/app.js b/app.js\n--- a/app.js\n+++ b/app.js\n@@ -5,1 +5,2 @@\n-deleted   \n+debugger;\n+<<<<<<< mine\n',
  });
  assert.equal(result.verdict, 'REVIEW');
  assert.equal(result.score, 33);
  assert.match(result.issues.join('\n'), /app\.js:5/);
  assert.equal(result.checks.find(c=>c.id === 'whitespace').passed, true);
});

test('judge never scores a diff with no text hunks', async () => {
  assert.equal((await new CodeCourt().judge({diff:'binary'})).score, null);
});

test('judge falls back to git diff in a dirty workspace', async () => {
  const repo = createTempRepo();
  try {
    fs.writeFileSync(path.join(repo, 'app.js'), 'export const value = 2;\n');
    const court = new CodeCourt();
    const result = await court.judge({ prompt: 'bump value', workspacePath: repo });
    assert.equal(result.verdict, 'PASS');
    assert.equal(result.score, 100);
    assert.ok(result.checks.every((check) => check.status === 'PASS'));
  } finally {
    cleanup(repo);
  }
});

test('judge does not report an earlier commit as a pending change', async () => {
  const repo = createTempRepo();
  try {
    fs.writeFileSync(path.join(repo, 'app.js'), 'export const value = 3;\n');
    git(repo, 'commit -am "second"');
    const court = new CodeCourt();
    const result = await court.judge({ workspacePath: repo });
    assert.equal(result.verdict, 'NO_CHANGES');
  } finally {
    cleanup(repo);
  }
});

test('judge degrades gracefully outside a git repository', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-court-nogit-'));
  try {
    const court = new CodeCourt();
    const result = await court.judge({ prompt: 'no repo here', workspacePath: dir });
    assert.equal(result.verdict, 'NO_CHANGES');
    assert.equal(result.checks.length, 0);
  } finally {
    cleanup(dir);
  }
});

test('judge is stateless across successive verdicts', async () => {
  const court = new CodeCourt();
  const first = await court.judge({ diff: 'a' });
  const second = await court.judge({ diff: 'b' });
  assert.notEqual(first, second, 'each call must return a fresh report object');
  assert.notEqual(first.checks, second.checks, 'checks arrays must not be shared');
  assert.equal(first.score, second.score);
});

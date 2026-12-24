import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { GitSandbox, getGitSandbox } from '../src/git/sandbox.js';

function git(cwd, args) {
  return execSync(`git ${args}`, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
}

function createTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-gitsandbox-test-'));
  git(dir, 'init -b main');
  git(dir, 'config user.email "coder@killermax.test"');
  git(dir, 'config user.name "KillerMax Coder"');
  git(dir, 'config commit.gpgsign false');
  fs.writeFileSync(path.join(dir, 'README.md'), '# baseline\n');
  git(dir, 'add README.md');
  git(dir, 'commit -m "baseline"');
  return dir;
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {}
}

test('GitSandbox accessor caches one instance per resolved repository path', () => {
  const repo = createTempRepo();
  try {
    const a = getGitSandbox(repo);
    const b = getGitSandbox(`${repo}${path.sep}.`);
    assert.equal(a, b, 'same repo path must reuse the same sandbox instance');
    assert.equal(a.repoPath, path.resolve(repo));
  } finally {
    cleanup(repo);
  }
});

test('getBranchInfo reports branch and cleanliness in a fresh repo', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });
    const info = sandbox.getBranchInfo();
    assert.equal(info.currentBranch, 'main');
    assert.equal(info.isClean, true);

    fs.writeFileSync(path.join(repo, 'dirty.txt'), 'pending change\n');
    const dirty = sandbox.getBranchInfo();
    assert.equal(dirty.currentBranch, 'main');
    assert.equal(dirty.isClean, false);
  } finally {
    cleanup(repo);
  }
});

test('getBranchInfo reports unknown status outside a git repo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-gitsandbox-nogit-'));
  try {
    const sandbox = new GitSandbox({ repoPath: dir });
    assert.deepEqual(sandbox.getBranchInfo(), { currentBranch: null, isClean: null });
  } finally {
    cleanup(dir);
  }
});

test('createCheckpoint records changed files and lists newest first', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });

    fs.writeFileSync(path.join(repo, 'one.txt'), 'one\n');
    fs.writeFileSync(path.join(repo, 'two.txt'), 'two\n');

    const first = sandbox.createCheckpoint('baseline-check');
    assert.equal(first.id, '1');
    assert.equal(first.label, 'baseline-check');
    assert.equal(first.filesChanged, 2);
    assert.ok(first.timestamp);

    const second = sandbox.createCheckpoint('second');
    assert.equal(second.id, '2');

    assert.deepEqual(sandbox.listCheckpoints().map((cp) => cp.id), ['2', '1']);
    assert.deepEqual(sandbox.listSnapshots().map((cp) => cp.id), ['2', '1']);

    const alias = sandbox.createSnapshot('aliased');
    assert.equal(alias.id, '3');
    assert.equal(alias.label, 'aliased');

    const listed = sandbox.listCheckpoints();
    assert.notEqual(listed, sandbox.snapshots, 'listing must be a defensive copy');
    listed.push({ id: 'shadow' });
    assert.equal(sandbox.listCheckpoints().length, 3);
  } finally {
    cleanup(repo);
  }
});

test('createCheckpoint reports zero changes on a clean tree and preserves work', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });
    const cp = sandbox.createCheckpoint();
    assert.equal(cp.label, 'manual');
    assert.equal(cp.filesChanged, 0);

    // The stash/apply round-trip must not lose tracked content.
    assert.equal(fs.readFileSync(path.join(repo, 'README.md'), 'utf8'), '# baseline\n');
    assert.equal(git(repo, 'status --porcelain'), '');
  } finally {
    cleanup(repo);
  }
});

test('undo restores the selected dirty worktree and saves newer files', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });

    // Simulate the coder injecting changes after a checkpoint.
    fs.writeFileSync(path.join(repo, 'injected.txt'), 'rogue\n');
    fs.writeFileSync(path.join(repo, 'README.md'), '# broken\n');
    const cp = sandbox.createCheckpoint('before-undo');

    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n');
    fs.writeFileSync(path.join(repo, 'README.md'), '# even more broken\n');

    const result = sandbox.undo();
    assert.equal(result.checkpointId, cp.id);
    assert.equal(result.label, 'before-undo');
    assert.equal(fs.readFileSync(path.join(repo, "injected.txt"), "utf8").trim(), "rogue");
    const restored = fs.readFileSync(path.join(repo, 'README.md'), 'utf8');
    assert.equal(restored, '# broken\n');
    assert.equal(fs.existsSync(path.join(repo, 'later.txt')), false);
  } finally {
    cleanup(repo);
  }
});

test('undo accepts an explicit checkpoint id and rejects unknown IDs', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });
    sandbox.createCheckpoint('first');

    const known = sandbox.undo('1');
    assert.equal(known.checkpointId, '1');
    assert.equal(known.label, 'first');

    fs.writeFileSync(path.join(repo, 'untouched'), 'pending');
    assert.throws(() => sandbox.undo('does-not-exist'), /Unknown checkpoint/);
    assert.equal(fs.readFileSync(path.join(repo, 'untouched'), 'utf8'), 'pending');
  } finally {
    cleanup(repo);
  }
});

test('undo throws when no checkpoint exists', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });
    assert.throws(() => sandbox.undo(), /No checkpoints found to undo/);
  } finally {
    cleanup(repo);
  }
});

test('rollback reports success only when a checkpoint is available', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });
    assert.equal(sandbox.rollback(), false, 'rollback without checkpoints must fail softly');

    sandbox.createCheckpoint('rollback-point');
    fs.writeFileSync(path.join(repo, 'scratch.txt'), 'scratch\n');
    assert.equal(sandbox.rollback(), true);
    assert.equal(git(repo, 'status --porcelain'), '');
  } finally {
    cleanup(repo);
  }
});

test('diff is empty on a clean tree and exposes modifications afterwards', () => {
  const repo = createTempRepo();
  try {
    const sandbox = new GitSandbox({ repoPath: repo });
    assert.equal(sandbox.diff(), '');

    fs.writeFileSync(path.join(repo, 'README.md'), '# baseline\n\nnew line\n');
    const diff = sandbox.diff();
    assert.ok(diff.includes('diff --git'), 'expected a unified diff header');
    assert.ok(diff.includes('+new line'));
  } finally {
    cleanup(repo);
  }
});

test('diff returns an empty string outside a git repository', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-gitsandbox-diff-'));
  try {
    const sandbox = new GitSandbox({ repoPath: dir });
    assert.equal(sandbox.diff(), '');
  } finally {
    cleanup(dir);
  }
});
test('private checkpoints work across restarts without a repository', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-private-'));
  t.after(() => cleanup(dir));
  const repoPath = path.join(dir,'project');
  fs.mkdirSync(repoPath);
  const storage = path.join(dir,'storage');
  const file = path.join(repoPath, 'Пример [1].txt');
  fs.writeFileSync(file, 'original');
  const cp = new GitSandbox({repoPath, storage}).createCheckpoint('версия "1"');
  fs.writeFileSync(file,'edited');
  const another = new GitSandbox({repoPath, storage});
  assert.match(another.getDiff(cp.id), /edited/);
  const {backupId} = another.undo(cp.id);
  assert.equal(fs.readFileSync(file, 'utf8'), 'original');
  another.undo(backupId);
  assert.equal(fs.readFileSync(file, 'utf8'), 'edited');
  assert.equal(fs.existsSync(path.join(repoPath,'.git')),false);
});

test('restore preserves the index, stash, ignored files and unstaged edits', t => {
  const repo = createTempRepo();
  t.after(() => cleanup(repo));
  const file = path.join(repo, 'README.md');
  fs.writeFileSync(file,'staged');
  git(repo,'add README.md');
  fs.writeFileSync(file,'unstaged');
  fs.writeFileSync(path.join(repo,'.gitignore'),'ignored.txt');
  const cp = new GitSandbox({repoPath: repo}).createCheckpoint('one & two');
  fs.writeFileSync(file,'later');
  git(repo,'add README.md');
  fs.writeFileSync(path.join(repo,'ignored.txt'),'private');
  new GitSandbox({repoPath:repo}).undo(cp.id);
  assert.equal(git(repo,'show :README.md'),'staged');
  assert.equal(fs.readFileSync(file,'utf8'),'unstaged');
  assert.equal(git(repo,'stash list'),'');
  assert.equal(fs.readFileSync(path.join(repo,'ignored.txt'),'utf8'),'private');
});

test('raw checkpoints preserve LF, CRLF, mixed endings, binary and .gitattributes filters byte-for-byte',t=>{
 const repo=createTempRepo();t.after(()=>cleanup(repo));
 git(repo,'config core.autocrlf true');
 // A required filter with no command must not be invoked during checkpoint
 // capture or restore. Attributes explicitly force CRLF on ordinary checkout.
 git(repo,'config filter.qa.required true');
 fs.writeFileSync(path.join(repo,'.gitattributes'),'*.txt text eol=crlf filter=qa\n*.bin -text\n');
 const originals=new Map([
   ['lf.txt',Buffer.from('first\nsecond\n')],
   ['crlf.txt',Buffer.from('first\r\nsecond\r\n')],
   ['mixed.txt',Buffer.from('first\r\nsecond\nthird\r')],
   ['data.bin',Buffer.from([0,255,1,13,10,10,254,0])],
 ]);
 for(const [name,bytes] of originals)fs.writeFileSync(path.join(repo,name),bytes);
 const sandbox=new GitSandbox({repoPath:repo}),cp=sandbox.createCheckpoint('exact bytes');
 for(const name of originals.keys())fs.writeFileSync(path.join(repo,name),Buffer.from('changed'));
 const result=sandbox.undo(cp.id);
 assert.equal(result.exactBytes,true);
 for(const [name,bytes] of originals)assert.deepEqual(fs.readFileSync(path.join(repo,name)),bytes,name);
 sandbox.undo(result.backupId);
 for(const name of originals.keys())assert.deepEqual(fs.readFileSync(path.join(repo,name)),Buffer.from('changed'),name);
});
test('raw checkpoint detects a change consisting only of line endings',t=>{
 const repo=createTempRepo();t.after(()=>cleanup(repo));git(repo,'config core.autocrlf true');
 const file=path.join(repo,'README.md');
 fs.writeFileSync(file,'# baseline\r\n');
 const s=new GitSandbox({repoPath:repo}),cp=s.createCheckpoint('crlf');
 fs.writeFileSync(file,'# baseline\n');
 s.undo(cp.id);
 assert.deepEqual(fs.readFileSync(file),Buffer.from('# baseline\r\n'));
});
test('raw restore supports file-directory transitions and refuses to overwrite ignored descendants',t=>{
 const repo=createTempRepo();t.after(()=>cleanup(repo));
 const file=path.join(repo,'switch');
 fs.writeFileSync(file,'file\n');
 const s=new GitSandbox({repoPath:repo}),before=s.createCheckpoint('file');
 fs.unlinkSync(file);fs.mkdirSync(file);fs.writeFileSync(path.join(file,'child.txt'),'child\r\n');
 const directory=s.createCheckpoint('directory');
 fs.writeFileSync(path.join(repo,'.gitignore'),'switch/private.txt\n');
 fs.writeFileSync(path.join(file,'private.txt'),'ignore me');
 assert.throws(()=>s.undo(before.id),/ignored file/);
 assert.equal(fs.readFileSync(path.join(file,'private.txt'),'utf8'),'ignore me');
 fs.unlinkSync(path.join(file,'private.txt'));
 s.undo(before.id);assert.equal(fs.readFileSync(file,'utf8'),'file\n');
 s.undo(directory.id);assert.equal(fs.readFileSync(path.join(file,'child.txt'),'utf8'),'child\r\n');
});

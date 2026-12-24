import fs from 'node:fs';
import path from 'node:path';
import { startChild } from '../process.js';

export function detectProjectTestCommand(cwd = process.cwd()) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
    if (pkg.scripts?.test && !pkg.scripts.test.includes('no test specified')) return 'npm test';
  } catch {}
  return null;
}

export function runTests(cwd, signal, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const child = startChild('npm', ['test'], {
      cwd, signal: stop, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, KILLERMAX_TEST_RUN: '1' },
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', chunk => { output = (output + chunk).slice(-6000); });
    }
    child.once('error', reject);
    child.once('close', code => resolve({
      passed: code === 0 && !stop.aborted, code,
      output: timeout.aborted ? 'Test timeout\n' + output : output,
    }));
  });
}

export class TestWatchdog {
  constructor({ repoPath = process.cwd(), runner = runTests } = {}) {
    this.repoPath = repoPath;
    this.runner = runner;
    this.result = null;
  }

  start() {
    if (this.watcher) return true;
    if (!detectProjectTestCommand(this.repoPath)) throw new Error('В package.json нет команды test.');
    this.result = null;
    this.watcher = fs.watch(this.repoPath, { recursive: true }, (_, filename) => {
      if (!filename || /(^|[\\/])(\.git|\.killermax|node_modules|dist|coverage|build)([\\/]|$)/.test(filename)) return;
      if (!/\.(?:[cm]?[jt]sx?|css|html)$|(^|[\\/])package\.json$/.test(filename)) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.run(), 600);
    });
    this.watcher.on('error', err => {
      this.result = { passed: false, output: err.message, finishedAt: Date.now() };
      this.stop();
    });
    return true;
  }

  async run() {
    if (!this.watcher) return;
    if (this.controller) { this.pending = true; return; }
    this.controller = new AbortController();
    try {
      const result = await this.runner(this.repoPath, this.controller.signal);
      if (!this.controller.signal.aborted) this.result = {...result, finishedAt: Date.now()};
    } catch (err) {
      this.result = { passed: false, output: err.message, finishedAt: Date.now() };
    } finally {
      this.controller = null;
      if (this.pending) {
        this.pending = false;
        this.run();
      }
    }
  }

  stop() {
    clearTimeout(this.timer);
    this.watcher?.close();
    this.watcher = null;
    this.pending = false;
    this.controller?.abort();
    return false;
  }

  isActive() { return Boolean(this.watcher); }
  status() { return { active: this.isActive(), running: Boolean(this.controller), result: this.result }; }
}

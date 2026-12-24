import { stripVTControlCharacters } from 'node:util';
import { spawn } from 'cross-spawn';
import { spawnSync } from 'node:child_process';

// Only terminate a live child we created, never a PID read from session data.
export function stopChild(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null || child.killed) return;
  if (process.platform === 'win32') {
    const result = spawnSync('taskkill.exe', ['/T', '/F', '/PID', String(child.pid)],
      { windowsHide: true, stdio: 'ignore', timeout: 3000 });
    if (result.status === 0) return;
  }
  child.kill();
}

export function startChild(command, args, { signal, ...options }) {
  signal?.throwIfAborted();
  const child = spawn(command, args, options);
  const cancel = () => stopChild(child);
  signal?.addEventListener('abort', cancel, { once: true });
  child.once('close', () => signal?.removeEventListener('abort', cancel));
  return child;
}

export async function query(command, args) {
  return new Promise(resolve => {
    const child = startChild(command, args, { windowsHide: true, signal: AbortSignal.timeout(5000), stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { if (text.length < 500000) text += chunk.slice(0, 500000 - text.length); });
    child.once('error', () => resolve(''));
    child.once('close', code => resolve(code === 0 ? stripVTControlCharacters(text) : ''));
  });
}


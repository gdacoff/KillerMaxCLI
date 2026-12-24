import { startChild, stopChild } from '../process.js';
import fs from 'node:fs';
import path from 'node:path';


function isExecutableFile(candidate) {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function findOnPath(command) {
  if (!command || typeof command !== 'string') return false;
  const hasSeparator = command.includes('/') || command.includes('\\');

  if (hasSeparator) {
    return isExecutableFile(path.resolve(command));
  }

  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const extensions = process.platform === 'win32'
    ? ['', ...(process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)]
    : [''];

  for (const dir of dirs) {
    for (const ext of extensions) {
      if (isExecutableFile(path.join(dir, command + ext))) return true;
    }
  }
  return false;
}

export class BaseAdapter {
  constructor({ name, tool = null, defaultModel = null, command = null } = {}) {
    if (new.target === BaseAdapter) {
      throw new TypeError('BaseAdapter is abstract and cannot be instantiated directly');
    }
    if (!name || typeof name !== 'string') {
      throw new TypeError('Adapter requires a non-empty string "name"');
    }
    this.name = name;
    this.tool = tool || name;
    this.defaultModel = defaultModel;
    this.command = command || name;
  }

  kill() { stopChild(this.child); }

  getCommand() {
    if (!this.command || typeof this.command !== 'string') {
      throw new Error(`${this.tool}: no executable command configured`);
    }
    return this.command;
  }

  getArgs() {
    throw new Error(`${this.tool}: getArgs() must be implemented by a subclass`);
  }

  /**
   * Returns true when the configured binary can be resolved on disk or on PATH.
   * Never throws: a malformed command is reported as unavailable.
   */
  isAvailable() {
    try {
      return findOnPath(this.getCommand());
    } catch {
      return false;
    }
  }

  run({ prompt, model = null, reasoningEffort = null, cwd = process.cwd(), env = {}, onData, onError, signal } = {}) {
    if (typeof prompt !== 'string' || prompt.length === 0) {
      return Promise.reject(new TypeError(`${this.tool}: "prompt" must be a non-empty string`));
    }

    const resolvedModel = model || this.defaultModel;
    let command;
    let args;
    try {
      command = this.getCommand();
      args = this.getArgs({ prompt, model: resolvedModel, reasoningEffort });
    } catch (err) {
      return Promise.reject(err);
    }
    if (!Array.isArray(args)) {
      return Promise.reject(new TypeError(`${this.tool}: getArgs() must return an array`));
    }

    return new Promise((resolve, reject) => {
      const child = startChild(command, args, {
        signal, windowsHide: true,
        cwd,
        env: { ...process.env, ...env },
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      this.child = child;
      child.once('close', () => { if (this.child === child) this.child = null; });
      let stdout = '';
      let stderr = '';

      if (child.stdout) {
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
          stdout += chunk;
          if (typeof onData === 'function') onData(chunk, 'stdout');
        });
      }
      if (child.stderr) {
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => {
          stderr += chunk;
          if (typeof onData === 'function') onData(chunk, 'stderr');
        });
      }

      let settled = false;

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        if (typeof onError === 'function') onError(err);
        reject(new Error(`${this.tool}: failed to launch "${command}": ${err.message}`));
      });

      child.on('close', (code, exitSignal) => {
        if (signal?.aborted) return reject(signal.reason);
        if (settled) return;
        settled = true;
        if (code !== 0) {
          const detail = stderr.trim() || stdout.trim() || 'no output';
          reject(new Error(
            `${this.tool}: process "${command}" exited with code ${code}` +
            `${exitSignal ? ` (signal ${exitSignal})` : ''}: ${detail}`,
          ));
          return;
        }
        resolve({
          output: stdout.trim(),
          stderr: stderr.trim(),
          exitCode: code,
          adapter: this.tool,
          model: resolvedModel,
        });
      });
    });
  }
}

export default BaseAdapter;


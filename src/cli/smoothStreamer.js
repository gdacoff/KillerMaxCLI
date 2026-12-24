import { cleanText, graphemes } from './terminalLayout.js';
import { setTimeout as delay } from 'node:timers/promises';

export async function smoothWrite(text, { writeFn = s => process.stdout.write(s), isTTY = process.stdout.isTTY, isAborted = () => false, delayMs = 12 } = {}) {
  if (isAborted()) return;
  const safe = cleanText(text);
  if (!isTTY) return writeFn(safe);
  const chars = graphemes(safe);
  const size = Math.max(4, Math.ceil(chars.length / 120));
  for (let i = 0; i < chars.length && !isAborted(); i += size) {
    writeFn(chars.slice(i, i + size).join(''));
    if (i + size < chars.length) await delay(delayMs);
  }
}

export class ThrottledUpdater {
  constructor(fn, interval = 100) {
    this.fn = fn;
    this.interval = interval;
    this.last = 0;
  }
  call(...args) {
    this.pending = args;
    const wait = this.last + this.interval - Date.now();
    if (wait <= 0) this.flush();
    else this.timer ??= setTimeout(() => this.flush(), wait);
  }
  flush() {
    const args = this.pending;
    this.cancel();
    if (args) {
      this.last = Date.now();
      this.fn(...args);
    }
  }
  cancel() {
    clearTimeout(this.timer);
    this.timer = this.pending = null;
  }
}

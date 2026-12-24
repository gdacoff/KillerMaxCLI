import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseDuration,
  formatTimeRemaining,
  detectProjectTestCommand,
  DeepWorkEngine,
} from '../src/orchestrator/deepWork.js';

test('parseDuration correctly parses time units', () => {
  assert.equal(parseDuration('15m'), 15 * 60 * 1000);
  assert.equal(parseDuration('30min'), 30 * 60 * 1000);
  assert.equal(parseDuration('2h'), 2 * 3600 * 1000);
  assert.equal(parseDuration('1hour'), 3600 * 1000);
  assert.equal(parseDuration('45s'), 45 * 1000);
  assert.equal(parseDuration('0.5h'), 1800 * 1000);
  assert.equal(parseDuration(''), null);
  assert.equal(parseDuration('abc'), null);
  assert.equal(parseDuration(123), null);
});

test('formatTimeRemaining formats milliseconds to human-readable strings', () => {
  assert.equal(formatTimeRemaining(0), '00:00');
  assert.equal(formatTimeRemaining(-100), '00:00');
  assert.equal(formatTimeRemaining(45 * 1000), '00m 45s');
  assert.equal(formatTimeRemaining(15 * 60 * 1000 + 20 * 1000), '15m 20s');
  assert.equal(formatTimeRemaining(3600 * 1000 + 120 * 1000 + 5 * 1000), '1h 02m 05s');
});

test('detectProjectTestCommand detects test command from package.json', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-testcmd-test-'));

  try {
    assert.equal(detectProjectTestCommand(tmpDir), null);

    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ scripts: { test: 'node --test' } })
    );
    assert.equal(detectProjectTestCommand(tmpDir), 'npm test');

    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } })
    );
    assert.equal(detectProjectTestCommand(tmpDir), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('DeepWorkEngine abort sets flags properly', () => {
  const engine = new DeepWorkEngine();
  assert.equal(engine.isRunning, false);
  assert.equal(engine.isAborted, false);

  engine.abort();
  assert.equal(engine.isAborted, true);
  assert.equal(engine.isRunning, false);
});

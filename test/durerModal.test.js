import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SessionManager } from '../src/session/manager.js';
import { DurerModal } from '../src/cli/durerModal.js';

test('DurerModal navigation, selection, and deletion', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-durer-test-'));

  try {
    const sessionManager = new SessionManager({ workspacePath: tmpDir, globalDir: path.join(tmpDir, "global") });
    sessionManager.createSession({ prompt: 'Сделай мод для Minecraft' });
    sessionManager.createSession({ prompt: 'Собери Android ROM' });
    sessionManager.createSession({ prompt: 'Напиши React сайт' });

    const modal = new DurerModal({ workspacePath: tmpDir, globalDir: path.join(tmpDir, "global"), sessionManager });

    assert.equal(modal.isOpen, false);
    await modal.open();
    assert.equal(modal.isOpen, true);
    assert.equal(modal.sessions.length, 3);
    assert.equal(modal.selectedIndex, 0);

    // Navigate down
    modal.down();
    assert.equal(modal.selectedIndex, 1);

    // Navigate down again
    modal.down();
    assert.equal(modal.selectedIndex, 2);

    // Wrap around to top
    modal.down();
    assert.equal(modal.selectedIndex, 0);

    // Navigate up wraps around to bottom
    modal.up();
    assert.equal(modal.selectedIndex, 2);

    // Get selected session
    const selected = modal.getSelectedSession();
    assert.ok(selected);
    assert.ok(selected.id);

    // Delete current item
    modal.deleteCurrent();
    assert.equal(modal.sessions.length, 2);

    // Close modal
    modal.close();
    assert.equal(modal.isOpen, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

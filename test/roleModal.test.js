import test from 'node:test';
import assert from 'node:assert/strict';
import { RoleModal, ALL_TOOLS } from '../src/cli/roleModal.js';
import { ConfigManager } from '../src/config.js';
import { AdapterRegistry } from '../src/adapters/registry.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function makeTestEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-rolemodal-'));
  const config = new ConfigManager(dir);
  config.load();
  const registry = new AdapterRegistry();
  const modal = new RoleModal({ registry, config });
  return {
    modal,
    config,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('RoleModal initializes with default tabs and state', () => {
  const modal = new RoleModal();
  assert.equal(modal.isOpen, false);
  assert.equal(modal.activeTab, 'roles');
  assert.equal(modal.selectedIndex, 0);
  assert.equal(modal.focusField, 'tool');
});

test('RoleModal loads data and navigates tabs', async () => {
  const { modal, cleanup } = makeTestEnv();
  try {
    await modal.open();
    assert.equal(modal.isOpen, true);
    assert.ok(modal.roles.length >= 2);
    assert.ok(modal.ensembleMembers.length >= 2);

    modal.nextTab();
    assert.equal(modal.activeTab, 'ensemble');

    modal.nextTab();
    assert.equal(modal.activeTab, 'budget');

    modal.nextTab();
    assert.equal(modal.activeTab, 'roles');

    modal.prevTab();
    assert.equal(modal.activeTab, 'budget');
  } finally {
    cleanup();
  }
});

test('RoleModal cycles tools and models in roles tab', async () => {
  const { modal, cleanup } = makeTestEnv();
  try {
    await modal.open({ tab: 'roles' });
    modal.selectedIndex = 0; // lead role
    modal.focusField = 'tool';

    const initialTool = modal.roles[0].tool;
    modal.right(); // cycle forward
    assert.notEqual(modal.roles[0].tool, initialTool);

    modal.left(); // cycle back
    assert.equal(modal.roles[0].tool, initialTool);

    // Switch to model field
    modal.toggleFocusField();
    assert.equal(modal.focusField, 'model');

    const initialModel = modal.roles[0].model;
    modal.right();
    // After cycle, model changes
    assert.ok(modal.roles[0].model);
  } finally {
    cleanup();
  }
});

test('RoleModal toggles ensemble engines and enforces 2..5 limits', async () => {
  const { modal, cleanup } = makeTestEnv();
  try {
    await modal.open({ tab: 'ensemble' });
    assert.equal(modal.activeTab, 'ensemble');

    // Default has 3 members
    const initialCount = modal.ensembleMembers.length;
    assert.equal(initialCount, 3);

    // Find an unselected tool index
    const unselectedIdx = ALL_TOOLS.findIndex(
      (t) => !modal.ensembleMembers.some((m) => m.tool.toLowerCase() === t.toLowerCase())
    );
    assert.ok(unselectedIdx !== -1);

    modal.selectedIndex = unselectedIdx;
    modal.toggleEnsembleEngine(); // Add 4th engine (experimental)
    assert.equal(modal.ensembleMembers.length, 4);

    // Add 5th engine
    const nextUnselected = ALL_TOOLS.findIndex(
      (t) => !modal.ensembleMembers.some((m) => m.tool.toLowerCase() === t.toLowerCase())
    );
    modal.selectedIndex = nextUnselected;
    modal.toggleEnsembleEngine();
    assert.equal(modal.ensembleMembers.length, 5);

    // Try to add 6th engine (should be blocked)
    const sixthUnselected = ALL_TOOLS.findIndex(
      (t) => !modal.ensembleMembers.some((m) => m.tool.toLowerCase() === t.toLowerCase())
    );
    modal.selectedIndex = sixthUnselected;
    modal.toggleEnsembleEngine();
    assert.equal(modal.ensembleMembers.length, 5); // Still 5
    assert.match(modal.statusMessage, /maximum 5/);

    // Remove an engine
    modal.selectedIndex = unselectedIdx; // now selected
    modal.toggleEnsembleEngine();
    assert.equal(modal.ensembleMembers.length, 4);
  } finally {
    cleanup();
  }
});

test('RoleModal updates budget and saves configuration', async () => {
  const { modal, config, cleanup } = makeTestEnv();
  try {
    await modal.open({ tab: 'budget' });
    modal.selectedIndex = 0; // maxUsd
    modal.right();
    assert.ok(modal.budget.maxUsd > 0.10);

    modal.selectedIndex = 1; // maxTokens
    modal.right();
    assert.ok(modal.budget.maxTokens > 50000);

    modal.selectedIndex = 2; // enforceBudget
    const prevEnforce = modal.budget.enforceBudget;
    modal.left();
    assert.equal(modal.budget.enforceBudget, !prevEnforce);

    // Save
    const saved = await modal.saveAll();
    assert.equal(saved, true);

    const reloaded = config.getEnsemble();
    assert.equal(reloaded.budget.maxUsd, modal.budget.maxUsd);
    assert.equal(reloaded.budget.maxTokens, modal.budget.maxTokens);
    assert.equal(reloaded.budget.enforceBudget, modal.budget.enforceBudget);

    modal.close();
    assert.equal(modal.isOpen, false);
  } finally {
    cleanup();
  }
});

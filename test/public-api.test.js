import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../src/index.js';

test('package entrypoint exposes the public API', () => {
  assert.equal(typeof api.ConfigManager, 'function');
  assert.equal(typeof api.AdapterRegistry, 'function');
  assert.equal(typeof api.BaseAdapter, 'function');
  assert.equal(typeof api.TeamPipeline, 'function');
  assert.equal(typeof api.startRepl, 'function');
  assert.equal(typeof api.buildBanner, 'function');
  assert.equal(typeof api.printBanner, 'function');
  assert.equal(typeof api.listModels, 'function');
  assert.equal(typeof api.showStatus, 'function');
  assert.equal(typeof api.Skill, 'function');
  assert.equal(typeof api.SkillRegistry, 'function');
  assert.equal(typeof api.parseFrontmatter, 'function');
  assert.equal(typeof api.serializeFrontmatter, 'function');
  assert.equal(typeof api.Plugin, 'function');
  assert.equal(typeof api.PluginManager, 'function');
  assert.equal(typeof api.validateManifest, 'function');
  assert.equal(typeof api.UsageModal, 'function');
  assert.equal(typeof api.renderProgressBar, 'function');
  assert.equal(typeof api.RoleModal, 'function');
  assert.equal(typeof api.EnsembleOrchestrator, 'function');
  assert.equal(typeof api.BudgetGuard, 'function');
  assert.equal(typeof api.BudgetExceededError, 'function');
  assert.equal(typeof api.SessionManager, 'function');
  assert.equal(typeof api.generateSemanticTitle, 'function');
  assert.equal(typeof api.DurerModal, 'function');
  assert.equal(typeof api.DeepWorkEngine, 'function');
  assert.equal(typeof api.parseDuration, 'function');

  assert.ok(api.config instanceof api.ConfigManager);
  assert.ok(api.registry instanceof api.AdapterRegistry);
  assert.ok(api.pipeline instanceof api.TeamPipeline);
  assert.ok(api.ensemble instanceof api.EnsembleOrchestrator);
  assert.deepEqual(Object.keys(api.DEFAULT_CONFIG.roles), ['lead', 'coder']);
});

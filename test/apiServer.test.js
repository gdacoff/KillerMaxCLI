import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionManager } from '../src/session/manager.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiServer, stripAnsi } from '../src/server/apiServer.js';

test('stripAnsi removes all terminal escape codes', () => {
  const dirty = '\x1b[36m[LEAD: agy]\x1b[0m Hello \x1b[32mworld\x1b[0m';
  assert.equal(stripAnsi(dirty), '[LEAD: agy] Hello world');
});

test('ApiServer handles status, sessions, and checkpoints endpoints cleanly', async () => {
  const workspacePath = mkdtempSync(join(tmpdir(), 'kil-api-'));
  writeFileSync(join(workspacePath, 'index.html'), '<!doctype html><title>Test</title><p>Audit</p>');
  const sessionManager = new SessionManager({workspacePath, globalDir: join(workspacePath, 'sessions')});
  const skill = join(workspacePath,'.killermax','skills','sample');
  mkdirSync(skill,{recursive:true});
  writeFileSync(join(skill,'SKILL.md'),'---\nname: sample\ndescription: Example\n---\nSample instructions');
  const adapters = { get: () => ({listModels:async () => ['qa-model']}) };
  const server = new ApiServer({port: 0, workspacePath, sessionManager, adapters});
  server.skillRegistry.globalPath = server.pluginManager.globalPath = join(workspacePath,'empty');
  server.skillRegistry.bridgePaths = [];

  server.deepWorkEngine = {
    isRunning: false,
    run() { this.isRunning = true; return new Promise(resolve => { this.finish = resolve; }); },
    abort() { this.isRunning = false; this.finish?.({}); }
  };
  await server.start();
  assert.ok(server.url, 'Server URL should be populated');

  try {
    // 1. GET /api/status
    const statusRes = await fetch(`${server.url}/api/status`);
    assert.equal(statusRes.status, 200);
    const statusData = await statusRes.json();
    assert.equal(statusData.ok, true);
    assert.ok(statusData.workspace);
    assert.ok(statusData.lead);
    assert.ok(statusData.coder);

    // 2. GET /api/sessions
    const sessRes = await fetch(`${server.url}/api/sessions`);
    assert.equal(sessRes.status, 200);
    const sessData = await sessRes.json();
    assert.equal(sessData.ok, true);
    assert.ok(Array.isArray(sessData.sessions));

    // 3. POST /api/sessions
    const createRes = await fetch(`${server.url}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Тестовый сеанс для проверки API' }),
    });
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    assert.equal(createData.ok, true);
    assert.ok(createData.session?.id);

    const createdId = createData.session.id;

    // 4. GET /api/sessions/:id
    const getRes = await fetch(`${server.url}/api/sessions/${createdId}`);
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.equal(getData.ok, true);
    assert.equal(getData.session.id, createdId);

    // 5. DELETE /api/sessions/:id
    const delRes = await fetch(`${server.url}/api/sessions/${createdId}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.ok, true);

    // Verify it is permanently gone and cannot reappear
    const verifyGet = await fetch(`${server.url}/api/sessions/${createdId}`);
    assert.equal(verifyGet.status, 404);
    const verifyList = await fetch(`${server.url}/api/sessions`).then((r) => r.json());
    assert.ok(!verifyList.sessions.some((s) => s.id === createdId), 'Deleted session must not be present in list');

    // 6. GET /api/checkpoints
    const cpRes = await fetch(`${server.url}/api/checkpoints`);
    assert.equal(cpRes.status, 200);
    const cpData = await cpRes.json();
    assert.equal(cpData.ok, true);
    assert.ok(Array.isArray(cpData.checkpoints));

    // 7. GET /api/models
    const modelsRes = await fetch(`${server.url}/api/models`);
    assert.equal(modelsRes.status, 200);
    const modelsData = await modelsRes.json();
    assert.equal(modelsData.ok, true);
    assert.ok(modelsData.leadModel, 'Should return leadModel');
    assert.ok(modelsData.leadCli, 'Should return leadCli');
    assert.ok(modelsData.coderModel, 'Should return coderModel');
    assert.ok(modelsData.coderCli, 'Should return coderCli');
    assert.ok(Array.isArray(modelsData.leadModels), 'leadModels should be array');
    assert.ok(Array.isArray(modelsData.coderModels), 'coderModels should be array');

    for (const m of modelsData.leadModels) {
      assert.ok(m.id, 'lead model must have id');
      assert.ok(m.label, 'lead model must have label');
      assert.ok(m.engine && m.engine.trim().length > 0, 'lead model engine must not be empty');
      assert.ok(m.note && m.note.trim().length > 0, 'lead model note must not be empty');
    }

    for (const m of modelsData.coderModels) {
      assert.ok(m.id, 'coder model must have id');
      assert.ok(m.label, 'coder model must have label');
      assert.ok(m.engine && m.engine.trim().length > 0, 'coder model engine must not be empty');
      assert.ok(m.note && m.note.trim().length > 0, 'coder model note must not be empty');
      if (m.id.startsWith('opencode/')) {
        assert.equal(m.engine, 'OpenCode');
      } else if (m.id.startsWith('deepseek/')) {
        assert.equal(m.engine, 'OpenCode');
      }
    }

    // 8. GET /api/visual-config & POST /api/visual-config
    const vcRes = await fetch(`${server.url}/api/visual-config`);
    assert.equal(vcRes.status, 200);
    const vcData = await vcRes.json();
    assert.equal(vcData.ok, true);
    assert.ok(vcData.config?.theme);
    assert.ok(vcData.config?.sounds);
    assert.ok(vcData.config?.mascot);

    const updateVcRes = await fetch(`${server.url}/api/visual-config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theme: { preset: 'custom-neon', accentColor: '#00ffcc' },
        mascot: { enabled: true, name: 'CyberKira' },
      }),
    });
    assert.equal(updateVcRes.status, 200);
    const updateVcData = await updateVcRes.json();
    assert.equal(updateVcData.ok, true);
    assert.equal(updateVcData.config.theme.preset, 'custom-neon');
    assert.equal(updateVcData.config.theme.accentColor, '#00ffcc');
    assert.equal(updateVcData.config.mascot.name, 'CyberKira');

    // 9. POST /api/assets/upload & GET /api/assets/file/:category/:filename
    const samplePngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const uploadRes = await fetch(`${server.url}/api/assets/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'wallpapers',
        filename: 'test-pixel.png',
        dataUrl: `data:image/png;base64,${samplePngBase64}`,
      }),
    });
    assert.equal(uploadRes.status, 201);
    const uploadData = await uploadRes.json();
    assert.equal(uploadData.ok, true);
    assert.equal(uploadData.category, 'wallpapers');
    assert.equal(uploadData.filename, 'test-pixel.png');
    assert.ok(uploadData.url.includes('test-pixel.png'));

    // Serve static asset
    const fileRes = await fetch(`${server.url}${uploadData.url}`);
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers.get('content-type'), 'image/png');
    const fileBuffer = await fileRes.arrayBuffer();
    assert.ok(fileBuffer.byteLength > 0);

    // 10. GET /api/assets & GET /api/assets/list
    const listRes = await fetch(`${server.url}/api/assets/list`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.ok, true);
    assert.ok(Array.isArray(listData.assets?.wallpapers));
    const found = listData.assets.wallpapers.find((item) => item.name === 'test-pixel.png');
    assert.ok(found, 'Uploaded wallpaper should appear in assets list');

    // 12. POST /api/i18n/translate
    const transRes = await fetch(`${server.url}/api/i18n/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetLang: 'en',
        strings: ['Квоты, лимиты и баланс API', 'Конструктор Визуала', 'Обои'],
      }),
    });
    assert.equal(transRes.status, 200);
    const transData = await transRes.json();
    assert.equal(transData.ok, true);
    assert.equal(transData.targetLang, 'en');
    assert.equal(transData.translations['Квоты, лимиты и баланс API'], 'Quotas, Limits & API Balance');
    assert.equal(transData.translations['Конструктор Визуала'], 'Visual Designer');
    assert.equal(transData.translations['Обои'], 'Wallpapers');

    // 13. GET /api/skills & POST /api/skills/toggle
    const skillsRes = await fetch(`${server.url}/api/skills`);
    assert.equal(skillsRes.status, 200);
    const skillsData = await skillsRes.json();
    assert.equal(skillsData.ok, true);
    assert.ok(Array.isArray(skillsData.skills));
    assert.ok(Array.isArray(skillsData.plugins));
    assert.ok(skillsData.skills.length > 0);
    assert.equal(skillsData.plugins.length, 0);

    const firstSkill = skillsData.skills[0];
    assert.ok(firstSkill.id);
    assert.ok(firstSkill.name);
    assert.ok('category' in firstSkill);
    assert.ok('enabled' in firstSkill);

    const toggleRes = await fetch(`${server.url}/api/skills/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: firstSkill.id, type: 'skill', enabled: false }),
    });
    assert.equal(toggleRes.status, 200);
    const toggleData = await toggleRes.json();
    assert.equal(toggleData.ok, true);
    assert.equal(toggleData.enabled, false);

    // No changes should not get a passing score
    const judgeRes = await fetch(`${server.url}/api/judge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Contract check' }),
    });
    assert.equal(judgeRes.status, 200);
    const judgeData = await judgeRes.json();
    assert.equal(judgeData.ok, true);
    assert.equal(judgeData.verdict, 'NO_CHANGES');
    assert.equal(judgeData.score, null);
    assert.deepEqual(judgeData.invariants, []);

    // 15. POST /api/audit (Camoufox UI audit)
    const auditRes = await fetch(`${server.url}/api/audit`, { method: 'POST' });
    assert.equal(auditRes.status, 200);
    const auditData = await auditRes.json();
    assert.equal(auditData.ok, true);
    assert.equal(auditData.score, 100);
    assert.ok(typeof auditData.domCount === 'number');
    assert.ok(Array.isArray(auditData.consoleErrors));
    assert.ok(Array.isArray(auditData.layoutIssues));
    assert.equal(auditData.passed, true);

    // 16. DeepWork: start, status, stop
    const dwStartRes = await fetch(`${server.url}/api/deepwork/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ durationMinutes: 5, budgetUsd: 1.0, goal: 'Test deep work' }),
    });
    assert.equal(dwStartRes.status, 200);
    const dwStartData = await dwStartRes.json();
    assert.equal(dwStartData.ok, true);

    const dwStatusRes = await fetch(`${server.url}/api/deepwork/status`);
    assert.equal(dwStatusRes.status, 200);
    const dwStatusData = await dwStatusRes.json();
    assert.equal(dwStatusData.ok, true);
    assert.ok('remainingSeconds' in dwStatusData);
    assert.ok('spentCents' in dwStatusData);
    assert.ok('budgetCents' in dwStatusData);
    assert.ok('currentIteration' in dwStatusData);
    assert.ok(Array.isArray(dwStatusData.logs));

    const dwStopRes = await fetch(`${server.url}/api/deepwork/stop`, { method: 'POST' });
    assert.equal(dwStopRes.status, 200);
    const dwStopData = await dwStopRes.json();
    assert.equal(dwStopData.ok, true);
    assert.equal(dwStopData.stopped, true);
  } finally {
    await server.stop();
  }
});

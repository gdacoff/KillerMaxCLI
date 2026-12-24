import test from 'node:test';
import assert from 'node:assert/strict';
import { TeamPipeline } from '../src/orchestrator/pipeline.js';

function makeHarness(overrides = {}) {
  const calls = [];
  const stages = [];
  const logs = [];

  const adapters = {
    'lead-tool': {
      defaultModel: 'lead-default',
      async run(options) {
        calls.push({ role: 'lead', options });
        return { output: 'ARCHITECTURE PLAN' };
      },
    },
    'coder-tool': {
      defaultModel: 'coder-default',
      async run(options) {
        calls.push({ role: 'coder', options });
        return { output: 'IMPLEMENTATION' };
      },
    },
  };

  const config = {
    getRole(name) {
      if (name === 'lead') return { tool: 'lead-tool', model: 'lead-model', prompt: 'LEAD PROMPT' };
      if (name === 'coder') return { tool: 'coder-tool', model: '', prompt: 'CODER PROMPT' };
      return null;
    },
    ...overrides.config,
  };

  const registry = {
    get(tool) {
      return adapters[tool] ?? null;
    },
    ...overrides.registry,
  };

  return { calls, stages, logs, config, registry };
}

test('runTeamTask chains lead output into the coder prompt', async () => {
  const harness = makeHarness();
  const result = await new TeamPipeline().runTeamTask({
    prompt: 'build a feature',
    config: harness.config,
    registry: harness.registry,
    workspacePath: 'C:/workspace/project',
    onStageChange: (stage) => harness.stages.push(stage),
    onLog: (message) => harness.logs.push(message),
  });

  assert.equal(result.success, true);
  assert.equal(result.leadOutput, 'ARCHITECTURE PLAN');
  assert.equal(result.coderOutput, 'IMPLEMENTATION');

  assert.equal(harness.calls.length, 2);
  const [leadCall, coderCall] = harness.calls;
  assert.equal(leadCall.options.cwd, 'C:/workspace/project');
  assert.equal(coderCall.options.cwd, 'C:/workspace/project');
  assert.match(leadCall.options.prompt, /LEAD PROMPT\n\nTask: build a feature/);
  assert.match(coderCall.options.prompt, /CODER PROMPT/);
  assert.match(coderCall.options.prompt, /Architecture Plan:\nARCHITECTURE PLAN/);
  assert.match(coderCall.options.prompt, /Original Task: build a feature/);

  assert.equal(leadCall.options.model, 'lead-model');
  assert.equal(coderCall.options.model, 'coder-default');

  assert.deepEqual(
    harness.stages.map((stage) => `${stage.stage}:${stage.status}`),
    ['lead:start', 'lead:complete', 'coder:start', 'coder:complete'],
  );
  assert.ok(harness.logs.some((line) => line.includes('[LEAD: lead-tool (lead-model)]')));
});

test('runTeamTask omits cwd when workspacePath is not provided', async () => {
  const harness = makeHarness();
  await new TeamPipeline().runTeamTask({
    prompt: 'task',
    config: harness.config,
    registry: harness.registry,
  });

  assert.equal(harness.calls[0].options.cwd, undefined);
});

test('runTeamTask validates required dependencies', async () => {
  const pipeline = new TeamPipeline();
  await assert.rejects(pipeline.runTeamTask({ prompt: '   ', config: {}, registry: {} }), /non-empty string/);
  await assert.rejects(pipeline.runTeamTask({ prompt: 'x', config: null, registry: {} }), /getRole/);
  await assert.rejects(pipeline.runTeamTask({ prompt: 'x', config: { getRole() {} }, registry: null }), /get\(tool\)/);
});

test('runTeamTask fails when a role or adapter is missing', async () => {
  const missingRole = makeHarness();
  missingRole.config.getRole = () => null;
  await assert.rejects(
    new TeamPipeline().runTeamTask({ prompt: 'x', config: missingRole.config, registry: missingRole.registry }),
    /role 'lead' is not configured/,
  );

  const missingAdapter = makeHarness();
  const registry = { get: () => null };
  await assert.rejects(
    new TeamPipeline().runTeamTask({ prompt: 'x', config: missingAdapter.config, registry }),
    /no adapter registered for lead tool "lead-tool"/,
  );
});

test('runTeamTask rejects malformed adapter results', async () => {
  const harness = makeHarness();
  harness.registry.get = (tool) => ({
    defaultModel: 'm',
    async run() {
      return { output: tool === 'lead-tool' ? null : 'ok' };
    },
  });

  await assert.rejects(
    new TeamPipeline().runTeamTask({ prompt: 'x', config: harness.config, registry: harness.registry }),
    /lead adapter returned an invalid result/,
  );
});

test('runCoderTask executes coder tool directly with user message and cwd', async () => {
  const harness = makeHarness();
  const pipeline = new TeamPipeline();
  const result = await pipeline.runCoderTask({
    prompt: 'как дела?',
    config: harness.config,
    registry: harness.registry,
    workspacePath: 'C:/test/workspace',
    onLog: (chunk) => harness.logs.push(chunk),
  });

  assert.equal(result.output, 'IMPLEMENTATION');
  assert.equal(harness.calls.length, 1);
  const [coderCall] = harness.calls;
  assert.equal(coderCall.role, 'coder');
  assert.equal(coderCall.options.cwd, 'C:/test/workspace');
  assert.equal(coderCall.options.model, 'coder-default');
  assert.match(coderCall.options.prompt, /CODER PROMPT/);
  assert.match(coderCall.options.prompt, /User message: как дела\?/);
  assert.ok(harness.logs.some((l) => l.includes('● Coder (coder-tool / coder-default)')));
});

test('runCoderTask validates config and throws on missing coder role or adapter', async () => {
  const pipeline = new TeamPipeline();
  await assert.rejects(
    pipeline.runCoderTask({ prompt: '', config: {}, registry: {} }),
    /non-empty string/,
  );

  const missingRole = makeHarness();
  missingRole.config.getRole = (r) => (r === 'coder' ? null : {});
  await assert.rejects(
    pipeline.runCoderTask({ prompt: 'hi', config: missingRole.config, registry: missingRole.registry }),
    /role 'coder' is not configured/,
  );

  const missingAdapter = makeHarness();
  missingAdapter.registry.get = () => null;
  await assert.rejects(
    pipeline.runCoderTask({ prompt: 'hi', config: missingAdapter.config, registry: missingAdapter.registry }),
    /no adapter registered for coder tool "coder-tool"/,
  );
});

test('runTeamTask handles conversational questions naturally without generating fake architecture plan', async () => {
  const harness = makeHarness();
  const pipeline = new TeamPipeline();
  const result = await pipeline.runTeamTask({
    prompt: 'как дела у вас двоих?',
    config: harness.config,
    registry: harness.registry,
    onLog: (l) => harness.logs.push(l),
  });

  assert.equal(result.success, true);
  assert.equal(harness.calls.length, 2);
  const [leadCall, coderCall] = harness.calls;

  // Check roster injection
  assert.match(leadCall.options.prompt, /KillerMax CLI Team Context/);
  assert.match(leadCall.options.prompt, /LEAD running via lead-tool/);
  assert.match(leadCall.options.prompt, /User asked the team: "как дела у вас двоих\?"/);
  assert.match(coderCall.options.prompt, /CODER running via coder-tool/);
  assert.match(coderCall.options.prompt, /Lead Architect \(lead-tool \/ lead-model\) answered/);

  // Must not treat as architecture plan
  assert.equal(coderCall.options.prompt.includes('Architecture Plan:'), false);
  assert.ok(harness.logs.some((l) => l.includes('Responding...')));
});

test('a greeting before a task does not turn off implementation', async () => {
  const harness = makeHarness();
  const prompt = 'Привет, исправь ошибку при открытии файлов';
  await new TeamPipeline().runTeamTask({prompt,config:harness.config,registry:harness.registry});
  assert.ok(harness.calls[0].options.prompt.includes('Task: ' + prompt));
  assert.ok(harness.calls[1].options.prompt.includes('Original Task: ' + prompt));
});

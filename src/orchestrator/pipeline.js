import { compactPair } from './compact.js';
import { assertCatalogModel, assertReasoningLevel } from '../adapters/connectivity.js';
const LEAD_ROLE = 'lead';
const CODER_ROLE = 'coder';

// Validate both selected roles before spending on either. Catalogue metadata
// is read-only and cached by the adapter; no role prompt is passed here.
async function preflightRole(label, adapter, model, options) {
  try {
    if (typeof adapter.isAvailable==='function' && await adapter.isAvailable()===false) {
      throw new Error('Configured CLI executable was not found. Neither agent was started.');
    }
    await assertCatalogModel(adapter,model,options);
    await assertReasoningLevel(adapter,model,options.reasoningEffort,options);
  } catch (error) {
    options.signal?.throwIfAborted();
    throw new Error(label+' preflight: '+(error?.message || String(error)));
  }
}

function formatRosterContext(myRole, myTool, myModel, partnerRole, partnerTool, partnerModel) {
  const lines = [
    `[KillerMax CLI Team Context]`,
    `You are: ${myRole.toUpperCase()} running via ${myTool} (model: ${myModel}).`,
  ];
  if (partnerRole && partnerTool) {
    lines.push(`Your teammate: ${partnerRole.toUpperCase()} running via ${partnerTool} (model: ${partnerModel || 'default'}).`);
  }
  lines.push(`Notice: Do not identify as any other engine (e.g. Gemini, DeepSeek) unless explicitly configured as such above. Always represent yourself truthfully according to your actual role and model.`);
  lines.push(`  - 'kil docs "<package or query>"' (e.g. kil docs "neoforge 1.21.1 payload registrar") to fetch clean up-to-date documentation`);
  lines.push(`  - 'kil browse "<url>"' to read any documentation page or repository in clean Markdown`);
  lines.push(`Always verify modern APIs, syntax and breaking changes instead of guessing or using outdated versions.`);
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function roleInstructions(role) {
  const hints = {
    low: 'Keep the response brief and focus on the requested task.',
    medium: 'Explain key decisions briefly and check the result.',
    high: 'Check relevant edge cases and verify your work. Summarize the result and any limitations.',
  };
  return [role.prompt, hints[role.effort]].filter(Boolean).join('\n');
}

function isConversationalPrompt(text) {
  const clean = String(text || '').toLowerCase().trim().replace(/\s+/g,' ').replace(/[\s?!.,]+$/, '');
  // Match a whole greeting so a greeting followed by a coding task still runs the task.
  const greeting = /^(?:привет|здаров|здравствуй(?:те)?|ку|салам|hello|hi)(?:[, ]+?(?:команда|ребята|вам|team|there|everyone))?$/;
  const question = /^(?:как (?:у вас )?дела(?: у (?:вас|тебя)(?: двоих)?)?|кто вы|расскажите о себе|статус команды|что делаете|как настроение|what's up|how are you(?: both)?)$/;
  return greeting.test(clean) || question.test(clean.replace(/^(?:привет|hello|hi)[, ]+/, ''));
}

export class TeamPipeline {
  constructor() {
    this.activeAdapter = null;
  }

  abort() {
    if (this.activeAdapter && typeof this.activeAdapter.kill === 'function') {
      try {
        this.activeAdapter.kill();
      } catch {}
      this.activeAdapter = null;
    }
  }

  async runLeadTask({ prompt, config, registry, workspacePath, onLog, skillRegistry = null, pluginManager = null, signal, history = '' } = {}) {
    signal?.throwIfAborted();
    if (typeof prompt !== 'string' || prompt.trim().length === 0) {
      throw new TypeError('TeamPipeline: "prompt" must be a non-empty string');
    }
    if (!config || typeof config.getRole !== 'function') {
      throw new TypeError('TeamPipeline: "config" must expose getRole(role)');
    }
    if (!registry || typeof registry.get !== 'function') {
      throw new TypeError('TeamPipeline: "registry" must expose get(tool)');
    }

    const cwd = typeof workspacePath === 'string' && workspacePath.trim() ? workspacePath : undefined;
    const emitLog = typeof onLog === 'function' ? onLog : () => {};

    if (pluginManager && typeof pluginManager.runHook === 'function') {
      try {
        await pluginManager.runHook('onTaskStart', { prompt, role: LEAD_ROLE }, { workspacePath: cwd });
      } catch {}
    }

    const leadRole = config.getRole(LEAD_ROLE);
    if (!leadRole) {
      throw new Error("TeamPipeline: role 'lead' is not configured");
    }
    const leadAdapter = registry.get(leadRole.tool);
    if (!leadAdapter) {
      throw new Error(`TeamPipeline: no adapter registered for lead tool "${leadRole.tool}"`);
    }

    const coderRole = config.getRole(CODER_ROLE);
    const coderAdapter = coderRole ? registry.get(coderRole.tool) : null;
    const coderModel = coderRole?.model || coderAdapter?.defaultModel || '';

    const skillsSnippet = skillRegistry && typeof skillRegistry.buildContext === 'function'
      ? skillRegistry.buildContext(prompt)
      : '';
    const skillsPrefix = history + (skillsSnippet ? `${skillsSnippet}\n\n` : '');

    const leadPrompt = roleInstructions(leadRole);
    const leadModel = leadRole.model || leadAdapter.defaultModel;
    const rosterPrefix = formatRosterContext(LEAD_ROLE, leadRole.tool, leadModel, CODER_ROLE, coderRole?.tool, coderModel);
    emitLog(`\n\x1b[36m● Lead Architect (${leadRole.tool} / ${leadModel})\x1b[0m\n`);

    this.activeAdapter = leadAdapter;
    try {
      const leadResult = await leadAdapter.run({
        prompt: `${rosterPrefix}${leadPrompt}\n\n${skillsPrefix}User message: ${prompt}`,
        model: leadModel, reasoningEffort: leadRole.reasoningEffort,
        cwd, signal,
        onData: (chunk) => emitLog(chunk),
      });
      emitLog('\n');
      if (pluginManager && typeof pluginManager.runHook === 'function') {
        try {
          await pluginManager.runHook('onLeadComplete', { prompt, leadOutput: leadResult?.output }, { workspacePath: cwd });
        } catch {}
      }
      return leadResult;
    } finally {
      this.activeAdapter = null;
    }
  }

  async runCoderTask({ prompt, config, registry, workspacePath, onLog, skillRegistry = null, pluginManager = null, signal, history = '' } = {}) {
    signal?.throwIfAborted();
    if (typeof prompt !== 'string' || prompt.trim().length === 0) {
      throw new TypeError('TeamPipeline: "prompt" must be a non-empty string');
    }
    if (!config || typeof config.getRole !== 'function') {
      throw new TypeError('TeamPipeline: "config" must expose getRole(role)');
    }
    if (!registry || typeof registry.get !== 'function') {
      throw new TypeError('TeamPipeline: "registry" must expose get(tool)');
    }

    const cwd = typeof workspacePath === 'string' && workspacePath.trim() ? workspacePath : undefined;
    const emitLog = typeof onLog === 'function' ? onLog : () => {};

    if (pluginManager && typeof pluginManager.runHook === 'function') {
      try {
        await pluginManager.runHook('onTaskStart', { prompt, role: CODER_ROLE }, { workspacePath: cwd });
      } catch {}
    }

    const coderRole = config.getRole(CODER_ROLE);
    if (!coderRole) {
      throw new Error("TeamPipeline: role 'coder' is not configured");
    }
    const coderAdapter = registry.get(coderRole.tool);
    if (!coderAdapter) {
      throw new Error(`TeamPipeline: no adapter registered for coder tool "${coderRole.tool}"`);
    }

    const leadRole = config.getRole(LEAD_ROLE);
    const leadAdapter = leadRole ? registry.get(leadRole.tool) : null;
    const leadModel = leadRole?.model || leadAdapter?.defaultModel || '';

    const skillsSnippet = skillRegistry && typeof skillRegistry.buildContext === 'function'
      ? skillRegistry.buildContext(prompt)
      : '';
    const skillsPrefix = history + (skillsSnippet ? `${skillsSnippet}\n\n` : '');

    const coderPrompt = roleInstructions(coderRole);
    const coderModel = coderRole.model || coderAdapter.defaultModel;
    const rosterPrefix = formatRosterContext(CODER_ROLE, coderRole.tool, coderModel, LEAD_ROLE, leadRole?.tool, leadModel);
    emitLog(`\n\x1b[32m● Coder (${coderRole.tool} / ${coderModel})\x1b[0m\n`);

    this.activeAdapter = coderAdapter;
    try {
      const coderResult = await coderAdapter.run({
        prompt: `${rosterPrefix}${coderPrompt}\n\n${skillsPrefix}User message: ${prompt}`,
        model: coderModel, reasoningEffort: coderRole.reasoningEffort,
        cwd, signal,
        onData: (chunk) => emitLog(chunk),
      });
      emitLog('\n');
      if (pluginManager && typeof pluginManager.runHook === 'function') {
        try {
          await pluginManager.runHook('onCoderComplete', { prompt, coderOutput: coderResult?.output }, { workspacePath: cwd });
        } catch {}
      }
      return coderResult;
    } finally {
      this.activeAdapter = null;
    }
  }

  async runTeamTask({ prompt, config, registry, workspacePath, onStageChange, onLog, onLeadOutput, compact, skillRegistry = null, pluginManager = null, signal, history = '' } = {}) {
    signal?.throwIfAborted();
    if (typeof prompt !== 'string' || prompt.trim().length === 0) {
      throw new TypeError('TeamPipeline: "prompt" must be a non-empty string');
    }
    if (!config || typeof config.getRole !== 'function') {
      throw new TypeError('TeamPipeline: "config" must expose getRole(role)');
    }
    if (!registry || typeof registry.get !== 'function') {
      throw new TypeError('TeamPipeline: "registry" must expose get(tool)');
    }

    const cwd = typeof workspacePath === 'string' && workspacePath.trim() ? workspacePath : undefined;
    const emitStage = typeof onStageChange === 'function' ? onStageChange : () => {};
    const emitLog = typeof onLog === 'function' ? onLog : () => {};

    const leadRole = config.getRole(LEAD_ROLE);
    if (!leadRole) {
      throw new Error("TeamPipeline: role 'lead' is not configured");
    }
    const leadAdapter = registry.get(leadRole.tool);
    if (!leadAdapter) {
      throw new Error(`TeamPipeline: no adapter registered for lead tool "${leadRole.tool}"`);
    }

    const coderRole = config.getRole(CODER_ROLE);
    if (!coderRole) {
      throw new Error("TeamPipeline: role 'coder' is not configured");
    }
    const coderAdapter = registry.get(coderRole.tool);
    if (!coderAdapter) {
      throw new Error(`TeamPipeline: no adapter registered for coder tool "${coderRole.tool}"`);
    }

    const skillsSnippet = skillRegistry && typeof skillRegistry.buildContext === 'function'
      ? skillRegistry.buildContext(prompt)
      : '';
    const skillsPrefix = history + (skillsSnippet ? `${skillsSnippet}\n\n` : '');

    const leadPrompt = roleInstructions(leadRole);
    const leadModel = leadRole.model || leadAdapter.defaultModel;
    const coderPrompt = roleInstructions(coderRole);
    const coderModel = coderRole.model || coderAdapter.defaultModel;

    const checks=await Promise.allSettled([
      preflightRole('Lead',leadAdapter,leadModel,{cwd,signal,reasoningEffort:leadRole.reasoningEffort}),
      preflightRole('Coder',coderAdapter,coderModel,{cwd,signal,reasoningEffort:coderRole.reasoningEffort}),
    ]);
    signal?.throwIfAborted();
    const failed=checks.find(check=>check.status==='rejected');
    if (failed) throw failed.reason;

    if (pluginManager && typeof pluginManager.runHook === 'function') {
      try {
        await pluginManager.runHook('onTaskStart', { prompt, role: 'team' }, { workspacePath: cwd });
      } catch {}
    }

    const rosterLead = formatRosterContext(LEAD_ROLE, leadRole.tool, leadModel, CODER_ROLE, coderRole.tool, coderModel);
    const rosterCoder = formatRosterContext(CODER_ROLE, coderRole.tool, coderModel, LEAD_ROLE, leadRole.tool, leadModel);

    const conversational = isConversationalPrompt(prompt);
    const economical = compact ?? (config.getConfig?.()?.settings?.memorySaver !== false);
    const pair = economical ? compactPair({
      prompt, history, skills:skillsSnippet, leadPrompt, coderPrompt, conversational, leadRole, coderRole, leadModel, coderModel,
    }) : null;
    let leadChars, coderChars;
    const leadAction = conversational ? 'Responding...' : 'Planning...';
    const leadLine = `\n\x1b[36m[LEAD: ${leadRole.tool} (${leadModel})] ${leadAction}\x1b[0m\n`;
    emitStage({ stage: LEAD_ROLE, status: 'start', message: leadLine });
    emitLog(leadLine);

    this.activeAdapter = leadAdapter;
    let leadResult;
    try {
      const promptForLead = pair ? pair.lead : conversational
        ? `${rosterLead}${leadPrompt}\n\n${skillsPrefix}User asked the team: "${prompt}"\nCRITICAL INSTRUCTION: Speak ONLY for yourself as Lead Architect (${leadRole.tool} / ${leadModel}). Do NOT speak for Coder, do NOT summarize Coder's status, and do NOT pretend to answer on behalf of Coder. Coder will speak for himself directly after you. Keep your response concise (1-3 sentences) and personal to your own role.`
        : `${rosterLead}${leadPrompt}\n\n${skillsPrefix}Task: ${prompt}`;

      leadChars = promptForLead.length;
      leadResult = await leadAdapter.run({
        prompt: promptForLead,
        model: leadModel, reasoningEffort: leadRole.reasoningEffort,
        cwd, signal,
        onData: (chunk, stream) => emitLog(chunk, { stage: LEAD_ROLE, stream }),
      });
    } finally {
      this.activeAdapter = null;
    }

    if (!leadResult || typeof leadResult.output !== 'string' || !leadResult.output.trim()) {
      throw new Error('TeamPipeline: lead adapter returned an invalid result');
    }
    emitStage({ stage: LEAD_ROLE, status: 'complete', output: leadResult.output });
    const leadDoneMsg = conversational ? '✔ Lead response complete' : '✔ Planning complete';
    emitLog(`\n\x1b[36m${leadDoneMsg}\x1b[0m\n`);

    if (typeof onLeadOutput === 'function') {
      try {
        await onLeadOutput(leadResult.output);
      } catch {}
    }

    if (pluginManager && typeof pluginManager.runHook === 'function') {
      try {
        await pluginManager.runHook('onLeadComplete', { prompt, leadOutput: leadResult.output }, { workspacePath: cwd });
      } catch {}
    }

    const coderAction = conversational ? 'Responding...' : 'Coding in sandbox...';
    const coderLine = `\n\x1b[32m[CODER: ${coderRole.tool} (${coderModel})] ${coderAction}\x1b[0m\n`;
    emitStage({ stage: CODER_ROLE, status: 'start', message: coderLine });
    emitLog(coderLine);

    this.activeAdapter = coderAdapter;
    let coderResult;
    try {
      const promptForCoder = pair ? pair.coder(leadResult.output) : conversational
        ? `${rosterCoder}${coderPrompt}\n\n${skillsPrefix}User asked the team: "${prompt}"\n\nLead Architect (${leadRole.tool} / ${leadModel}) answered:\n${leadResult.output}\n\nNow, speak ONLY for yourself as Coder (${coderRole.tool} / ${coderModel}). CRITICAL INSTRUCTION: This is a direct casual chat, NOT an implementation task. Do NOT run tests, do NOT run git commands, do NOT inspect files. Give your own brief, friendly 1-2 sentence response directly to the user.`
        : `${rosterCoder}${coderPrompt}\n\n${skillsPrefix}Architecture Plan:\n${leadResult.output}\n\nOriginal Task: ${prompt}`;

      signal?.throwIfAborted();
      coderChars = promptForCoder.length;
      coderResult = await coderAdapter.run({
        prompt: promptForCoder,
        model: coderModel, reasoningEffort: coderRole.reasoningEffort,
        cwd, signal,
        onData: (chunk, stream) => {
          // Colorize bash / PowerShell commands in subtle dim gray
          const formatted = String(chunk).replace(/^(\s*\$[^\r\n]+)/gm, '\x1b[90m$1\x1b[0m');
          emitLog(formatted, { stage: CODER_ROLE, stream });
        },
      });
    } finally {
      this.activeAdapter = null;
    }

    if (!coderResult || typeof coderResult.output !== 'string' || !coderResult.output.trim()) {
      throw new Error('TeamPipeline: coder adapter returned an invalid result');
    }
    emitStage({ stage: CODER_ROLE, status: 'complete', output: coderResult.output });
    const coderDoneMsg = conversational ? '✔ Coder response complete' : '✔ Coding complete';
    emitLog(`\n\x1b[32m${coderDoneMsg}\x1b[0m\n`);

    if (pluginManager && typeof pluginManager.runHook === 'function') {
      try {
        await pluginManager.runHook('onCoderComplete', { prompt, coderOutput: coderResult.output }, { workspacePath: cwd });
      } catch {}
    }

    return {
      success: true,
      leadOutput: leadResult.output,
      coderOutput: coderResult.output,
      transfer: {compact:economical, leadChars, coderChars},
      usage: [leadResult, coderResult].map(({ costUsd, usage }) => ({ costUsd, usage })),
    };
  }
}

export default new TeamPipeline();

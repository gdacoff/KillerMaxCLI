import registry from '../adapters/registry.js';
import BudgetGuard from './budgetGuard.js';
import {assertReasoningLevel} from '../adapters/connectivity.js';

export class EnsembleOrchestrator {
  constructor({ registry: adapters = registry } = {}) {
    this.registry = adapters;
    this.running = new Set();
  }
  abort() {
    for (const controller of this.running) controller.abort();
  }
  async runParallel({ prompt, members, workspacePath = process.cwd(), budgetGuard = new BudgetGuard(), skillRegistry, pluginManager, onLog = () => {}, mode = 'parallel', signal, history = '' }) {
    if (!prompt?.trim() || !members?.length) throw new Error('Prompt and members required');
    const context = await skillRegistry?.buildContext(prompt);
    const jobs = members.filter(m => m.enabled !== false).map(member => {
      const adapter = this.registry.get(member.tool);
      if (!adapter) throw new Error('Unknown adapter: ' + member.tool);
      const input = [member.prompt, context, history, prompt].filter(Boolean).join('\n\n');
      return { member, adapter, input };
    });
    if (!jobs.length) throw new Error('No active members');
    budgetGuard.checkLimit({ addTokens: jobs.reduce((n,j) => n + Math.ceil(j.input.length / 4), 0) });
    const controller = new AbortController();
    const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    stop.throwIfAborted();
    this.running.add(controller);
    try {
      // Validate any explicit native effort before spending on any ensemble member.
      await Promise.all(jobs.filter(j=>j.member.reasoningEffort).map(j=>assertReasoningLevel(j.adapter,j.member.model,j.member.reasoningEffort,{cwd:workspacePath,signal:stop})));
      const execute = async ({ member, adapter, input }) => {
        stop.throwIfAborted();
        const result = await adapter.run({ prompt: input, model: member.model, reasoningEffort:member.reasoningEffort, cwd: workspacePath,
          signal: stop, onData: chunk => onLog('[' + member.id + '] ' + chunk) });
        stop.throwIfAborted();
        const output = result.output;
        if (!output?.trim()) throw new Error(member.id + ': CLI returned no response');
        const tokens = Number(result.usage?.total_tokens) || Math.ceil((input.length + output.length) / 4);
        const cost = result.costUsd ?? result.usage?.cost;
        budgetGuard.recordSpend({ tool: member.tool, tokens, usd: Number.isFinite(cost) ? cost : tokens * 0.0000003 });
        budgetGuard.checkLimit();
        await pluginManager?.runHook('onEnsembleMemberComplete', { member, output }, { workspacePath });
        return { member, output };
      };
      const pending = jobs.map(execute);
      let responses;
      try {
        responses = await Promise.all(pending);
      } catch (error) {
        controller.abort();
        await Promise.allSettled(pending);
        throw error;
      }
      if (mode === 'consensus' && jobs.length > 1) {
        const notes = responses.map(r => r.member.role + ':\n' + r.output).join('\n\n');
        const input = 'Synthesize the proposals into one answer. Resolve disagreements and flag uncertainties.\n' +
          prompt + '\n\n' + notes;
        budgetGuard.checkLimit({ addTokens: Math.ceil(input.length / 4) });
        responses.push(await execute({ ...jobs[0], input, member: { ...jobs[0].member, role: 'Итог' } }));
      }
      return { responses, spent: budgetGuard.getSpent() };
    } catch (error) {
      controller.abort();
      throw error;
    } finally {
      this.running.delete(controller);
    }
  }
}
export default new EnsembleOrchestrator();

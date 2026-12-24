import { setTimeout as delay } from 'node:timers/promises';
import { runTests, detectProjectTestCommand } from '../court/testWatchdog.js';
import { BudgetGuard, BudgetExceededError } from './budgetGuard.js';
import teamPipeline from './pipeline.js';
import config from '../config.js';
import registry from '../adapters/registry.js';
import { ConfigManager } from '../config.js';
import { publishDeepWork } from './deepWorkState.js';
import {languagePrompt} from './language.js';

export function parseDuration(durationStr) {
  if (typeof durationStr !== 'string') return null;
  const match = durationStr.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(s|m|h|min|hour|hours|mins)?$/);
  if (!match) return null;

  const val = parseFloat(match[1]);
  const unit = match[2] || 'm';

  if (unit === 's') return Math.round(val * 1000);
  if (unit === 'm' || unit === 'min' || unit === 'mins') return Math.round(val * 60 * 1000);
  if (unit === 'h' || unit === 'hour' || unit === 'hours') return Math.round(val * 3600 * 1000);
  return null;
}

export function formatTimeRemaining(ms) {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export { detectProjectTestCommand };

export class DeepWorkEngine {
  constructor({ config = null, registry = null } = {}) {
    this.config = config;
    this.registry = registry;
    this.isRunning = false;
    this.isAborted = false;
  }

  abort() {
    this.isAborted = true;
    this.controller?.abort();
  }

  async run(options={}) {return publishDeepWork(options,opts=>this.runInternal(opts));}

  async runInternal({
    prompt,
    durationMs,
    maxBudgetUsd = 2.00,
    workspacePath = process.cwd(),
    onLog = () => {},
    onProgress = () => {},
    skillRegistry = null,
    pluginManager = null, responseLanguage=null,
  } = {}) {
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      throw new TypeError('DeepWorkEngine: "prompt" must be a non-empty string');
    }

    if (this.isRunning) throw new Error('DeepWork already active');
    const taskConfig=this.config instanceof ConfigManager ? new ConfigManager(workspacePath) : this.config;
    taskConfig?.load?.();
    const duration = typeof durationMs === 'number' && durationMs > 0 ? durationMs : 15 * 60 * 1000;
    const budgetLimit = typeof maxBudgetUsd === 'number' && maxBudgetUsd > 0 ? maxBudgetUsd : 2.00;

    const budgetGuard = new BudgetGuard({
      maxUsd: budgetLimit,
      maxTokens: 100000,
      enforceBudget: true,
      softLimitRatio: 0.85,
      onSoftLimit: (info) => {
        onLog(`\n\x1b[33m⚠ [Budget Soft Stop Warning]: ${info.notice}\x1b[0m\n`);
      },
    });

    this.controller = new AbortController();
    const signal = this.controller.signal;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; this.abort(); }, Math.min(duration, 2147483647));
    this.isRunning = true;
    this.isAborted = false;

    const startTime = Date.now();
    const endTime = startTime + duration;
    let round = 0;
    let lastOutput = '';
    const allRoundsHistory = [];

    onLog(
      `\n\x1b[1;36m════════════════════════════════════════════════════════════════════════════\x1b[0m\n` +
      `\x1b[1m⚡ DEEP WORK ENGINE ACTIVATED (Autonomous Iteration Loop)\x1b[0m\n` +
      `  \x1b[90mDuration:\x1b[0m \x1b[33m${formatTimeRemaining(duration)}\x1b[0m  \x1b[90m·  Max Budget:\x1b[0m \x1b[32m$${budgetLimit.toFixed(2)} USD\x1b[0m\n` +
      `  \x1b[90mProtocol: Architect Spec → Implementation → Test Verify → Edge-case Audit → Self-Healing\x1b[0m\n` +
      `\x1b[1;36m════════════════════════════════════════════════════════════════════════════\x1b[0m\n`
    );

    try {
      while (Date.now() < endTime && !this.isAborted) {
        round += 1;
        const remaining = Math.max(0, endTime - Date.now());
        const timeStr = formatTimeRemaining(remaining);
        const spent = budgetGuard.getSpent();

        onProgress({
          round,
          remainingMs: remaining,
          timeStr,
          spentUsd: spent.usd,
          maxBudgetUsd: budgetLimit,
          isSoftLimit: budgetGuard.isSoftLimitReached(),
        });

        onLog(`\n\x1b[1;35m▶ [Deep Work Round ${round}] — Remaining: ${timeStr} · Spend: $${spent.usd.toFixed(4)}/$${budgetLimit.toFixed(2)}\x1b[0m\n`);

        if (budgetGuard.isSoftLimitReached()) {
          onLog(`\x1b[33m● Approaching budget cap ($${spent.usd.toFixed(2)}/$${budgetLimit.toFixed(2)}). Finalizing code and running final sanity verification...\x1b[0m\n`);
        }

        // Build prompt for this round
        let roundPrompt = '';
        if (round === 1) {
          roundPrompt = prompt;
        } else {
          roundPrompt =
            `You are continuing Deep Work autonomous refinement on the task: "${prompt}".\n` +
            `Current state from Round ${round - 1}:\n${lastOutput.slice(0, 1500)}\n\n` +
            `Instructions for Round ${round}:\n` +
            `- Inspect for any edge cases, missing test validations, race conditions, or unhandled errors.\n` +
            `- Ensure zero placeholders (// TODOs), zero mock stubs, and clean production implementation.\n` +
            (budgetGuard.isSoftLimitReached() ? `- BUDGET REACHED 85%: Do not start new files. Complete and seal current implementation cleanly now!\n` : '');
        }

        // Run team pipeline
        budgetGuard.checkLimit({ addTokens: Math.ceil(roundPrompt.length / 4) });
        const result = await teamPipeline.runTeamTask({
          prompt: languagePrompt(roundPrompt,responseLanguage),
          config: taskConfig, signal,
          registry: this.registry,
          workspacePath,
          skillRegistry,
          pluginManager,
          onLog: (chunk) => {
            if (this.isAborted) return;
            const str = typeof chunk === 'string' ? chunk : (chunk?.message || String(chunk));
            onLog(str);
          },
        });
        signal.throwIfAborted();
        const inputChars = result.transfer ? result.transfer.leadChars + result.transfer.coderChars :
          roundPrompt.length * 2 + result.leadOutput.length;
        const tokens = Math.ceil((inputChars + result.leadOutput.length + result.coderOutput.length) / 4);
        const costs = result.usage.map(item => item.costUsd ?? item.usage?.cost);
        const measured = costs.every(Number.isFinite);
        const usd = costs.reduce((total, cost) => total + (Number.isFinite(cost) ? cost : tokens * 0.0000003 / costs.length), 0);
        try { budgetGuard.recordSpend({ tokens, usd }); }
        catch (error) {
          if (!(error instanceof BudgetExceededError)) throw error;
          onLog(error.message);
        }
        if (!measured) onLog('Стоимость раунда приблизительная. CLI не сообщил расход.\n');
        lastOutput = result?.coderOutput || '';
        allRoundsHistory.push({ round, lead: result?.leadOutput, coder: result?.coderOutput, timestamp: Date.now() });

        // Run automatic test suite if available in workspace
        if (detectProjectTestCommand(workspacePath)) {
          const report = await runTests(workspacePath, signal);
          signal.throwIfAborted();
          allRoundsHistory.at(-1).testsPassed = report.passed;
          onLog(report.passed ? '\nТесты прошли.\n' : '\nТесты не прошли.\n' + report.output + '\n');
          if (!report.passed) lastOutput = 'Fix the failing tests:\n' + report.output.slice(-1400) + '\n' + lastOutput;
        }

        // If soft limit reached or budget exceeded, break gracefully
        if (budgetGuard.isSoftLimitReached() || budgetGuard.isExceeded()) {
          onLog(`\n\x1b[32m✔ Graceful finish: Budget threshold reached. Stopping with complete code preserved.\x1b[0m\n`);
          break;
        }

        // If time is up, break
        if (Date.now() >= endTime) {
          onLog(`\n\x1b[32m✔ Deep Work Time Budget complete (${formatTimeRemaining(duration)} elapsed).\x1b[0m\n`);
          break;
        }

        // Brief delay between rounds
        await delay(2000, undefined, { signal });
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      clearTimeout(timer);
      this.isRunning = false;
    }

    const finalSpent = budgetGuard.getSpent();
    return {
      success: !this.isAborted && allRoundsHistory.at(-1)?.testsPassed !== false,
      aborted: this.isAborted,
      timedOut,
      roundsCompleted: allRoundsHistory.length,
      totalTimeMs: Date.now() - startTime,
      spent: finalSpent,
      lastOutput,
      roundsHistory: allRoundsHistory,
    };
  }
}

export default new DeepWorkEngine({ config, registry });

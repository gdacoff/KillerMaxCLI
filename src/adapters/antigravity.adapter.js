import { startChild } from '../process.js';
import { fetchCatalog, assertCatalogModel } from './connectivity.js';
import fs from 'node:fs';
import path from 'node:path';


import { BaseAdapter } from './base.adapter.js';

function shortenPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  const home = process.env.USERPROFILE || process.env.HOME || '';
  let normalized = rawPath.replace(/\\/g, '/');
  if (home) {
    const homeNorm = home.replace(/\\/g, '/').replace(/\/+$/, '');
    if (normalized.toLowerCase().startsWith(homeNorm.toLowerCase())) {
      normalized = '~' + normalized.slice(homeNorm.length);
    }
  }
  return normalized;
}

function formatTokens(num) {
  const n = Number(num || 0);
  if (n >= 1000) {
    const k = (n / 1000).toFixed(1).replace(/\.0$/, '');
    return `${k}k`;
  }
  return String(n);
}

function mapToolCall(toolName, params = {}) {
  const nameMap = {
    read_file: 'Read',
    view_file: 'Read',
    edit_file: 'Edit',
    replace_file_content: 'Edit',
    multi_replace_file_content: 'Edit',
    write_to_file: 'Write',
    run_command: 'Bash',
    manage_task: 'ManageTask',
    invoke_subagent: 'Subagent',
    search_web: 'Search',
    grep_search: 'Grep',
    find_by_name: 'Find',
  };
  const name = nameMap[toolName] || (toolName ? toolName.charAt(0).toUpperCase() + toolName.slice(1) : 'Action');
  let target = '';
  if (params && typeof params === 'object') {
    if (params.Path) target = shortenPath(params.Path);
    else if (params.CommandLine) target = params.CommandLine;
    else if (params.TaskId) target = `${params.Action || 'status'} ${params.TaskId}`;
    else if (params.query) target = params.query;
    else if (params.Name) target = params.Name;
    else {
      const firstVal = Object.values(params)[0];
      if (typeof firstVal === 'string') target = shortenPath(firstVal);
    }
  }
  return { name, target };
}

export class AntigravityAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({
      name: 'agy',
      tool: 'antigravity',
      defaultModel: 'gemini-3.8-flash-high',
      command: 'agy',
      ...options,
    });
    this.metadataRunner=options.metadataRunner;
    this.catalogPreflight=options.catalogPreflight!==false;
  }

  getArgs({ prompt, model }) {
    const args = ['-p', String(prompt), '--output-format', 'stream-json'];
    if (model && model!=='auto' && model!=='default') {
      args.push('--model', String(model));
    }
    return args;
  }

  async listModels() { return (await fetchCatalog(this)).models; }

  run(options={}) {
    if (this.catalogPreflight && typeof options.prompt==='string' && options.prompt.length) {
      return assertCatalogModel(this,options.model || this.defaultModel,options).then(()=>this.runPrompt(options));
    }
    return this.runPrompt(options);
  }

  runPrompt({ prompt, model = null, cwd = process.cwd(), env = {}, onData, onError, signal } = {}) {
    if (typeof prompt !== 'string' || prompt.length === 0) {
      return Promise.reject(new TypeError(`${this.tool}: "prompt" must be a non-empty string`));
    }

    const resolvedModel = model || this.defaultModel;
    const command = this.getCommand();
    const args = this.getArgs({ prompt, model: resolvedModel });

    return new Promise((resolve, reject) => {
      const child = startChild(command, args, {
        signal, windowsHide: true,
        cwd,
        env: { ...process.env, ...env },
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.child = child;

      let stdoutBuffer = '';
      let stderrBuffer = '';
      let accumulatedResponse = '';

      if (child.stdout) {
        child.stdout.setEncoding('utf8');
        const consume = (chunk) => {
          stdoutBuffer += chunk;
          const lines = stdoutBuffer.split(/\r?\n/);
          stdoutBuffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            if (line.startsWith('{') && line.endsWith('}')) {
              try {
                const event = JSON.parse(line);
                if (event.event === 'step_update' && event.step_update) {
                  const step = event.step_update;

                  if (step.step_type === 'tool') {
                    if (step.state === 'ACTIVE') {
                      const { name, target } = mapToolCall(step.tool_name, step.tool_info?.parameters);
                      const targetStr = target ? `(${target})` : '';
                      if (typeof onData === 'function') onData(`● ${name}${targetStr}\n`);
                    } else if (step.state === 'DONE' && step.tool_info?.output) {
                      if (typeof onData === 'function') onData(`  ${step.tool_info.output}\n`);
                    }
                  } else if (step.step_type === 'agent_response') {
                    if (step.state === 'DONE' && step.usage?.thinking_tokens) {
                      const duration = Math.round(step.duration_seconds || 0);
                      const tokens = formatTokens(step.usage.thinking_tokens);
                      if (typeof onData === 'function') onData(`▸ Thought for ${duration}s, ${tokens} tokens\n`);
                    }
                    if (step.text_delta) {
                      accumulatedResponse += step.text_delta;
                    }
                  }
                } else if (event.event === 'result' && event.result) {
                  if (event.result.response) {
                    accumulatedResponse = event.result.response;
                  }
                }
                continue;
              } catch {}
            }

            // Fallback for non-JSON lines
            accumulatedResponse += line + '\n';
            if (typeof onData === 'function') onData(line + '\n');
          }
        };
        child.stdout.on('data', consume);
        child.stdout.on('end', () => { if (stdoutBuffer) consume('\n'); });
      }

      if (child.stderr) {
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => {
          stderrBuffer += chunk;
        });
      }

      let settled = false;

      child.on('error', (err) => {
        if (this.child === child) this.child = null;
        if (settled) return;
        settled = true;
        if (typeof onError === 'function') onError(err);
        reject(new Error(`${this.tool}: failed to launch "${command}": ${err.message}`));
      });

      child.on('close', (code, exitSignal) => {
        if (signal?.aborted) return reject(signal.reason);
        if (this.child === child) this.child = null;
        if (settled) return;
        settled = true;

        if (code !== 0) {
          const combinedErr = `${stderrBuffer} ${stdoutBuffer}`.trim();
          if (/RESOURCE_EXHAUSTED|Individual quota reached/i.test(combinedErr)) {
            const resetMatch = combinedErr.match(/Resets in ([^\s.)]+)/i);
            const resetStr = resetMatch ? ` (сброс через ${resetMatch[1]})` : '';

            reject(new Error('Model quota exhausted for '+resolvedModel+resetStr+'. Select another model manually; no automatic model switch or retry was made.'));
            return;
          }
          reject(new Error(`${this.tool}: process "${command}" exited with code ${code}${exitSignal ? ` (signal ${exitSignal})` : ''}: ${combinedErr || 'no output'}`));
          return;
        }

        resolve({
          output: accumulatedResponse.trim(),
          stderr: stderrBuffer.trim(),
          exitCode: code,
          adapter: this.tool,
          model: resolvedModel,
        });
      });
    });
  }
}

export default AntigravityAdapter;


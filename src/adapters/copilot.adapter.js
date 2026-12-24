import BaseAdapter from './base.adapter.js';

const models = ["gpt-4o","claude-3.5-sonnet","o1-mini"];
export class CopilotAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({ name: 'copilot', command: 'copilot', defaultModel: models[0], ...options });
  }
  async listModels() { return [...models]; }
  getArgs({ prompt, model }) {
    const args = ['-p', prompt, '--silent'];
    if (model && model !== 'auto' && model !== 'default') args.push('--model', model);
    return args;
  }
}
export default CopilotAdapter;

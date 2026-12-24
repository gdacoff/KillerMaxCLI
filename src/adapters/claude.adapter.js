import BaseAdapter from './base.adapter.js';

const models = ["claude-3-7-sonnet","claude-3-5-sonnet","claude-3-5-haiku","claude-3-opus"];
export class ClaudeAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({ name: 'claude', command: 'claude', defaultModel: models[0], ...options });
  }
  async listModels() { return [...models]; }
  getArgs({ prompt, model }) {
    const args = ['-p', prompt];
    if (model && model !== 'auto' && model !== 'default') args.push('--model', model);
    return args;
  }
}
export default ClaudeAdapter;

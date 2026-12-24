import BaseAdapter from './base.adapter.js';

const models = ["kimi-k3.1-pro","kimi-k3-pro","kimi-k2.5"];
export class KimiAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({ name: 'kimi', command: 'kimi', defaultModel: models[0], ...options });
  }
  async listModels() { return [...models]; }
  getArgs({ prompt, model }) {
    const args = ['-p', prompt];
    if (model && model !== 'auto' && model !== 'default') args.push('-m', model);
    return args;
  }
}
export default KimiAdapter;

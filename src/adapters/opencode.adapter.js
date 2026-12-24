import BaseAdapter from './base.adapter.js';
import { fetchCatalog, assertCatalogModel } from './connectivity.js';

const models = ["opencode/deepseek-v4.1-flash-free","deepseek/deepseek-flash","deepseek/deepseek-v4-pro","opencode/longcat-2.5-free"];
export class OpencodeAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({ name: 'opencode', command: 'opencode', defaultModel: models[0], ...options });
    this.metadataRunner=options.metadataRunner;
    this.catalogPreflight=options.catalogPreflight!==false;
  }
  async listModels() { return (await fetchCatalog(this)).models; }
  run(options={}) {
    if (this.catalogPreflight && typeof options.prompt==='string' && options.prompt.length) {
      return assertCatalogModel(this,options.model || this.defaultModel,options).then(()=>super.run(options));
    }
    return super.run(options);
  }
  getArgs({ prompt, model }) {
    const args = ['run'];
    if (model && model !== 'auto' && model !== 'default') args.push('-m', model);
    args.push('--', prompt);
    return args;
  }
}
export default OpencodeAdapter;

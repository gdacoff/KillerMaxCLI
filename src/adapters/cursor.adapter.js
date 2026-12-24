import BaseAdapter from './base.adapter.js';
import {fetchCatalog} from './connectivity.js';

const models = ["auto","claude-3.7-sonnet","claude-3.5-sonnet","gpt-4o","gemini-2.0-flash"];
export class CursorAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({ name: 'cursor', command: 'agent', defaultModel: models[0], ...options });
    this.metadataRunner=options.metadataRunner;
    this.catalogPreflight=options.catalogPreflight!==false;
  }
  async listModels() { return (await fetchCatalog(this)).models; }
  getArgs({ prompt, model }) {
    const args = ['-p', prompt];
    if (model && model !== 'auto' && model !== 'default') args.push('--model', model);
    return args;
  }
}
export default CursorAdapter;

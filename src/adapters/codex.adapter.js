import BaseAdapter from './base.adapter.js';

import { fetchCatalog, assertReasoningLevel } from './connectivity.js';
import {isReasoningLevel} from './reasoning.js';
export class CodexAdapter extends BaseAdapter {
  constructor(options = {}) {
    super({ name: 'codex', command: 'codex', defaultModel: 'default', ...options });
    this.metadataRunner=options.metadataRunner;
    this.catalogRunner=options.catalogRunner;
    this.catalogPreflight=options.catalogPreflight!==false;
  }
  async listModels() { return (await fetchCatalog(this)).models; }
  run(options={}) {
    if(options.reasoningEffort)return assertReasoningLevel(this,options.model,options.reasoningEffort,{cwd:options.cwd,signal:options.signal}).then(()=>super.run(options));
    return super.run(options);
  }
  getArgs({ prompt, model, reasoningEffort }) {
    const args = ['exec', '--skip-git-repo-check'];
    if (model && model !== 'auto' && model !== 'default') args.push('-m', model);
    if(reasoningEffort){if(!isReasoningLevel(reasoningEffort))throw new TypeError('Invalid Codex reasoning effort');args.push('-c','model_reasoning_effort='+JSON.stringify(reasoningEffort));}
    args.push('--', prompt);
    return args;
  }
}
export default CodexAdapter;

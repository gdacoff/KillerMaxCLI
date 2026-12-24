import { dockWriter, graphemes } from './terminalLayout.js';
import registry from '../adapters/registry.js';
import { catalogKind, cachedModelStatus, cachedReasoning, cachedCodexAccount, assertReasoningLevel } from '../adapters/connectivity.js';

export const DEFAULT_LEAD_MODELS = ['gemini-3.8-flash-high', 'claude-sonnet-4-6'];
export const DEFAULT_CODER_MODELS = ['opencode/deepseek-v4.1-flash-free', 'deepseek/deepseek-flash'];
export const EFFORT_DESCRIPTIONS = { low: 'Quick', medium: 'Balanced', high: 'Thorough' };
export const EFFORTS = Object.keys(EFFORT_DESCRIPTIONS);
export const formatModelDisplayName = model => String(model?.name || model?.id || model || 'default')
  .split('/').pop().replace(/[-_]/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase());

export class ModelPicker {
  constructor({ config, registry: adapters = registry } = {}) {
    this.config = config;
    this.registry = adapters;
    this.modelsByRole = { lead: [], coder: [] };
    this.availabilityByRole = { lead: {}, coder: {} };
    this.isOpen = false;
  }
  async loadModels() {
    await Promise.all(['lead', 'coder'].map(async role => {
      const { tool, model } = this.config.getRole(role) || {};
      const adapter=this.registry.get(tool);
      let list;
      try { list = await adapter?.listModels(); } catch {}
      if (!list?.length) list = [];
      if(!catalogKind(adapter)&&adapter?.getCommand)list=[]; // no guessed IDs from another CLI
      this.modelsByRole[role] = [...new Set([model, ...list.map(m => m.id || m),'default'].filter(Boolean))];
      this.availabilityByRole[role]=Object.fromEntries(this.modelsByRole[role].map(id=>[id,cachedModelStatus(adapter,id)]));
    }));
  }
  async open({ role = 'lead' } = {}) {
    this.config.refresh?.();
    this.openRevision = this.config.revision;
    await this.loadModels();
    this.selectRole(role);
    this.isOpen = true;
  }
  selectRole(role) {
    this.role = role;
    this.query = '';
    this.index = 0;
    this.effort = this.config.getRole(role)?.effort || 'high';
    this.reasoningEffort=this.config.getRole(role)?.reasoningEffort||"default";
  }
  close() { this.isOpen = false; }
  toggleRole() { this.selectRole(this.role === 'lead' ? 'coder' : 'lead'); }
  get matches() { return this.modelsByRole[this.role].filter(m => m.toLowerCase().includes(this.query.toLowerCase())); }
  next() { const before=this.matches[this.index];this.index = (this.index + 1) % (this.matches.length || 1);this.resetOnModelChange(before); }
  prev() { const before=this.matches[this.index];this.index = this.index ? this.index - 1 : Math.max(0, this.matches.length - 1);this.resetOnModelChange(before); }
  resetOnModelChange(before){if(this.nativeReasoning&&before!==this.matches[this.index])this.reasoningEffort="default";}
  get nativeReasoning(){return this.config.getRole(this.role)?.tool==="codex";}
  get reasoningLevels(){return ["default",...(cachedReasoning(this.registry.get("codex"),this.matches[this.index])?.levels||[])];}
  get selectedReasoning(){return this.reasoningEffort||"default";}
  moveEffort(delta) { if(this.nativeReasoning){const a=this.reasoningLevels;const i=a.indexOf(this.selectedReasoning);this.reasoningEffort=i<0?"default":a[(i+delta+a.length)%a.length];return;}this.effort = EFFORTS[(EFFORTS.indexOf(this.effort) + delta + EFFORTS.length) % EFFORTS.length]; }
  nextEffort() { this.moveEffort(1); }
  prevEffort() { this.moveEffort(-1); }
  typeChar(c) { const before=this.matches[this.index];this.query += c.replace(/[\x00-\x1f]/g, ''); this.index = 0;this.resetOnModelChange(before); }
  backspace() { const before=this.matches[this.index];this.query = graphemes(this.query).slice(0,-1).join(''); this.index = 0;this.resetOnModelChange(before); }
  async applySelection(config = this.config) {
    const model = this.matches[this.index];
    if (!model || this.availabilityByRole[this.role]?.[model]==='missing') return null;
    const role = this.role;
    const { tool } = config.getRole(role);
    if(this.nativeReasoning&&this.selectedReasoning!=="default")await assertReasoningLevel(this.registry.get("codex"),model,this.selectedReasoning);
    if (config.transaction) {
      config.transaction(() => {
        config.setRole(role, tool, model);
        if(this.nativeReasoning)config.setReasoningEffort(role,this.selectedReasoning);else config.findRoleRef(role).effort = this.effort;
      }, this.openRevision);
    } else await config.setRole(role, tool, model);
    return { role, tool, model, effort: this.nativeReasoning?this.selectedReasoning:this.effort };
  }
  render({ rows = 24, cols = 80 } = {}) {
    const count = Math.max(1, Math.min(9, rows - (this.nativeReasoning?5:4)));
    const offset = Math.max(0, this.index - count + 1);
    const lines = [this.role + ' / ' + this.query + (this.nativeReasoning?'  | Reasoning: '+this.selectedReasoning+(this.reasoningLevels.includes(this.selectedReasoning)?'':' (not allowed/unverified)'):'  | Prompt detail: '+this.effort)];
    if(this.nativeReasoning){const a=cachedCodexAccount(this.registry.get('codex'));lines.push('Plan: '+(a.type==='chatgpt'?a.plan:a.type)+(cachedReasoning(this.registry.get('codex'),this.matches[this.index])?.blocked?.ultra?' | Ultra unavailable/unverified':''));}
    const matches = this.matches;
    for (let i = offset; i < offset + count; i++) {
      lines.push(matches[i] ? (i === this.index ? '› ' : '  ') + matches[i] + (this.availabilityByRole[this.role]?.[matches[i]]==='missing'?' [not listed]':'') : '');
    }
    lines.push(cols<65 ? 'Tab role | Arrows | Enter | Esc' : 'Tab role / Up-Down model / Left-Right level / Enter select / Esc close');
    this.lastTopRow = Math.max(1, rows - lines.length);
    const write = dockWriter(rows,cols);
    lines.forEach((line,i)=>write('\x1b['+(this.lastTopRow+i)+';1H\x1b[2K'+line));
  }
}

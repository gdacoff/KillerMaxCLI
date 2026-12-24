import { clipLine } from './terminalLayout.js';
class Step {
  constructor(type, title) {
    this.type = type;
    this.title = title;
    this.details = [];
  }
  render(expanded, cols = 80) {
    const heading = expanded ? this.title : clipLine(this.title,cols,{color:false});
    return expanded ? [heading, ...this.details].join('\n') : heading;
  }
}

export class StepFormatter {
  constructor() { this.clear(); }
  clear() {
    this.steps = [];
    this.buffer = '';
    this.isExpanded = false;
  }
  feed(chunk) {
    const lines = (this.buffer + chunk).split(/\r?\n/);
    this.buffer = lines.pop();
    const added = [];
    for (const raw of lines) {
      const line = raw.replace(/\x1b\[[0-9;]*m/g, '');
      const type = /^▸|^Thought for /.test(line) ? 'thought' : /^●|^Tool:/.test(line) ? 'tool' : null;
      if (type) {
        const step = new Step(type, line);
        this.steps.push(step);
        added.push(step);
      } else if (line.trim() && this.steps.length) {
        this.steps.at(-1).details.push(line);
      }
    }
    return added;
  }
  flush() { return this.buffer ? this.feed('\n') : []; }
  hasDetails() { return this.steps.some(step => step.details.length > 0); }
  toggleExpand() { return this.isExpanded = !this.isExpanded; }
  renderAll(cols) { return this.steps.map(step => step.render(this.isExpanded, cols)).join('\n'); }
}

import { dockWriter, inputViewport } from './terminalLayout.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paint, DIM, ACCENT, BOLD, RESET } from './ui.js';

export const COMMANDS = [
  {
    name: '/coder',
    args: '<message>',
    description: 'Direct dialogue with Coder (alias /c): chat, ask questions, or code',
  },
  {
    name: '/lead',
    args: '<message>',
    description: 'Direct dialogue with Lead Architect (alias /l): plan, chat, or design',
  },
  {
    name: '/target',
    args: '[lead|coder|team]',
    description: 'Switch default active chat partner (lead, coder, or team)',
  },
  {
    name: '/team',
    args: '<task>',
    description: 'Run full agent team: Lead Architect plans -> Coder implements',
  },
  {
    name: '/deepwork',
    args: '<duration> [budget] <task>',
    description: 'Autonomous perfection loop with time and budget limits (e.g. /deepwork 30m 2.00)',
  },
  {
    name: '/durer',
    args: '',
    description: 'Albrecht Dürer Renaissance session archives (/dr, /durer, /sessions)',
  },
  {
    name: '/dr',
    args: '',
    description: 'Alias for /durer: Albrecht Dürer session archives',
  },
  {
    name: '/stop',
    args: '',
    description: 'Stop the running task in this shared session',
  },
  {
    name: '/sync',
    args: '',
    description: 'Refresh shared history and settings from Desktop / another MAX window',
  },
  {
    name: '/open',
    args: '<id>',
    description: 'Restore and display conversation history by ID',
  },
  {
    name: '/connections',
    args: '',
    description: 'Check real CLI account and model metadata without inference',
  },
  {
    name: '/connect',
    args: '',
    description: 'Show provider sign-in commands and configure both CLI engines',
  },
  {
    name: '/setup',
    args: '',
    description: 'Interactive TUI window: configure roles, assign CLI engines, models and ensemble',
  },
  {
    name: '/roles',
    args: '',
    description: 'Interactive TUI window to assign CLI engines and models to roles',
  },
  {
    name: '/ensemble',
    args: '[run|set|add|budget|mode]',
    description: 'Run or configure multi-CLI parallel ensemble (2-3 standard, 4-5 experimental)',
  },
  {
    name: '/role',
    args: '[set|add]',
    description: 'List roles, or configure tool/model/prompt for a role',
  },
  {
    name: '/prompt',
    args: '[get|set]',
    description: 'View or update custom system prompt for a role',
  },
  {
    name: '/models',
    args: '',
    description: 'List real live models reported by agy and opencode',
  },
  {
    name: '/skills',
    args: '',
    description: 'List and inspect available universal skills',
  },
  {
    name: '/plugins',
    args: '',
    description: 'List and inspect installed universal plugins',
  },
  {
    name: '/usage',
    args: '',
    description: 'Inspect live model quotas, 5-hour/weekly limits and API balances',
  },
  {
    name: '/quota',
    args: '',
    description: 'Alias for /usage (Models & Quotas)',
  },
  {
    name: '/status',
    args: '',
    description: 'Binary status and current agent configuration',
  },
  {
    name: '/browse',
    args: '<url>',
    description: 'Fetch and view web page in clean Markdown via stealth Camoufox',
  },
  {
    name: '/docs',
    args: '<query>',
    description: 'Search and read live API documentation via stealth Camoufox',
  },
  {
    name: '/search',
    args: '<query>',
    description: 'Stealth web search without anti-bot blocks',
  },
  {
    name: '/checkpoint',
    args: '[label]',
    description: 'Create an instant snapshot of the working tree (alias /cp)',
  },
  {
    name: '/cp',
    args: '[label]',
    description: 'Alias for /checkpoint: create working tree snapshot',
  },
  {
    name: '/undo',
    args: '[id]',
    description: 'Instantly revert working tree to last (or specified) checkpoint',
  },
  {
    name: '/diff',
    args: '[id]',
    description: 'View colorized diff between current files and checkpoint',
  },
  {
    name: '/checkpoints',
    args: '',
    description: 'List saved working tree snapshots and rollbacks',
  },
  {
    name: '/browser',
    args: '[fetch|status]',
    description: 'Check Camoufox stealth browser status or fetch browser binary',
  },
  {
    name: '/help',
    args: '',
    description: 'Show reference manual and usage instructions',
  },
  {
    name: '/clear',
    args: '',
    description: 'Clear the screen and redraw the banner',
  },
  {
    name: '/exit',
    args: '',
    description: 'Leave the REPL session',
  },
];

export function getHistoryFile() {
  return path.join(os.homedir(), '.killermax', 'history');
}

export function loadHistory(limit = 500) {
  try {
    const file = getHistoryFile();
    if (!fs.existsSync(file)) return [];
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
    // rl.history expects most recent command at index 0
    return lines.slice(-limit).reverse();
  } catch {
    return [];
  }
}

export function appendHistory(entry) {
  const line = String(entry ?? '').trim();
  if (!line) return;
  try {
    const file = getHistoryFile();
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.appendFileSync(file, `${line}\n`, 'utf8');
  } catch {}
}

export class CommandMenu {
  constructor(commands = COMMANDS) {
    this.commands = [...commands];
    this.isOpen = false;
    this.filter = '';
    this.selectedIndex = 0;
    this.matches = [];
    this.lastRenderedRows = 0;
    this.lastTopRow = 0;
  }

  registerCommand(cmd) {
    if (!cmd || typeof cmd.name !== 'string') return;
    const existingIndex = this.commands.findIndex((c) => c.name === cmd.name);
    if (existingIndex >= 0) {
      this.commands[existingIndex] = cmd;
    } else {
      this.commands.push(cmd);
    }
    if (this.isOpen) {
      this.setFilter(this.filter);
    }
  }

  setDynamicCommands(pluginCommands = []) {
    const baseNames = new Set(COMMANDS.map((c) => c.name));
    this.commands = [...COMMANDS];
    for (const cmd of pluginCommands) {
      if (!baseNames.has(cmd.name)) {
        this.commands.push(cmd);
      }
    }
    if (this.isOpen) {
      this.setFilter(this.filter);
    }
  }

  getMatches(query = '') {
    const q = String(query ?? '').trim().toLowerCase();
    if (!q || q === '/') {
      return [...this.commands];
    }
    return this.commands.filter(
      (c) => c.name.toLowerCase().startsWith(q) || c.name.toLowerCase().includes(q)
    );
  }

  open(filter = '/') {
    this.isOpen = true;
    this.setFilter(filter);
  }

  close() {
    this.isOpen = false;
    this.filter = '';
    this.selectedIndex = 0;
    this.matches = [];
  }

  setFilter(filter = '') {
    this.filter = String(filter ?? '').trim();
    this.matches = this.getMatches(this.filter);
    if (this.selectedIndex >= this.matches.length) {
      this.selectedIndex = Math.max(0, this.matches.length - 1);
    }
  }

  next() {
    if (!this.matches.length) return;
    this.selectedIndex = (this.selectedIndex + 1) % this.matches.length;
  }

  prev() {
    if (!this.matches.length) return;
    this.selectedIndex = (this.selectedIndex - 1 + this.matches.length) % this.matches.length;
  }

  getSelected() {
    if (!this.matches.length) return null;
    return this.matches[this.selectedIndex] ?? null;
  }

  calculateHeight(terminalRows = 24) {
    if (!this.isOpen) return 0;
    const slots = Math.max(1, Math.min(5, terminalRows - 5));
    return 3 + slots + 2;
  }

  render({ rows, cols, footerRight = '', rlPrompt = '❯ ', rlLine = '', rlCursor = rlLine.length, cursorCol = 3, sep = '' }) {
    if (!this.isOpen) return;
    const write = dockWriter(rows,cols);

    // Use a fixed slot count (e.g. 5) so the prompt row never jumps or duplicates as matches change
    const slots = Math.max(1, Math.min(5, rows - 5));
    const totalHeight = 3 + slots + 2;
    const topRow = Math.max(1, rows - totalHeight + 1);

    // If previous top was higher, clear the delta rows
    if (this.lastTopRow && this.lastTopRow < topRow) {
      for (let r = this.lastTopRow; r < topRow; r += 1) {
        write(`\x1b[${r};1H\x1b[2K`);
      }
    }

    this.lastRenderedRows = totalHeight;
    this.lastTopRow = topRow;

    // Window scroll offset for list navigation
    let startIndex = 0;
    if (this.selectedIndex >= slots) {
      startIndex = this.selectedIndex - slots + 1;
    }
    const visibleItems = this.matches.slice(startIndex, startIndex + slots);

    write('\x1b7'); // Save cursor

    // 1. Top separator of input box
    write(`\x1b[${topRow};1H\x1b[2K${sep}`);

    const input = inputViewport(rlPrompt,rlLine,rlCursor,cols);
    // 2. Input line
    write(`\x1b[${topRow + 1};1H\x1b[2K${input.text}`);

    // 3. Middle separator below input line
    write(`\x1b[${topRow + 2};1H\x1b[2K${sep}`);

    // 4. Command rows (fixed slots count)
    const cmdColWidth = 14;
    for (let i = 0; i < slots; i += 1) {
      const itemRow = topRow + 3 + i;
      const item = visibleItems[i];
      if (!item) {
        write(`\x1b[${itemRow};1H\x1b[2K`);
        continue;
      }
      const actualIndex = startIndex + i;
      const isSelected = actualIndex === this.selectedIndex;

      const prefix = isSelected ? paint(ACCENT, '> ') : '  ';
      const name = isSelected ? paint(BOLD, item.name) : item.name;
      const args = item.args ? ` ${item.args}` : '';
      const nameWithArgs = `${name}${args}`;
      const plainLength = item.name.length + (item.args ? item.args.length + 1 : 0);
      const padding = ' '.repeat(Math.max(1, cmdColWidth - plainLength));
      const desc = item.description ? paint(DIM, item.description) : '';

      const content = `${prefix}${nameWithArgs}${padding}${desc}`;
      write(`\x1b[${itemRow};1H\x1b[2K${content}`);
    }

    // 5. Navigation hints row
    const navRow = topRow + 3 + slots;
    const navText = paint(DIM, cols < 55 ? 'Up/Down | Enter | Tab | Esc' : '  \u2191/\u2193 Navigate / Enter select / Tab complete / Esc close');
    write(`\x1b[${navRow};1H\x1b[2K${navText}`);

    // 6. Bottom footer row
    const footerRow = rows;
    const escText = paint(DIM, 'esc to cancel');
    const footerLeftLength = 13; // 'esc to cancel'.length
    const footerGap = footerRight
      ? Math.max(1, cols - footerLeftLength - footerRight.replace(/\x1b\[[0-9;]*m/g, '').length) - 1
      : 0;
    const footer = footerRight ? `${escText}${' '.repeat(footerGap)}${footerRight}` : escText;
    write(`\x1b[${footerRow};1H\x1b[2K${footer}`);

    // Restore cursor strictly to the input cell on topRow + 1
    write(`\x1b[${topRow + 1};${input.cursorCol}H`);
    write('\x1b8');
  }
}

export default CommandMenu;

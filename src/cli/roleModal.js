import { dockWriter } from './terminalLayout.js';
import { paint, ACCENT, BOLD, DIM, RESET } from './ui.js';
import defaultRegistry from '../adapters/registry.js';
import { catalogKind } from '../adapters/connectivity.js';
import { formatModelDisplayName } from './modelPicker.js';

export const ALL_TOOLS = ['agy', 'opencode', 'claude', 'cursor', 'codex', 'copilot', 'kimi'];

export const TOOL_NAMES = {
  agy: 'Antigravity CLI (Google/Anthropic)',
  opencode: 'OpenCode CLI (Community Open Pool)',
  claude: 'Claude Code CLI (Anthropic)',
  cursor: 'Cursor Agent CLI (Cursor AI)',
  codex: 'OpenAI Codex CLI (OpenAI)',
  copilot: 'GitHub Copilot CLI (GitHub)',
  kimi: 'Moonshot Kimi Code (Moonshot AI)',
  deepseek: 'DeepSeek Runner (Autonomous API)',
};

export const DEFAULT_TOOL_MODELS = {
  agy: ['gemini-3.8-flash-high', 'claude-sonnet-4-6', 'claude-opus-4-6-thinking', 'gpt-oss-120b-medium'],
  opencode: ['opencode/deepseek-v4.1-flash-free', 'deepseek/deepseek-flash', 'deepseek/deepseek-v4-pro', 'opencode/longcat-2.5-free'],
  claude: ['claude-3-7-sonnet', 'claude-3-5-sonnet', 'claude-3-5-haiku', 'claude-3-opus'],
  cursor: ['default'],
  codex: ['default'],
  copilot: ['gpt-4o', 'claude-3.5-sonnet', 'o1-mini'],
  kimi: ['kimi-k3.1-pro', 'kimi-k3-pro', 'kimi-k2.5'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-v4.1-flash', 'deepseek-v4.1-pro'],
};

export const COMMON_ROLES = [
  'lead',
  'coder',
  'reviewer',
  'qa',
  'architect',
  'security',
  'frontend',
  'tester',
];

export class RoleModal {
  constructor({ registry = defaultRegistry, config = null } = {}) {
    this.registry = registry;
    this.config = config;
    this.isOpen = false;
    this.activeTab = 'roles'; // 'roles' | 'ensemble' | 'budget'
    this.selectedIndex = 0;
    this.focusField = 'tool'; // 'tool' | 'model' | 'role'
    this.scrollOffset = 0;
    this.lastTopRow = 0;

    this.roles = [];
    this.ensembleMembers = [];
    this.budget = { maxUsd: 0.10, maxTokens: 50000, enforceBudget: true };
    this.toolModels = { ...DEFAULT_TOOL_MODELS };
    this.statusMessage = '';
    this.statusTimer = null;
  }

  async loadData() {
    // 1. Load roles from config
    const rawRoles = this.config?.listRoles?.() || [
      { name: 'lead', tool: 'antigravity', model: 'gemini-3.8-flash-high', prompt: 'Lead Architect', custom: false },
      { name: 'coder', tool: 'opencode', model: 'opencode/deepseek-v4.1-flash-free', prompt: 'Autonomous Coder', custom: false },
    ];
    this.roles = rawRoles.map((r) => ({
      name: r.name,
      tool: r.tool === 'antigravity' ? 'agy' : r.tool || 'agy',
      model: r.model || 'default',
      prompt: r.prompt || '',
      custom: Boolean(r.custom),
    }));

    // 2. Load ensemble
    const ens = this.config?.getEnsemble?.() || {
      mode: 'parallel',
      budget: { maxUsd: 0.10, maxTokens: 50000, enforceBudget: true },
      members: [
        { id: 'lead', role: 'lead', tool: 'agy', model: 'gemini-3.8-flash-high', prompt: 'Lead Architect' },
        { id: 'coder', role: 'coder', tool: 'opencode', model: 'opencode/deepseek-v4.1-flash-free', prompt: 'Autonomous Coder' },
        { id: 'reviewer', role: 'reviewer', tool: 'claude', model: 'claude-3-7-sonnet', prompt: 'Code Reviewer' },
      ],
    };

    this.ensembleMembers = (ens.members || []).map((m) => ({ ...m }));
    this.budget = { ...ens.budget };

    // 3. Populate dynamic models from registry adapters
    if (this.registry) {
      for (const t of ALL_TOOLS) {
        const adapter = this.registry.get(t);
        if (adapter && typeof adapter.listModels === 'function') {
          try {
            const list = await adapter.listModels();
            if (Array.isArray(list) && list.length > 0) {
              this.toolModels[t] = list;
            } else if (catalogKind(adapter)) this.toolModels[t]=['default'];
          } catch { if(catalogKind(adapter)) this.toolModels[t]=['default']; }
        }
      }
    }
  }

  async open({ tab = 'roles' } = {}) {
    this.isOpen = true;
    this.activeTab = tab;
    this.selectedIndex = 0;
    this.focusField = 'tool';
    this.statusMessage = '';
    this.config?.refresh?.();
    this.openRevision = this.config?.revision;
    await this.loadData();
  }

  close() {
    this.isOpen = false;
    this.statusMessage = '';
    clearTimeout(this.statusTimer);
  }

  flashStatus(msg) {
    this.statusMessage = msg;
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
      this.statusMessage = '';
    }, 3000);
    this.statusTimer.unref?.();
  }

  nextTab() {
    const tabs = ['roles', 'ensemble', 'budget'];
    const idx = tabs.indexOf(this.activeTab);
    this.activeTab = tabs[(idx + 1) % tabs.length];
    this.selectedIndex = 0;
    this.focusField = 'tool';
  }

  prevTab() {
    const tabs = ['roles', 'ensemble', 'budget'];
    const idx = tabs.indexOf(this.activeTab);
    this.activeTab = tabs[(idx - 1 + tabs.length) % tabs.length];
    this.selectedIndex = 0;
    this.focusField = 'tool';
  }

  getItemCount() {
    if (this.activeTab === 'roles') return this.roles.length + 1; // +1 for [Add Custom Role]
    if (this.activeTab === 'ensemble') return ALL_TOOLS.length;
    if (this.activeTab === 'budget') return 3; // maxUsd, maxTokens, enforceBudget
    return 0;
  }

  up() {
    const count = this.getItemCount();
    if (!count) return;
    this.selectedIndex = (this.selectedIndex - 1 + count) % count;
  }

  down() {
    const count = this.getItemCount();
    if (!count) return;
    this.selectedIndex = (this.selectedIndex + 1) % count;
  }

  cycleTool(item, direction = 1) {
    const currentTool = (item.tool || 'agy').toLowerCase();
    const currentIdx = ALL_TOOLS.indexOf(currentTool);
    const nextIdx = (currentIdx + direction + ALL_TOOLS.length) % ALL_TOOLS.length;
    const nextTool = ALL_TOOLS[nextIdx];
    item.tool = nextTool;

    // Reset model to first available model of this tool
    const availableModels = this.toolModels[nextTool] || ['default'];
    item.model = 'default';
    if (!availableModels.includes('default')) this.toolModels[nextTool] = ['default', ...availableModels];
    delete item.reasoningEffort;
  }

  cycleModel(item, direction = 1) {
    const currentTool = (item.tool || 'agy').toLowerCase();
    const availableModels = this.toolModels[currentTool] || ['default'];
    const currentIdx = availableModels.indexOf(item.model);
    const nextIdx = (currentIdx + direction + availableModels.length) % availableModels.length;
    if (item.model !== availableModels[nextIdx]) delete item.reasoningEffort;
    item.model = availableModels[nextIdx];
  }

  left() {
    if (this.activeTab === 'roles') {
      if (this.selectedIndex < this.roles.length) {
        const role = this.roles[this.selectedIndex];
        if (this.focusField === 'tool') {
          this.cycleTool(role, -1);
        } else if (this.focusField === 'model') {
          this.cycleModel(role, -1);
        }
      }
    } else if (this.activeTab === 'ensemble') {
      const tool = ALL_TOOLS[this.selectedIndex];
      const existing = this.ensembleMembers.find((m) => m.tool.toLowerCase() === tool.toLowerCase());
      if (existing) {
        if (this.focusField === 'model') {
          this.cycleModel(existing, -1);
        } else {
          // cycle role
          const roleIdx = COMMON_ROLES.indexOf(existing.role);
          const nextRoleIdx = (roleIdx - 1 + COMMON_ROLES.length) % COMMON_ROLES.length;
          existing.role = COMMON_ROLES[nextRoleIdx];
        }
      }
    } else if (this.activeTab === 'budget') {
      if (this.selectedIndex === 0) {
        this.budget.maxUsd = Math.max(0.01, Number((this.budget.maxUsd - 0.02).toFixed(2)));
      } else if (this.selectedIndex === 1) {
        this.budget.maxTokens = Math.max(1000, this.budget.maxTokens - 5000);
      } else if (this.selectedIndex === 2) {
        this.budget.enforceBudget = !this.budget.enforceBudget;
      }
    }
  }

  right() {
    if (this.activeTab === 'roles') {
      if (this.selectedIndex < this.roles.length) {
        const role = this.roles[this.selectedIndex];
        if (this.focusField === 'tool') {
          this.cycleTool(role, 1);
        } else if (this.focusField === 'model') {
          this.cycleModel(role, 1);
        }
      }
    } else if (this.activeTab === 'ensemble') {
      const tool = ALL_TOOLS[this.selectedIndex];
      const existing = this.ensembleMembers.find((m) => m.tool.toLowerCase() === tool.toLowerCase());
      if (existing) {
        if (this.focusField === 'model') {
          this.cycleModel(existing, 1);
        } else {
          // cycle role
          const roleIdx = COMMON_ROLES.indexOf(existing.role);
          const nextRoleIdx = (roleIdx + 1) % COMMON_ROLES.length;
          existing.role = COMMON_ROLES[nextRoleIdx];
        }
      }
    } else if (this.activeTab === 'budget') {
      if (this.selectedIndex === 0) {
        this.budget.maxUsd = Number((this.budget.maxUsd + 0.02).toFixed(2));
      } else if (this.selectedIndex === 1) {
        this.budget.maxTokens = this.budget.maxTokens + 5000;
      } else if (this.selectedIndex === 2) {
        this.budget.enforceBudget = !this.budget.enforceBudget;
      }
    }
  }

  toggleFocusField() {
    this.focusField = this.focusField === 'tool' ? 'model' : 'tool';
  }

  toggleEnsembleEngine() {
    if (this.activeTab !== 'ensemble') return;
    const tool = ALL_TOOLS[this.selectedIndex];
    const existingIndex = this.ensembleMembers.findIndex((m) => m.tool.toLowerCase() === tool.toLowerCase());

    if (existingIndex !== -1) {
      if (this.ensembleMembers.length <= 2) {
        this.flashStatus('✖ Ensemble requires at least 2 CLI tools');
        return;
      }
      this.ensembleMembers.splice(existingIndex, 1);
      this.flashStatus(`Removed ${tool} from ensemble`);
    } else {
      if (this.ensembleMembers.length >= 5) {
        this.flashStatus('✖ Ensemble allows maximum 5 CLI engines');
        return;
      }
      const defaultRole = `worker-${this.ensembleMembers.length + 1}`;
      this.ensembleMembers.push({
        id: `${tool}-${Date.now().toString().slice(-4)}`,
        role: defaultRole,
        tool,
        model: 'default',
        prompt: `You are ${defaultRole.toUpperCase()} in the ensemble.`,
      });
      if (this.ensembleMembers.length >= 4) {
        this.flashStatus(`⚠ [EXPERIMENTAL ENSEMBLE: ${this.ensembleMembers.length} engines active]`);
      } else {
        this.flashStatus(`Added ${tool} to ensemble`);
      }
    }
  }

  async saveAll() {
    if (!this.config) return false;

    try {
      if (typeof this.config.transaction === 'function') {
        this.config.transaction(() => {
          for (const role of this.roles) {
            const previous=this.config.getRole(role.name);this.config.setRole(role.name,role.tool,role.model);
            if(previous?.tool!==role.tool||previous?.model!==role.model){const member=this.ensembleMembers.find(m=>m.id===role.name&&m.role===role.name);if(member){member.tool=role.tool;member.model=role.model;delete member.reasoningEffort;}}
          }
          this.config.setEnsembleMembers(this.ensembleMembers);
          this.config.setEnsembleBudget(this.budget);
        },this.openRevision);
        this.openRevision=this.config.revision;
      } else {
      // 1. Save standard roles
      for (const r of this.roles) {
        if (typeof this.config.setRole === 'function') {
          await this.config.setRole(r.name, r.tool, r.model);
        }
      }

      // 2. Save ensemble
      if (this.ensembleMembers.length >= 2 && this.ensembleMembers.length <= 5) {
        if (typeof this.config.setEnsembleMembers === 'function') {
          await this.config.setEnsembleMembers(this.ensembleMembers);
        }
      }

      // 3. Save budget
      if (typeof this.config.setEnsembleBudget === 'function') {
        await this.config.setEnsembleBudget(this.budget);
      }

      }
      this.flashStatus('✔ Configuration saved successfully!');
      return true;
    } catch (err) {
      this.flashStatus(`✖ Save failed: ${err.message}`);
      return false;
    }
  }

  render({ rows, cols, sep = '', footerRight = '' }) {
    if (!this.isOpen) return;
    const write = dockWriter(rows,cols);

    const visibleHeight = Math.max(8, Math.min(rows, 26));
    const topRow = Math.max(1, rows - visibleHeight + 1);

    if (this.lastTopRow && this.lastTopRow < topRow) {
      for (let r = this.lastTopRow; r < topRow; r += 1) {
        write(`\x1b[${r};1H\x1b[2K`);
      }
    }
    this.lastTopRow = topRow;

    write('\x1b7'); // Save cursor

    // 1. Top separator
    write(`\x1b[${topRow};1H\x1b[2K${sep}`);

    // 2. Tabs Bar
    const tRoles = this.activeTab === 'roles' ? `\x1b[1;36m[ 1. Roles & CLI Engines ]\x1b[0m` : `\x1b[90m  1. Roles & CLI Engines  \x1b[0m`;
    const tEns = this.activeTab === 'ensemble' ? `\x1b[1;32m[ 2. Multi-CLI Ensemble (${this.ensembleMembers.length}) ]\x1b[0m` : `\x1b[90m  2. Multi-CLI Ensemble  \x1b[0m`;
    const tBud = this.activeTab === 'budget' ? `\x1b[1;33m[ 3. Budget Guard ]\x1b[0m` : `\x1b[90m  3. Budget Guard  \x1b[0m`;
    const shortTabLine = " Setup | "+this.activeTab+" (Tab: next)";
    const largeTabLine = `  ${tRoles}   ${tEns}   ${tBud}    \x1b[90m(Tab to switch tab)\x1b[0m`;
    write(`\x1b[${topRow + 1};1H\x1b[2K${cols < 95 ? shortTabLine : largeTabLine}`);

    // 3. Subheader or Status
    const subheaderRow = topRow + 2;
    if (this.statusMessage) {
      write(`\x1b[${subheaderRow};1H\x1b[2K  \x1b[33m${this.statusMessage}\x1b[0m`);
    } else if (this.activeTab === 'roles') {
      const fieldHint = this.focusField === 'tool' ? 'editing TOOL (press F to edit MODEL)' : 'editing MODEL (press F to edit TOOL)';
      write(`\x1b[${subheaderRow};1H\x1b[2K  \x1b[90mAssign CLI engine and model to each role. Currently ${fieldHint}\x1b[0m`);
    } else if (this.activeTab === 'ensemble') {
      const isExp = this.ensembleMembers.length >= 4;
      const countTag = isExp
        ? `\x1b[33m⚠ [EXPERIMENTAL ENSEMBLE: ${this.ensembleMembers.length}/5 active engines]\x1b[0m`
        : `\x1b[32m● [Standard Mode: ${this.ensembleMembers.length}/5 active engines]\x1b[0m`;
      write(`\x1b[${subheaderRow};1H\x1b[2K  ${countTag} \x1b[90m(Space: toggle engine · ←/→: cycle role/model)\x1b[0m`);
    } else if (this.activeTab === 'budget') {
      write(`\x1b[${subheaderRow};1H\x1b[2K  \x1b[90mSet maximum allowed token & dollar spend limits for autonomous execution.\x1b[0m`);
    }

    write(`\x1b[${topRow + 3};1H\x1b[2K  \x1b[38;2;75;85;99m${'─'.repeat(Math.max(0, cols - 4))}\x1b[0m`);

    // 4. Content Area
    const contentStart = topRow + 4;
    const maxLines = Math.max(1,visibleHeight - 7);
    const offset = Math.max(0,this.selectedIndex-maxLines+1);

    if (this.activeTab === 'roles') {
      for (let i = 0; i < maxLines; i++) {
        const lineRow = contentStart + i;
        if (i + offset < this.roles.length) {
          const r = this.roles[i+offset];
          const isSelected = i+offset === this.selectedIndex;
          const marker = isSelected ? `\x1b[36m❯\x1b[0m` : ' ';
          const roleLabel = isSelected ? `\x1b[1m${r.name.padEnd(10)}\x1b[0m` : r.name.padEnd(10);

          const toolBox = this.focusField === 'tool' && isSelected
            ? `\x1b[36m[< ${r.tool.toUpperCase()} >]\x1b[0m`
            : `\x1b[90m[ ${r.tool.toUpperCase()} ]\x1b[0m`;

          const modelName = formatModelDisplayName(r.model);
          const modelBox = this.focusField === 'model' && isSelected
            ? `\x1b[32m[< ${modelName} >]\x1b[0m`
            : `\x1b[90m[ ${modelName} ]\x1b[0m`;

          write(`\x1b[${lineRow};1H\x1b[2K   ${marker} Role: ${roleLabel}  CLI: ${toolBox.padEnd(20)} Model: ${modelBox}`);
        } else if (i+offset === this.roles.length) {
          const isSelected = i+offset === this.selectedIndex;
          const marker = isSelected ? `\x1b[36m❯\x1b[0m` : ' ';
          write(`\x1b[${lineRow};1H\x1b[2K   ${marker} \x1b[90m+ Add Custom Role (/role add <name> <tool> <model> <prompt>)\x1b[0m`);
        } else {
          write(`\x1b[${lineRow};1H\x1b[2K`);
        }
      }
    } else if (this.activeTab === 'ensemble') {
      for (let i = 0; i < maxLines; i++) {
        const lineRow = contentStart + i;
        if (i+offset < ALL_TOOLS.length) {
          const tool = ALL_TOOLS[i+offset];
          const isSelected = i+offset === this.selectedIndex;
          const marker = isSelected ? `\x1b[32m❯\x1b[0m` : ' ';
          const activeMember = this.ensembleMembers.find((m) => m.tool.toLowerCase() === tool.toLowerCase());
          const isChecked = Boolean(activeMember);
          const checkIcon = isChecked ? `\x1b[32m[✓]\x1b[0m` : `\x1b[90m[ ]\x1b[0m`;

          const toolName = isSelected ? `\x1b[1m${tool.toUpperCase().padEnd(10)}\x1b[0m` : tool.toUpperCase().padEnd(10);
          const desc = TOOL_NAMES[tool] || '';

          let memberDetails = '';
          if (activeMember) {
            const roleTag = `\x1b[36mrole: ${activeMember.role}\x1b[0m`;
            const modelTag = `\x1b[32mmodel: ${formatModelDisplayName(activeMember.model)}\x1b[0m`;
            memberDetails = ` → ${roleTag} | ${modelTag}`;
          } else {
            memberDetails = ` \x1b[90m(${desc})\x1b[0m`;
          }

          write(`\x1b[${lineRow};1H\x1b[2K   ${marker} ${checkIcon} ${toolName}${memberDetails}`);
        } else {
          write(`\x1b[${lineRow};1H\x1b[2K`);
        }
      }
    } else if (this.activeTab === 'budget') {
      const bRows = [
        { label: 'Max Spend Ceiling (USD)', value: `$${this.budget.maxUsd.toFixed(2)} USD`, desc: 'Hard dollar limit per task/session' },
        { label: 'Max Token Limit', value: `${this.budget.maxTokens.toLocaleString()} tokens`, desc: 'Max cumulative tokens before abort' },
        { label: 'Hard Enforcement', value: this.budget.enforceBudget ? '\x1b[32m[ON] Active Cutoff\x1b[0m' : '\x1b[33m[OFF] Permissive\x1b[0m', desc: 'Automatically abort when threshold breached' },
      ];

      for (let i = 0; i < maxLines; i++) {
        const lineRow = contentStart + i;
        if (i+offset < bRows.length) {
          const r = bRows[i+offset];
          const isSelected = i+offset === this.selectedIndex;
          const marker = isSelected ? `\x1b[33m❯\x1b[0m` : ' ';
          const label = isSelected ? `\x1b[1m${r.label.padEnd(28)}\x1b[0m` : r.label.padEnd(28);
          const valBox = isSelected ? `\x1b[33m[< ${r.value} >]\x1b[0m` : `\x1b[90m[ ${r.value} ]\x1b[0m`;
          write(`\x1b[${lineRow};1H\x1b[2K   ${marker} ${label} ${valBox.padEnd(30)} \x1b[90m${r.desc}\x1b[0m`);
        } else {
          write(`\x1b[${lineRow};1H\x1b[2K`);
        }
      }
    }

    // 5. Help / Navigation shortcuts bar
    const shortcutsRow = rows - 2;
    const shortcuts = paint(
      DIM,
      cols < 85 ? 'Tab | Arrows change | F field | Enter save | Esc' : 'Tab switch / Up-Down select / Left-Right change / Space toggle / F field / Enter save / Esc close'
    );
    write(`\x1b[${shortcutsRow};1H\x1b[2K  ${shortcuts}`);

    // 6. Dock footer
    const footerRow = rows;
    const escText = paint(DIM, 'esc to close and discard');
    write(`\x1b[${footerRow};1H\x1b[2K  ${escText}`);

    // Hide cursor during navigation
    write(`\x1b[?25l`);
  }
}

export default RoleModal;

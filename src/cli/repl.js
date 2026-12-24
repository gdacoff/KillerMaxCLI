import readline from 'node:readline';
import { Writable } from 'node:stream';
import { buildBanner } from './banner.js';
import { cleanText, displayWidth, clipLine, inputViewport, layoutLog, dockWriter } from './terminalLayout.js';
import pipeline from '../orchestrator/pipeline.js';
import { listModels, showStatus } from './diagnostics.js';
import { DIM, ACCENT, RESET, colorEnabled, formatTable, paint, roleEntry, roleMap, roleSummary } from './ui.js';
import { CommandMenu, loadHistory, appendHistory } from './commandMenu.js';
import { ModelPicker } from './modelPicker.js';
import { StepFormatter } from './stepFormatter.js';
import { SkillRegistry } from '../skills/registry.js';
import { PluginManager } from '../plugins/manager.js';
import { UsageModal } from './usageModal.js';
import { RoleModal } from './roleModal.js';
import { DurerModal } from './durerModal.js';
import { SessionManager, recentHistory, generateSemanticTitle } from '../session/manager.js';
import { claimSessionLock, releaseSessionLock, watchSessionAbort, requestSessionAbort } from '../session/processLock.js';
import {claimWorkspaceLock,releaseWorkspaceLock,workspaceBusyError} from '../session/workspaceLock.js';
import { smoothWrite, ThrottledUpdater } from './smoothStreamer.js';
import deepWorkEngine, { parseDuration, formatTimeRemaining } from '../orchestrator/deepWork.js';
import ensembleOrchestrator from '../orchestrator/ensemble.js';
import { BudgetGuard, BudgetExceededError } from '../orchestrator/budgetGuard.js';
import { DEFAULT_CONFIG } from '../config.js';

const PROMPT = () => `${paint(ACCENT, '❯')} `;
const PROMPT_COLS = 2;

const TOOL_ALIAS = { antigravity: 'agy', 'antigravity-cli': 'agy' };
const TIER_WORDS = new Set(['free', 'eval']);
const MODEL_MODIFIERS = new Set([
  'high', 'low', 'medium', 'min', 'max', 'minimal',
  'thinking', 'preview', 'latest', 'exp', 'stable', 'instruct',
]);

const splitModel = (model) => {
  const raw = String(model ?? '').trim();
  if (!raw || raw === '-') return { core: '', tier: '' };
  const base = raw.slice(raw.lastIndexOf('/') + 1);
  const parts = base.split('-').filter(Boolean);
  let tier = '';
  if (parts.length > 1 && TIER_WORDS.has(parts[parts.length - 1].toLowerCase())) tier = parts.pop();
  while (parts.length > 1 && MODEL_MODIFIERS.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  return { core: parts.join('-'), tier };
};

const toolLabel = (tool) => {
  const value = String(tool ?? '').trim();
  if (!value || value === '-') return 'none';
  return TOOL_ALIAS[value.toLowerCase()] ?? value;
};

const roleTag = (role) => {
  const tool = toolLabel(role?.tool);
  const { core, tier } = splitModel(role?.model);
  const short = core || tier;
  return { tool, short, param: short ? ` (${short})` : '' };
};

const HELP_ROWS = [
  ['/checkpoint [label]', 'Create working tree snapshot (alias /cp)'],
  ['/checkpoints', 'List saved working tree snapshots'],
  ['/undo [id]', 'Revert working tree to last (or specified) snapshot'],
  ['/judge', 'Check added lines for conflicts, debugger and trailing spaces'],
  ['/audit', 'Check a local HTML build in Chromium'],
  ['/diff [id]', 'Show diff against last snapshot or HEAD'],
  ['/help', 'Show this reference'],
  ['/coder <msg>', 'Direct chat with Coder (/c): conversation, questions, or coding'],
  ['/lead <msg>', 'Direct chat with Lead Architect (/l): design, planning, or chat'],
  ['/target [lead|coder|team]', 'Switch default active chat partner (lead, coder, or team)'],
  ['/stop', 'Stop a running task in the current shared session'],
  ['/connect', 'Show sign-in commands and how to connect both CLI engines'],
  ['/sync', 'Refresh current or latest shared session from MAX Desktop'],
  ['/setup', 'Interactive TUI window: configure roles, assign CLI engines, models & ensemble'],
  ['/roles', 'Interactive TUI window to assign CLI engines and models to roles'],
  ['/team <task>', 'Run full agent team: Lead Architect plans -> Coder implements'],
  ['/deepwork <time> [usd] <task>', 'Autonomous perfection loop with time and budget bounds'],
  ['/durer', 'Albrecht Dürer Renaissance session archives (/dr, /sessions)'],
  ['/open <id>', 'Restore and display conversation history by ID'],
  ['/ensemble [run|set|budget]', 'Parallel multi-CLI execution (2-3 standard, 4-5 experimental)'],
  ['/usage', 'Inspect live model quotas, 5-hour/weekly limits and balances'],
  ['/skills', 'List and inspect available universal skills'],
  ['/plugins', 'List and inspect installed universal plugins'],
  ['/role', 'List roles, or: set <role> <tool> <model> | add <role> <tool> <model> <prompt>'],
  ['/prompt', 'get <role> | set <role> <text>'],
  ['/models', 'List real live models reported by agy and opencode'],
  ['/status', 'Binary status and current configuration'],
  ['/browse <url>', 'Fetch and view web page in clean Markdown via stealth Camoufox'],
  ['/docs <query>', 'Search and read live API documentation via stealth Camoufox'],
  ['/search <query>', 'Stealth web search without anti-bot blocks'],
  ['/browser [fetch|status]', 'Check Camoufox stealth browser status or fetch binary'],
  ['/new', 'Start a fresh conversation context'],
  ['/clear', 'Clear the screen and redraw the banner'],
  ['/exit', 'Leave the REPL'],
];

export function detectTargetRole(rawPrompt, config = null) {
  const text = String(rawPrompt ?? '').trim();
  const lower = text.toLowerCase();

  // Explicit @mentions
  if (/^@(coder|code|c)\b/i.test(text)) {
    return { target: 'coder', cleanPrompt: text.replace(/^@(coder|code|c)\s*/i, '').trim() };
  }
  if (/^@(lead|l|arch|architect)\b/i.test(text)) {
    return { target: 'lead', cleanPrompt: text.replace(/^@(lead|l|arch|architect)\s*/i, '').trim() };
  }
  if (/^@(team|t|all)\b/i.test(text)) {
    return { target: 'team', cleanPrompt: text.replace(/^@(team|t|all)\s*/i, '').trim() };
  }

  // Natural language mentions of Coder or Coder model
  const coderRole = config && typeof config.getRole === 'function' ? config.getRole('coder') : null;
  const coderModel = (coderRole?.model || '').toLowerCase();
  const coderModelShort = coderModel.split('/').pop().replace(/-free|-instruct|-chat/g, '');

  if (
    (coderModelShort && coderModelShort.length >= 3 && lower.includes(coderModelShort)) ||
    /\b(кодер|кодеру|кодером|coder)\b/i.test(lower) ||
    /поговорить с кодером|спроси у кодера|слышь кодер|эй кодер|дай мне поговорить с/i.test(lower)
  ) {
    return { target: 'coder', cleanPrompt: text };
  }

  // Natural language mentions of Lead or Lead model
  const leadRole = config && typeof config.getRole === 'function' ? config.getRole('lead') : null;
  const leadModel = (leadRole?.model || '').toLowerCase();
  const leadModelShort = leadModel.split('/').pop().replace(/-thinking|-preview/g, '');

  if (
    (leadModelShort && leadModelShort.length >= 3 && lower.includes(leadModelShort)) ||
    /\b(лид|лиду|архитектор|архитектору|lead)\b/i.test(lower) ||
    /поговорить с лидом|спроси у лида|эй лид|слышь лид/i.test(lower)
  ) {
    return { target: 'lead', cleanPrompt: text };
  }

  return null;
}

const hideCursor = () => {
  if (process.stdout.isTTY) process.stdout.write('\x1b[?25l');
};

const showCursor = () => {
  if (process.stdout.isTTY) process.stdout.write('\x1b[?25h');
};

export function startRepl({ config, registry, workspacePath, continueLast = false, openDurer = false } = {}) {
  const root = workspacePath ?? process.cwd();
  // Readline owns editing/history, while our renderer exclusively owns screen output.
  // Node's internal refresh implementation can otherwise move the cursor and wrap into the dock.
  const tty = Boolean(process.stdout.isTTY);
  const echoSink = tty ? new Writable({ write(_chunk,_encoding,done) { done(); } }) : process.stdout;
  if (tty) Object.defineProperties(echoSink,{columns:{get:()=>process.stdout.columns||80},rows:{get:()=>process.stdout.rows||24},isTTY:{value:true}});
  const rl = readline.createInterface({
    input: process.stdin,
    output: echoSink,
    terminal: tty,
  });

  const sessionManager = new SessionManager({ workspacePath: root });
  const durerModal = new DurerModal({ workspacePath: root, sessionManager });
  durerModal.onTick = () => renderCurrentDock();
  let currentSession = null;
  let workspaceLease=null,sessionTaskLock=null;
  const releaseTaskLocks=()=>{try{if(sessionTaskLock)releaseSessionLock(sessionTaskLock);}finally{sessionTaskLock=null;releaseWorkspaceLock(workspaceLease);workspaceLease=null;}};
  if (continueLast) {
    currentSession = sessionManager.getLastSession({currentWorkspace:true});
  }

  const menu = new CommandMenu();
  const modelPicker = new ModelPicker({ registry, config });
  const usageModal = new UsageModal({ registry, config });
  const roleModal = new RoleModal({ registry, config });
  const stepFormatter = new StepFormatter();
  const skillRegistry = new SkillRegistry({ workspacePath: root });
  const pluginManager = new PluginManager({ workspacePath: root, skillRegistry });
  const extensionsReady = skillRegistry.load().then(() => pluginManager.loadAll()).then(() => {
    menu.setDynamicCommands(pluginManager.getCommands());
  }).catch(() => {});
  try {
    rl.history = loadHistory();
  } catch {}

  let isTaskRunning = false;
  let isTeamRunning = false;
  let activeTarget = 'team'; // 'lead' | 'coder' | 'team'
  let isTaskAborted = false;
  let taskController;
  let stopAbortWatcher=()=>{};
  let resizeTimer = null;
  let syncTimer = null;
  let viewportRow = 1;
  let viewportCol = 0;
  let previousDockTop = 1;
  let confirmAbortActive = false;
  let confirmAbortTimer = null;
  let confirmExitActive = false;
  let confirmExitTimer = null;
  let lastSigintTime = 0;
  let onResize = () => {};

  const banner = () => { write(buildBanner(config,root)); };
  const getRows = () => Math.max(1, process.stdout.rows || 24);
  const getCols = () => Math.max(1,(process.stdout.columns || 80)-1);
  const getDockHeight = () => getRows() >= 8 ? 4 : getRows() >= 4 ? 2 : 1;
  const getLogBottom = () => Math.max(1,getRows()-getDockHeight());
  const getInputRow = () => getRows() >= 8 ? getRows()-2 : Math.max(1,getRows()-getDockHeight()+1);
  const getSep = () => paint(DIM,'\u2500'.repeat(getCols()));
  const initMargins = () => {
    if (process.stdout.isTTY) process.stdout.write(getLogBottom()>1 ? '\x1b[1;'+getLogBottom()+'r' : '\x1b[r');
  };
  const resetMargins = () => { if (process.stdout.isTTY) process.stdout.write('\x1b[r'); };
  const writeRaw = (text = '') => {
    if (!text) return;
    if (!process.stdout.isTTY) { process.stdout.write(cleanText(text)); return; }
    const cols=getCols();
    viewportRow=Math.max(1,Math.min(getLogBottom(),viewportRow));
    viewportCol=Math.max(0,Math.min(cols,viewportCol));
    const rendered=layoutLog(text,cols,viewportCol,colorEnabled());
    process.stdout.write('\x1b['+viewportRow+';'+(viewportCol+1)+'H'+rendered.text);
    viewportRow=Math.min(getLogBottom(),viewportRow+rendered.rows);
    viewportCol=rendered.column;
  };
  const write = (text = '') => writeRaw(String(text)+'\n');
  const clearLog = () => {
    if (!process.stdout.isTTY) return;
    resetMargins(); console.clear(); initMargins(); viewportRow=1; viewportCol=0;
  };
  const footerCandidates = () => {
    const lead = roleTag(roleSummary(config, 'lead'));
    const coder = roleTag(roleSummary(config, 'coder'));
    const hasExpandable = Boolean(stepFormatter && typeof stepFormatter.hasDetails === 'function' && stepFormatter.hasDetails());
    const expandHint = hasExpandable ? (stepFormatter.isExpanded ? 'ctrl+o collapse · ' : 'ctrl+o expand · ') : '';
    const targetTag = activeTarget === 'coder'
      ? '\x1b[1;32m[To: Coder]\x1b[0m '
      : (activeTarget === 'team' ? '\x1b[1;33m[To: Team]\x1b[0m ' : '\x1b[1;36m[To: Lead]\x1b[0m ');
    const targetPlain = activeTarget === 'coder' ? '[To: Coder] ' : (activeTarget === 'team' ? '[To: Team] ' : '[To: Lead] ');
    return [
      {
        left: `${targetTag}${expandHint}Type /help for commands or enter your prompt.`,
        rightPlain: `${targetPlain}● Lead: ${lead.tool}${lead.param}  ● Coder: ${coder.tool}${coder.param}`,
        right: `\x1b[36m● Lead:\x1b[0m ${lead.tool}${lead.param}  \x1b[32m● Coder:\x1b[0m ${coder.tool}${coder.param}`,
      },
      {
        left: `${targetTag}${expandHint}Type /help for commands`,
        rightPlain: `${targetPlain}● Lead: ${lead.tool}  ● Coder: ${coder.tool}`,
        right: `\x1b[36m● Lead:\x1b[0m ${lead.tool}  \x1b[32m● Coder:\x1b[0m ${coder.tool}`,
      },
      {
        left: `${targetTag}${expandHint}Type /help`,
        rightPlain: `${targetPlain}● ${lead.tool} | ${coder.tool}`,
        right: `\x1b[36m● ${lead.tool}\x1b[0m\x1b[90m | \x1b[0m\x1b[32m${coder.tool}\x1b[0m`,
      },
      { left: `${targetTag}${expandHint}Type /help`, rightPlain: '', right: '' },
      { left: `${targetTag}${expandHint}/help`, rightPlain: '', right: '' },
    ];
  };

  // Picks the widest variant that still fits without wrapping a single terminal row.
  const footerLayout = (cols) => {
    const candidates = footerCandidates();
    const limit = cols - 1;
    const preferred = cols >= 115 ? 0 : cols >= 80 ? 1 : 2;
    for (let i = preferred; i < candidates.length; i += 1) {
      const candidate = candidates[i];
      if (!candidate.rightPlain) return candidate;
      if (displayWidth(candidate.left) + displayWidth(candidate.right) + 1 <= limit) return candidate;
    }
    return candidates[candidates.length - 1];
  };

  // Draws the 4-line bottom dock pinned at the bottom of the screen (rows r-3 to r).
  // Stays permanently visible during both idle typing and streaming task execution.
  const drawDock = (statusMsg = '') => {
    if (!process.stdout.isTTY || rl.closed) return;
    const r = getRows();
    const cols = getCols();
    const { left, right } = footerLayout(cols);
    const gap = Math.max(1,cols-displayWidth(left)-displayWidth(right));
    const footer = clipLine(right ? left+' '.repeat(gap)+right : left,cols);
    const sep = getSep(), draw=dockWriter(r,cols);
    const at = (row,text='') => draw('\x1b['+row+';1H\x1b[2K'+text);
    const height = getDockHeight();
    previousDockTop = Math.max(1,r-height+1);
    process.stdout.write('\x1b7');
    if (height === 4) { at(r-3,sep); at(r-1,sep); }
    if (statusMsg) at(getInputRow(),paint(ACCENT,'> '+statusMsg));
    else if (isTaskRunning) at(getInputRow());
    if (height>1) at(r,footer);
    process.stdout.write('\x1b8');
  };

  const throttledDrawDock = new ThrottledUpdater((statusMsg) => {
    drawDock(statusMsg);
  }, 220);

  const renderCurrentDock = () => {
    if (!process.stdout.isTTY || rl.closed) return;
    const r = getRows();
    const cols = getCols();
    const cursorPos = typeof rl.getCursorPos === 'function' ? rl.getCursorPos() : { cols: PROMPT_COLS };
    const cursorCol = Math.max(1, (cursorPos?.cols ?? PROMPT_COLS) + 1);
    const { right } = footerLayout(cols);
    if (r < 8 && (durerModal.isOpen || roleModal.isOpen || usageModal.isOpen || modelPicker.isOpen || menu.isOpen)) {
      const draw=dockWriter(r,cols);
      draw('\x1b['+getInputRow()+';1H\x1b[2KResize window / Esc close');
      return;
    }

    if (durerModal.isOpen && !isTaskRunning) {
      durerModal.render({
        rows: r,
        cols,
        footerRight: right,
        sep: getSep(),
      });
    } else if (roleModal.isOpen && !isTaskRunning) {
      roleModal.render({
        rows: r,
        cols,
        footerRight: right,
        sep: getSep(),
      });
    } else if (usageModal.isOpen && !isTaskRunning) {
      usageModal.render({
        rows: r,
        cols,
        footerRight: right,
        sep: getSep(),
      });
    } else if (modelPicker.isOpen && !isTaskRunning) {
      modelPicker.render({
        rows: r,
        cols,
        footerRight: right,
        sep: getSep(),
      });
    } else if (menu.isOpen && !isTaskRunning) {
      menu.render({
        rows: r,
        cols,
        footerRight: right,
        rlPrompt: rl._prompt || PROMPT(),
        rlLine: rl.line || '',
        rlCursor: rl.cursor,
        cursorCol,
        sep: getSep(),
      });
    } else {
      drawDock();
    }
  };

  const closeDurerModalAndRestoreDock = () => {
    if (!durerModal.isOpen) return;
    const r = getRows();
    const oldTop = durerModal.lastTopRow || Math.max(1, r - 18);
    durerModal.close();
    if (process.stdout.isTTY) {
      for (let row = oldTop; row <= r; row += 1) {
        process.stdout.write(`\x1b[${row};1H\x1b[2K`);
      }
      rl.line = '';
      rl.cursor = 0;
      promptOnDock();
    }
  };

  const openDurerModal = async () => {
    if (menu.isOpen) closeMenuAndRestoreDock();
    if (modelPicker.isOpen) closeModelPickerAndRestoreDock();
    if (usageModal.isOpen) closeUsageModalAndRestoreDock();
    if (roleModal.isOpen) closeRoleModalAndRestoreDock();
    rl.line = '';
    rl.cursor = 0;
    await durerModal.open();
    renderCurrentDock();
  };

  const beginSessionTask = (prompt) => {
    workspaceLease=claimWorkspaceLock(root,'terminal-task');
    if(!workspaceLease)throw workspaceBusyError();
    try{
      if(sessionManager.listSessions().some(s=>s.isCurrentWorkspace&&s.busy))throw workspaceBusyError();
      config.refresh?.();
      if (currentSession && !sessionManager.getSession(currentSession.id)) {
        currentSession=null;
        throw new Error('Session was deleted in another MAX window. Send again to start a new session.');
      }
      if (!currentSession) currentSession = sessionManager.createSession({ config, customTitle: 'Новый диалог' });
      const lock={session:currentSession,sessionManager};
      if (!claimSessionLock(lock))throw new Error('Session is busy in another MAX window.');
      sessionTaskLock=lock;
      const updated=sessionManager.appendMessage(currentSession.id,{role:'user',author:'User',content:prompt});
      if(!updated)throw new Error('Session was deleted.');
      currentSession=updated;
    }catch(error){releaseTaskLocks();throw error;}
  };

  const restoreAndDisplaySession = (session) => {
    if (!session) return;
    const fresh = sessionManager.getSession(session.id);
    if (!fresh) {write('Session was deleted in another MAX window.');return;}
    try { sessionManager.assertCurrentWorkspace(fresh); }
    catch (error) { write(error.message); promptOnDock(); return; }
    currentSession = fresh;


    if (process.stdout.isTTY) {
      clearLog();
      banner();
    }

    const count = Array.isArray(fresh.messages) ? fresh.messages.length : 0;
    write(`\x1b[1;36m✦ ДИАЛОГ: "${fresh.title}" ✦\x1b[0m \x1b[90m(ID: ${fresh.id} · ${count} сообщ.)\x1b[0m`);
    write(`\x1b[90m────────── История сообщений ──────────\x1b[0m\n`);

    if (Array.isArray(fresh.messages) && fresh.messages.length > 0) {
      for (const msg of fresh.messages) {
        if (msg.role === 'user') {
          write(`${getSep()}`);
          write(`${PROMPT()}${msg.content}\n`);
        } else {
          const author = msg.author ? `● ${msg.author}` : '● Ответ';
          write(`\x1b[36m${author}\x1b[0m`);
          write(`${msg.content}\n`);
        }
      }
      write(`\x1b[32m✔ Диалог восстановлен. Введите запрос для продолжения:\x1b[0m\n`);
    } else {
      write(`\x1b[90m(История сообщений пуста)\x1b[0m\n`);
    }

    if (process.stdout.isTTY) {
      drawDock();
      promptOnDock();
    }
  };

  const closeRoleModalAndRestoreDock = () => {
    if (!roleModal.isOpen) return;
    const r = getRows();
    const oldTop = roleModal.lastTopRow || Math.max(1, r - 26);
    roleModal.close();
    if (process.stdout.isTTY) {
      for (let row = oldTop; row <= r; row += 1) {
        process.stdout.write(`\x1b[${row};1H\x1b[2K`);
      }
      rl.line = '';
      rl.cursor = 0;
      promptOnDock();
    }
  };

  const openRoleModal = async (tab = 'roles') => {
    if (menu.isOpen) closeMenuAndRestoreDock();
    if (modelPicker.isOpen) closeModelPickerAndRestoreDock();
    if (usageModal.isOpen) closeUsageModalAndRestoreDock();
    if (durerModal.isOpen) closeDurerModalAndRestoreDock();
    rl.line = '';
    rl.cursor = 0;
    await roleModal.open({ tab });
    renderCurrentDock();
  };

  const closeModelPickerAndRestoreDock = () => {
    if (!modelPicker.isOpen) return;
    const r = getRows();
    const oldTop = modelPicker.lastTopRow || Math.max(1, r - 15);
    modelPicker.close();
    if (process.stdout.isTTY) {
      for (let row = oldTop; row <= r; row += 1) {
        process.stdout.write(`\x1b[${row};1H\x1b[2K`);
      }
      rl.line = '';
      rl.cursor = 0;
      promptOnDock();
    }
  };

  const openModelPicker = async (role = 'lead') => {
    if (menu.isOpen) closeMenuAndRestoreDock();
    if (usageModal.isOpen) closeUsageModalAndRestoreDock();
    if (roleModal.isOpen) closeRoleModalAndRestoreDock();
    if (durerModal.isOpen) closeDurerModalAndRestoreDock();
    rl.line = '';
    rl.cursor = 0;
    await modelPicker.open({ role });
    renderCurrentDock();
  };

  const closeUsageModalAndRestoreDock = () => {
    if (!usageModal.isOpen) return;
    const r = getRows();
    const oldTop = usageModal.lastTopRow || Math.max(1, r - 22);
    usageModal.close();
    if (process.stdout.isTTY) {
      for (let row = oldTop; row <= r; row += 1) {
        process.stdout.write(`\x1b[${row};1H\x1b[2K`);
      }
      rl.line = '';
      rl.cursor = 0;
      promptOnDock();
    }
  };

  const openUsageModal = async () => {
    if (menu.isOpen) closeMenuAndRestoreDock();
    if (modelPicker.isOpen) closeModelPickerAndRestoreDock();
    if (roleModal.isOpen) closeRoleModalAndRestoreDock();
    if (durerModal.isOpen) closeDurerModalAndRestoreDock();
    rl.line = '';
    rl.cursor = 0;
    await usageModal.open();
    renderCurrentDock();
  };

  const closeMenuAndRestoreDock = () => {
    if (!menu.isOpen) return;
    const r = getRows();
    const oldTop = menu.lastTopRow || Math.max(1, r - 10);
    menu.close();
    if (process.stdout.isTTY) {
      for (let row = oldTop; row <= r - 4; row += 1) {
        process.stdout.write(`\x1b[${row};1H\x1b[2K`);
      }
      drawDock();
      if (typeof rl._refreshLine === 'function') {
        rl._refreshLine();
      }
    }
  };

  const promptOnDock = () => {
    if (rl.closed) return;
    if (!process.stdout.isTTY) {
      rl.setPrompt(PROMPT());
      if (!rl.closed) rl.prompt();
      return;
    }
    drawDock();
    rl.setPrompt(PROMPT());
    if (!rl.closed) { rl.prompt(true); rl._refreshLine?.(); }
    showCursor();
  };

  // Keeps the input line strictly mapped to row r-2 without touching rows r-3, r-1, or r.
  if (typeof rl._refreshLine === 'function') {
    rl._refreshLine = () => {
      if (!process.stdout.isTTY) return;
      if ((durerModal.isOpen || roleModal.isOpen || usageModal.isOpen || modelPicker.isOpen || menu.isOpen) && !isTaskRunning) {
        renderCurrentDock();
        return;
      }
      if (isTaskRunning) return;
      const input = inputViewport(rl._prompt || PROMPT(),rl.line || '',rl.cursor || 0,getCols());
      const row = getInputRow();
      process.stdout.write('\x1b['+row+';1H\x1b[2K'+input.text+'\x1b['+row+';'+input.cursorCol+'H');
    };
  }

  const shutdown = () => {
    clearInterval(syncTimer);
    clearTimeout(resizeTimer);
    clearTimeout(confirmAbortTimer);
    clearTimeout(confirmExitTimer);
    if (process.stdout.isTTY) {
      process.stdout.off('resize', onResize);
    }
    showCursor();
    if (durerModal.isOpen) {
      durerModal.close();
    }
    if (roleModal.isOpen) {
      roleModal.close();
    }
    if (usageModal.isOpen) {
      usageModal.close();
    }
    if (modelPicker.isOpen) {
      modelPicker.close();
    }
    if (menu.isOpen) {
      menu.close();
    }
    if (process.stdout.isTTY) {
      resetMargins(); process.stdout.write('\x1b['+Math.max(1,Math.min(getRows(),viewportRow))+';1H\x1b[0J\x1b[0m');
    }
  };

  const handleSigint = () => {
    const now = Date.now();
    // Debounce duplicate events triggered within 400ms by the same keypress
    if (now - lastSigintTime < 400) {
      return;
    }
    lastSigintTime = now;

    if (isTaskRunning) {
      if (!confirmAbortActive) {
        confirmAbortActive = true;
        write(`\n\x1b[33m● Вы хотите прервать генерацию? Нажмите Ctrl+C повторно для отмены.\x1b[0m`);
        if (process.stdout.isTTY) {
          drawDock('Прервать генерацию? Нажмите Ctrl+C еще раз');
        }
        clearTimeout(confirmAbortTimer);
        confirmAbortTimer = setTimeout(() => {
          confirmAbortActive = false;
          if (isTaskRunning && process.stdout.isTTY) {
            drawDock(isTeamRunning ? 'Team: Generating... (ctrl+o to expand) (Ctrl+C to abort)' : 'Lead: Generating... (ctrl+o to expand) (Ctrl+C to abort)');
          }
        }, 3000);
        return;
      }

      // Second Ctrl+C physically pressed during generation: abort generation, keep kil running!
      clearTimeout(confirmAbortTimer);
      confirmAbortActive = false;
      isTaskAborted = true;
      taskController?.abort();
      if (typeof pipeline?.abort === 'function') {
        pipeline.abort();
      }
      if (typeof ensembleOrchestrator?.abort === 'function') {
        ensembleOrchestrator.abort();
      }
      if (typeof deepWorkEngine?.abort === 'function') {
        deepWorkEngine.abort();
      }
      write(`\n\x1b[33m✖ Генерация прервана пользователем (Ctrl+C)\x1b[0m`);
      if (process.stdout.isTTY) {
        drawDock('Генерация прервана');
      }
      return;
    }

    // Task is not running (idle in REPL):
    if (durerModal.isOpen) {
      closeDurerModalAndRestoreDock();
      return;
    }
    if (roleModal.isOpen) {
      closeRoleModalAndRestoreDock();
      return;
    }
    if (usageModal.isOpen) {
      closeUsageModalAndRestoreDock();
      return;
    }
    if (modelPicker.isOpen) {
      closeModelPickerAndRestoreDock();
      return;
    }
    if (menu.isOpen) {
      closeMenuAndRestoreDock();
      return;
    }
    if (rl.line && rl.line.length > 0) {
      rl.line = '';
      rl.cursor = 0;
      promptOnDock();
      return;
    }

    if (!confirmExitActive) {
      confirmExitActive = true;
      write(`\n\x1b[90m(Нажмите Ctrl+C еще раз для выхода из kil или введите /exit)\x1b[0m`);
      promptOnDock();
      clearTimeout(confirmExitTimer);
      confirmExitTimer = setTimeout(() => {
        confirmExitActive = false;
      }, 2500);
      return;
    }

    // Second Ctrl+C on empty prompt: exit CLI
    clearTimeout(confirmExitTimer);
    shutdown();
    rl.close();
    write(`\n${DIM}bye${RESET}`);
    process.exit(0);
  };

  // Intercept keystrokes to control the interactive command menu when typing '/'
  if (process.stdout.isTTY) {
    const origTtyWrite = rl._ttyWrite;

    if (typeof origTtyWrite === 'function') {
      const wrappedTtyWrite = function (s, key) {
        if ((key?.ctrl && (key?.name === 'c' || s === '\x03')) || s === '\x03') {
          handleSigint();
          return;
        }

        if (durerModal.isOpen && !isTaskRunning) {
          if (key?.name === 'escape' || s === '\x1b') {
            closeDurerModalAndRestoreDock();
            return;
          }
          if (key?.name === 'up') {
            durerModal.up();
            renderCurrentDock();
            return;
          }
          if (key?.name === 'down') {
            durerModal.down();
            renderCurrentDock();
            return;
          }
          if (s === 'd' || s === 'D' || key?.name === 'delete') {
            const deletedId = durerModal.requestDelete();
            if (deletedId && deletedId === currentSession?.id) currentSession = null;
            renderCurrentDock();
            return;
          }
          if (s === 'n' || s === 'N') {
            currentSession = null;
            closeDurerModalAndRestoreDock();
            write(`\x1b[32m✔ Начата новая сессия диалога\x1b[0m`);
            promptOnDock();
            return;
          }
          if (key?.name === 'return' || key?.name === 'enter') {
            const selected = durerModal.getSelectedSession();
            closeDurerModalAndRestoreDock();
            if (selected) {
              restoreAndDisplaySession(selected);
              return;
            }
            promptOnDock();
            return;
          }
          return;
        }

        if (roleModal.isOpen && !isTaskRunning) {
          if (key?.name === 'escape' || s === '\x1b') {
            closeRoleModalAndRestoreDock();
            return;
          }
          if (key?.name === 'tab') {
            roleModal.nextTab();
            renderCurrentDock();
            return;
          }
          if (key?.name === 'up') {
            roleModal.up();
            renderCurrentDock();
            return;
          }
          if (key?.name === 'down') {
            roleModal.down();
            renderCurrentDock();
            return;
          }
          if (key?.name === 'left') {
            roleModal.left();
            renderCurrentDock();
            return;
          }
          if (key?.name === 'right') {
            roleModal.right();
            renderCurrentDock();
            return;
          }
          if (s === ' ' || key?.name === 'space') {
            if (roleModal.activeTab === 'ensemble') {
              roleModal.toggleEnsembleEngine();
            } else if (roleModal.activeTab === 'budget') {
              roleModal.left();
            }
            renderCurrentDock();
            return;
          }
          if (s === 'f' || s === 'F') {
            roleModal.toggleFocusField();
            renderCurrentDock();
            return;
          }
          if (key?.name === 'return' || key?.name === 'enter') {
            roleModal.saveAll().then((saved) => {
              if (!saved) { renderCurrentDock(); return; }
              closeRoleModalAndRestoreDock();
              write(`\x1b[32m✔ Configuration updated from Setup Window\x1b[0m`);
              promptOnDock();
            });
            return;
          }
          return;
        }

        if (usageModal.isOpen && !isTaskRunning) {
          if (key?.name === 'escape' || s === '\x1b') {
            closeUsageModalAndRestoreDock();
            return;
          }
          if (key?.name === 'up') {
            usageModal.scrollUp(1);
            renderCurrentDock();
            return;
          }
          if (key?.name === 'down') {
            usageModal.scrollDown();
            renderCurrentDock();
            return;
          }
          if (key?.name === 'pageup') {
            usageModal.scrollPageUp(5);
            renderCurrentDock();
            return;
          }
          if (key?.name === 'pagedown') {
            usageModal.scrollPageDown(5);
            renderCurrentDock();
            return;
          }
          return;
        }

        if (modelPicker.isOpen && !isTaskRunning) {
          if (key?.name === 'escape' || s === '\x1b') {
            closeModelPickerAndRestoreDock();
            return;
          }
          if (key) {
            if (key.name === 'up') {
              modelPicker.prev();
              renderCurrentDock();
              return;
            }
            if (key.name === 'down') {
              modelPicker.next();
              renderCurrentDock();
              return;
            }
            if (key.name === 'left') {
              modelPicker.prevEffort();
              renderCurrentDock();
              return;
            }
            if (key.name === 'right') {
              modelPicker.nextEffort();
              renderCurrentDock();
              return;
            }
            if (key.name === 'tab') {
              modelPicker.toggleRole();
              renderCurrentDock();
              return;
            }
            if (key.name === 'backspace') {
              modelPicker.backspace();
              renderCurrentDock();
              return;
            }
            if (key.name === 'return' || key.name === 'enter') {
              modelPicker.applySelection(config).then((applied) => {
                closeModelPickerAndRestoreDock();
                if (applied) {
                  const roleLabel = applied.role === 'lead' ? 'Lead' : 'Coder';
                  write(`\x1b[32m✔ Switch Model: ${roleLabel} (${applied.tool}) set to ${applied.model}\x1b[0m`);
                  promptOnDock();
                }
              }).catch(error => {
                closeModelPickerAndRestoreDock();
                write(error.message);
                promptOnDock();
              });
              return;
            }
          }
          if (s && s.length === 1 && !key?.ctrl && !key?.meta && s !== '\x1b' && s !== '\r' && s !== '\n') {
            modelPicker.typeChar(s);
            renderCurrentDock();
            return;
          }
          return;
        }

        if (menu.isOpen && key && !isTaskRunning) {
          if (key.name === 'up') {
            menu.prev();
            renderCurrentDock();
            return;
          }
          if (key.name === 'down') {
            menu.next();
            renderCurrentDock();
            return;
          }
          if (key.name === 'escape' || s === '\x1b') {
            closeMenuAndRestoreDock();
            return;
          }
          if (key.name === 'tab') {
            const selected = menu.getSelected();
            if (selected) {
              const insert = selected.name + (selected.args ? ' ' : '');
              rl.line = insert;
              rl.cursor = insert.length;
              closeMenuAndRestoreDock();
              return;
            }
          }
          if (key.name === 'return' || key.name === 'enter') {
            const selected = menu.getSelected();
            if (selected) {
              if (selected.name === '/models') {
                rl.line = '';
                rl.cursor = 0;
                closeMenuAndRestoreDock();
                openModelPicker('lead');
                return;
              }
              if (selected.name === '/setup' || selected.name === '/roles') {
                rl.line = '';
                rl.cursor = 0;
                closeMenuAndRestoreDock();
                openRoleModal('roles');
                return;
              }
              if (selected.name === '/durer' || selected.name === '/dr' || selected.name === '/sessions') {
                rl.line = '';
                rl.cursor = 0;
                closeMenuAndRestoreDock();
                openDurerModal();
                return;
              }
              if (selected.name === '/usage' || selected.name === '/quota') {
                rl.line = '';
                rl.cursor = 0;
                closeMenuAndRestoreDock();
                openUsageModal();
                return;
              }
              if (selected.args) {
                const insert = selected.name + ' ';
                rl.line = insert;
                rl.cursor = insert.length;
                closeMenuAndRestoreDock();
                return;
              } else {
                rl.line = selected.name;
                rl.cursor = selected.name.length;
                closeMenuAndRestoreDock();
                origTtyWrite.call(this, s, key);
                return;
              }
            }
          }
        }

        if ((key?.ctrl && (key?.name === 'o' || s === '\x0f')) || s === '\x0f') {
          onToggleExpand();
          return;
        }

        if ((key?.name === 'return' || key?.name === 'enter') && !isTaskRunning) {
          const currentLine = (rl.line || '').trim();
          if (currentLine === '/durer' || currentLine === '/dr' || currentLine === '/sessions') {
            rl.line = '';
            rl.cursor = 0;
            if (menu.isOpen) closeMenuAndRestoreDock();
            openDurerModal();
            return;
          }
          if (currentLine === '/setup' || currentLine === '/roles' || currentLine === '/config') {
            rl.line = '';
            rl.cursor = 0;
            if (menu.isOpen) closeMenuAndRestoreDock();
            openRoleModal('roles');
            return;
          }
          if (currentLine === '/ensemble setup' || currentLine === '/ensemble config' || currentLine === '/ensemble window') {
            rl.line = '';
            rl.cursor = 0;
            if (menu.isOpen) closeMenuAndRestoreDock();
            openRoleModal('ensemble');
            return;
          }
          if (currentLine === '/models' || currentLine.startsWith('/models ')) {
            const parts = currentLine.split(/\s+/);
            const targetRole = parts[1] === 'coder' ? 'coder' : 'lead';
            rl.line = '';
            rl.cursor = 0;
            if (menu.isOpen) closeMenuAndRestoreDock();
            openModelPicker(targetRole);
            return;
          }
          if (currentLine === '/usage' || currentLine === '/quota') {
            rl.line = '';
            rl.cursor = 0;
            if (menu.isOpen) closeMenuAndRestoreDock();
            openUsageModal();
            return;
          }
        }

        if (isTaskRunning) return;
        origTtyWrite.call(this, s, key);

        if (!process.stdout.isTTY || isTaskRunning || key?.name==='return' || key?.name==='enter') return;
        const currentLine = rl.line || '';
        if (getRows()>=8 && currentLine.startsWith('/') && !currentLine.includes(' ')) {
          if (!menu.isOpen) {
            menu.open(currentLine);
          } else {
            menu.setFilter(currentLine);
          }
          renderCurrentDock();
        } else if (menu.isOpen) {
          closeMenuAndRestoreDock();
        } else {
          rl._refreshLine?.();
        }
      };

      rl._ttyWrite = wrappedTtyWrite;
    }
  }

  const drawPrompt = () => {
    promptOnDock();
  };

  const persist = async () => {
    if (typeof config?.save === 'function') {
      try {
        await config.save();
      } catch (err) {
        write(`${DIM}config not persisted: ${err?.message ?? err}${RESET}`);
      }
    }
  };

  const onToggleExpand = () => {
    if (!stepFormatter.steps.length || !stepFormatter.hasDetails()) return;
    const expanded = stepFormatter.toggleExpand();
    if (process.stdout.isTTY) {
      const bottom = getLogBottom();
      let clearBuf = '';
      for (let r = 1; r <= bottom; r += 1) {
        clearBuf += `\x1b[${r};1H\x1b[2K`;
      }
      clearBuf += '\x1b[1;1H';
      process.stdout.write(clearBuf);
      viewportRow = 1;
      viewportCol = 0;
      banner();
      const rendered = stepFormatter.renderAll(getCols());
      if (rendered) {
        write(rendered);
      }
      const hint = expanded ? 'ctrl+o to collapse' : 'ctrl+o to expand';
      drawDock(isTaskRunning ? (isTeamRunning ? `Team: Running... (${hint})` : `Lead: Running... (${hint})`) : '');
      if (!isTaskRunning) {
        promptOnDock();
      }
    }
  };

  const runTask = async (prompt, targetRoleOrTeam = 'lead') => {
    if (isTaskRunning) return;
    const isTeam = targetRoleOrTeam === true || targetRoleOrTeam === 'team';
    const isCoder = targetRoleOrTeam === 'coder';
    beginSessionTask(prompt);
    taskController = new AbortController();
    stopAbortWatcher=watchSessionAbort({session:currentSession,sessionManager},()=>{isTaskAborted=true;taskController?.abort();});
    isTaskRunning = true;
    isTeamRunning = isTeam;
    stepFormatter.clear();
    rl.pause();
    if (process.stdin.isTTY) {
      try {
        process.stdin.resume();
        process.stdin.setRawMode(true);
      } catch {}
    }
    hideCursor();
    const getTaskStatusMsg = (statusPrefix = 'Generating...') => {
      const rolePrefix = isTeam ? 'Team' : (isCoder ? 'Coder' : 'Lead');
      const hasDetails = Boolean(stepFormatter && typeof stepFormatter.hasDetails === 'function' && stepFormatter.hasDetails());
      const expandHint = hasDetails ? (stepFormatter.isExpanded ? ' (ctrl+o to collapse)' : ' (ctrl+o to expand)') : '';
      return `${rolePrefix}: ${statusPrefix}${expandHint} (Ctrl+C to abort)`;
    };

    if (process.stdout.isTTY) {
      drawDock(getTaskStatusMsg('Generating...'));
    }

    isTaskAborted = false;
    const stdinDataHandler = (chunk) => {
      if (chunk[0] === 3) {
        handleSigint();
      } else if (chunk[0] === 15) {
        onToggleExpand();
      }
    };

    process.stdin.on('data', stdinDataHandler);



    try {
      let leadAlreadyStreamed = false;
      const options = {
        prompt,
        history: recentHistory(currentSession, root), signal:taskController.signal,
        config,
        registry,
        workspacePath: root,
        skillRegistry,
        pluginManager,
        onLog: (msg) => {
          if (isTaskAborted) return;
          const str = typeof msg === 'string' ? msg : (msg?.message || String(msg));
          if (!str) return;
          const newSteps = stepFormatter.feed(str);
          if (newSteps.length > 0) {
            for (const step of newSteps) {
              if (step.type === 'thought' || step.type === 'tool') {
                const line = step.render(stepFormatter.isExpanded, getCols());
                if (line) write(line);
              }
            }
            if (process.stdout.isTTY && stepFormatter.hasDetails()) {
              throttledDrawDock.call(getTaskStatusMsg('Running...'));
            }
          }
        },
        onLeadOutput: async (leadText) => {
          if (isTaskAborted || !leadText || !leadText.trim()) return;
          leadAlreadyStreamed = true;
          write(`\n\x1b[36m● Lead Architect\x1b[0m\n`);
          await smoothWrite(leadText.trim(), {
            writeFn: writeRaw,
            isAborted: () => isTaskAborted,
            isTTY: Boolean(process.stdout.isTTY),
          });
          write('\n');
        },
      };
      let result;
      if (isTeam) {
        result = await pipeline.runTeamTask(options);
      } else if (isCoder) {
        result = await pipeline.runCoderTask(options);
      } else {
        result = await pipeline.runLeadTask(options);
      }

      throttledDrawDock.flush();

      if (stepFormatter && typeof stepFormatter.flush === 'function') {
        const flushed = stepFormatter.flush();
        if (flushed.length > 0) {
          for (const step of flushed) {
            if (step.type === 'thought' || step.type === 'tool') {
              const line = step.render(stepFormatter.isExpanded, getCols());
              if (line) write(line);
            }
          }
        }
      }

      const out = isTeam
        ? (result?.coderOutput || result?.leadOutput || result?.output || '')
        : (isCoder ? (result?.output || result?.coderOutput || '') : (result?.output || result?.leadOutput || ''));

      if (isTeam) {
        if (!leadAlreadyStreamed && result?.leadOutput && result.leadOutput.trim()) {
          write(`\n\x1b[36m● Lead Architect\x1b[0m\n`);
          await smoothWrite(result.leadOutput.trim(), {
            writeFn: writeRaw,
            isAborted: () => isTaskAborted,
            isTTY: Boolean(process.stdout.isTTY),
          });
          write('\n');
        }
        if (result?.coderOutput && result.coderOutput.trim()) {
          write(`\n\x1b[32m● Coder\x1b[0m\n`);
          await smoothWrite(result.coderOutput.trim(), {
            writeFn: writeRaw,
            isAborted: () => isTaskAborted,
            isTTY: Boolean(process.stdout.isTTY),
          });
          write('\n');
        }
      } else if (out && out.trim()) {
        await smoothWrite(`\n${out.trim()}\n`, {
          writeFn: writeRaw,
          isAborted: () => isTaskAborted,
          isTTY: Boolean(process.stdout.isTTY),
        });
      }


      if (currentSession && result) {
        if (isTeam && result.leadOutput && result.coderOutput) {
          const leadAppended = sessionManager.appendMessage(currentSession.id, {
            role: 'assistant',
            author: 'Lead',
            content: result.leadOutput,
          });
          const coderAppended = sessionManager.appendMessage(currentSession.id, {
            role: 'assistant',
            author: 'Coder',
            content: result.coderOutput,
          });
          if (coderAppended) currentSession = coderAppended;
          else if (leadAppended) currentSession = leadAppended;
        } else if (out && out.trim()) {
          const authorTag = isTeam ? 'Team' : (isCoder ? 'Coder' : 'Lead');
          const appended = sessionManager.appendMessage(currentSession.id, {
            role: 'assistant',
            author: authorTag,
            content: out.trim(),
          });
          if (appended) currentSession = appended;
        }
      }
    } catch (err) {
      if (currentSession) {
        try {currentSession=sessionManager.appendMessage(currentSession.id,{role:'assistant',author:'KillerMax',content:isTaskAborted?'Task aborted.':String(err?.message??err),metadata:{status:isTaskAborted?'aborted':'error'}}) || currentSession;} catch {}
      }
      if (!isTaskAborted) {
        write(`\n${ACCENT}pipeline failed:${RESET} ${err?.message ?? err}`);
      }
    } finally {
      throttledDrawDock.cancel();
      stopAbortWatcher();
      if (currentSession) {
        try {
          const latest = sessionManager.getSession(currentSession.id);
          if (latest) {
            latest.status = 'idle';
            currentSession = sessionManager.saveSession(latest);
          }
        } catch (error) { write(error.message); }
        finally { releaseTaskLocks(); }
      }
      releaseTaskLocks();
      process.stdin.off('data', stdinDataHandler);
      clearTimeout(confirmAbortTimer);
      confirmAbortActive = false;
      taskController = null;
      isTaskRunning = false;
      isTeamRunning = false;
      if (!rl.closed) rl.resume();
      if (process.stdout.isTTY) {
        drawDock();
        promptOnDock();
      }
    }
  };

  const runEnsembleTask = async (prompt) => {
    if (isTaskRunning) return;
    beginSessionTask(prompt);
    taskController = new AbortController();
    stopAbortWatcher=watchSessionAbort({session:currentSession,sessionManager},()=>{isTaskAborted=true;taskController?.abort();});
    isTaskRunning = true;
    isTeamRunning = false;
    stepFormatter.clear();
    rl.pause();
    if (process.stdin.isTTY) {
      try {
        process.stdin.resume();
        process.stdin.setRawMode(true);
      } catch {}
    }
    hideCursor();

    const ensConfig = typeof config?.getEnsemble === 'function'
      ? config.getEnsemble()
      : (config?.ensemble || DEFAULT_CONFIG.ensemble);

    const budgetGuard = new BudgetGuard(ensConfig.budget || {});
    const members = ensConfig.members || [];

    const isExperimental = members.length >= 4;
    const modeTag = isExperimental ? `Exp (${members.length})` : `${members.length} CLIs`;

    if (process.stdout.isTTY) {
      drawDock(`Ensemble: Running... [${modeTag}] (Ctrl+C to abort)`);
    }

    isTaskAborted = false;
    const stdinDataHandler = (chunk) => {
      if (chunk[0] === 3) {
        handleSigint();
      } else if (chunk[0] === 15) {
        onToggleExpand();
      }
    };
    process.stdin.on('data', stdinDataHandler);



    try {
      const result = await ensembleOrchestrator.runParallel({
        prompt,
        history: recentHistory(currentSession, root), signal:taskController.signal,
        members, mode: ensConfig.mode,
        workspacePath: root,
        budgetGuard,
        skillRegistry,
        pluginManager,
      });

      if (currentSession && result?.responses) {
        const summary = result.responses.map((r) => `[${r.member.id} (${r.member.role})]:\n${r.output}`).join('\n\n');
        write(summary);
        const appended = sessionManager.appendMessage(currentSession.id, {
          role: 'assistant',
          author: 'Ensemble',
          content: summary,
          metadata: { spent: result.spent },
        });
        if (appended) {
          currentSession = appended;
        }
      }

      if (result.spent) {
        write(`\n\x1b[90m[Cost Guard] Spend: $${result.spent.usd.toFixed(4)} USD · Tokens: ~${result.spent.tokens}\x1b[0m`);
      }
    } catch (err) {
      if (currentSession) {
        try {currentSession=sessionManager.appendMessage(currentSession.id,{role:'assistant',author:'KillerMax',content:isTaskAborted?'Task aborted.':String(err?.message??err),metadata:{status:isTaskAborted?'aborted':'error'}}) || currentSession;} catch {}
      }
      if (!isTaskAborted) {
        if (err instanceof BudgetExceededError) {
          write(`\n\x1b[31m⛔ [Cost Guard Abortion]: ${err.message}\x1b[0m`);
        } else {
          write(`\n${ACCENT}ensemble failed:${RESET} ${err?.message ?? err}`);
        }
      }
    } finally {
      throttledDrawDock.cancel();
      stopAbortWatcher();
      if (currentSession) {
        try {
          const latest = sessionManager.getSession(currentSession.id);
          if (latest) {
            latest.status = 'idle';
            currentSession = sessionManager.saveSession(latest);
          }
        } catch (error) { write(error.message); }
        finally { releaseTaskLocks(); }
      }
      releaseTaskLocks();
      process.stdin.off('data', stdinDataHandler);
      clearTimeout(confirmAbortTimer);
      confirmAbortActive = false;
      taskController = null;
      isTaskRunning = false;
      if (!rl.closed) rl.resume();
      if (process.stdout.isTTY) {
        drawDock();
        promptOnDock();
      }
    }
  };

  const runDeepWorkTask = async (taskPrompt, durationStr = '15m', budgetStr = '2.00') => {
    if (isTaskRunning) return;
    beginSessionTask(taskPrompt);
    stopAbortWatcher=watchSessionAbort({session:currentSession,sessionManager},()=>{isTaskAborted=true;deepWorkEngine.abort();});
    isTaskRunning = true;
    isTeamRunning = true;
    stepFormatter.clear();
    rl.pause();
    if (process.stdin.isTTY) {
      try {
        process.stdin.resume();
        process.stdin.setRawMode(true);
      } catch {}
    }
    hideCursor();

    const durMs = parseDuration(durationStr) || (15 * 60 * 1000);
    const budgetLimit = parseFloat(budgetStr) > 0 ? parseFloat(budgetStr) : 2.00;



    if (process.stdout.isTTY) {
      drawDock(`Deep Work: Starting... [${formatTimeRemaining(durMs)} | max $${budgetLimit.toFixed(2)}]`);
    }

    isTaskAborted = false;
    const stdinDataHandler = (chunk) => {
      if (chunk[0] === 3) {
        handleSigint();
      } else if (chunk[0] === 15) {
        onToggleExpand();
      }
    };
    process.stdin.on('data', stdinDataHandler);

    try {
      const result = await deepWorkEngine.run({sessionId:currentSession.id,
        prompt: taskPrompt,
        durationMs: durMs,
        maxBudgetUsd: budgetLimit,
        workspacePath: root,
        skillRegistry,
        pluginManager,
        onLog: (msg) => {
          if (isTaskAborted) return;
          const str = typeof msg === 'string' ? msg : (msg?.message || String(msg));
          if (!str) return;
          write(str);
        },
        onProgress: (prog) => {
          if (isTaskAborted || !process.stdout.isTTY) return;
          const softTag = prog.isSoftLimit ? ' ⚠ Soft Limit' : '';
          throttledDrawDock.call(`Deep Work: ${prog.timeStr} | Rnd ${prog.round} | $${prog.spentUsd.toFixed(3)}/$${prog.maxBudgetUsd.toFixed(2)}${softTag}`);
        },
      });

      if (currentSession && result?.lastOutput) {
        write(result.lastOutput);
        const appended = sessionManager.appendMessage(currentSession.id, {
          role: 'assistant',
          author: 'DeepWork',
          content: result.lastOutput,
          metadata: { rounds: result.roundsCompleted, spent: result.spent },
        });
        if (appended) {
          currentSession = appended;
        }
      }
    } catch (err) {
      if (currentSession) {
        try {currentSession=sessionManager.appendMessage(currentSession.id,{role:'assistant',author:'KillerMax',content:isTaskAborted?'Task aborted.':String(err?.message??err),metadata:{status:isTaskAborted?'aborted':'error'}}) || currentSession;} catch {}
      }
      if (!isTaskAborted) {
        write(`\n${ACCENT}deepwork failed:${RESET} ${err?.message ?? err}`);
      }
    } finally {
      throttledDrawDock.cancel();
      stopAbortWatcher();
      if (currentSession) {
        try {
          const latest = sessionManager.getSession(currentSession.id);
          if (latest) {
            latest.status = 'idle';
            currentSession = sessionManager.saveSession(latest);
          }
        } catch (error) { write(error.message); }
        finally { releaseTaskLocks(); }
      }
      releaseTaskLocks();
      process.stdin.off('data', stdinDataHandler);
      clearTimeout(confirmAbortTimer);
      confirmAbortActive = false;
      taskController = null;
      isTaskRunning = false;
      isTeamRunning = false;
      if (!rl.closed) rl.resume();
      if (process.stdout.isTTY) {
        drawDock();
        promptOnDock();
      }
    }
  };

  const listRoles = () => {
    const names = Object.keys(roleMap(config));
    if (!names.length) {
      write(`${DIM}no roles configured${RESET}`);
      return;
    }
    const rows = names.map((name) => {
      const role = roleSummary(config, name);
      const preview = role.prompt ? role.prompt.replace(/\s+/g, ' ').slice(0, 60) : '';
      return [name, `${role.tool}/${role.model}${preview ? ` — ${preview}` : ''}`];
    });
    write(formatTable(rows));
  };

  const updateRole = async ({ name, tool, model, prompt }) => {
    if (typeof config?.setRole === 'function') {
      if (prompt === undefined) {
        await config.setRole(name, tool, model);
      } else {
        await config.addCustomRole(name, tool, model, prompt);
      }
    } else {
      roleMap(config)[name] = {
        ...roleEntry(config, name),
        tool,
        model,
        ...(prompt === undefined ? {} : { prompt }),
      };
      await persist();
    }
    write(`${ACCENT}role ${name} ${prompt === undefined ? 'updated' : 'added'}${RESET}`);
  };

  const updatePrompt = async (name, text) => {
    if (typeof config?.setPrompt === 'function') {
      await config.setPrompt(name, text);
    } else {
      roleMap(config)[name] = { ...roleEntry(config, name), prompt: text };
      await persist();
    }
    write(`${ACCENT}prompt for ${name} updated${RESET}`);
  };

  const handle = async (raw) => {
    const line = String(raw ?? '').trim();
    if (!line) {
      return;
    }

    config.refresh?.();
    if (!line.startsWith('/')) {
      const detected = detectTargetRole(line, config);
      const target = detected?.target || activeTarget || 'lead';
      const promptText = detected?.cleanPrompt || line;
      await runTask(promptText, target);
      write('');
      return;
    }

    const command = line.split(/\s+/, 1)[0].toLowerCase();
    const rest = line.slice(command.length).trim();

    switch (command) {
      case '/help': {
        write(`\n${formatTable(HELP_ROWS)}`);
        break;
      }

      case '/coder':
      case '/c': {
        if (!rest) {
          activeTarget = 'coder';
          write(`\x1b[32m✔ Активный собеседник: Coder (${roleTag(roleSummary(config, 'coder')).tool})\x1b[0m`);
          promptOnDock();
          break;
        }
        await runTask(rest, 'coder');
        write('');
        break;
      }

      case '/lead':
      case '/l': {
        if (!rest) {
          activeTarget = 'lead';
          write(`\x1b[36m✔ Активный собеседник: Lead (${roleTag(roleSummary(config, 'lead')).tool})\x1b[0m`);
          promptOnDock();
          break;
        }
        await runTask(rest, 'lead');
        write('');
        break;
      }

      case '/target':
      case '/to': {
        const t = rest.toLowerCase();
        if (t === 'coder' || t === 'c') {
          activeTarget = 'coder';
          write(`\x1b[32m✔ Активный собеседник переключен на: Coder (${roleTag(roleSummary(config, 'coder')).tool})\x1b[0m`);
        } else if (t === 'team' || t === 't') {
          activeTarget = 'team';
          write(`\x1b[33m✔ Активный режим переключен на: Team (Lead -> Coder)\x1b[0m`);
        } else if (t === 'lead' || t === 'l') {
          activeTarget = 'lead';
          write(`\x1b[36m✔ Активный собеседник переключен на: Lead (${roleTag(roleSummary(config, 'lead')).tool})\x1b[0m`);
        } else {
          write(`${DIM}usage: /target [lead|coder|team] (текущий: ${activeTarget})${RESET}`);
        }
        promptOnDock();
        break;
      }

      case '/setup':
      case '/roles':
      case '/config': {
        if (process.stdout.isTTY) {
          await openRoleModal('roles');
          return;
        }
        listRoles();
        break;
      }

      case '/role': {
        if (!rest) {
          if (process.stdout.isTTY) {
            await openRoleModal('roles');
            return;
          }
          listRoles();
          break;
        }
        const addMatch = rest.match(/^add\s+(\S+)\s+(\S+)\s+(\S+)\s+([\s\S]+)$/);
        const setMatch = rest.match(/^set\s+(\S+)\s+(\S+)\s+(\S+)$/);
        if (addMatch) {
          const [, name, tool, model, prompt] = addMatch;
          try {
            await updateRole({ name, tool, model, prompt: prompt.trim() });
          } catch (err) {
            write(`${ACCENT}role add failed:${RESET} ${err?.message ?? err}`);
          }
        } else if (setMatch) {
          const [, name, tool, model] = setMatch;
          try {
            await updateRole({ name, tool, model });
          } catch (err) {
            write(`${ACCENT}role update failed:${RESET} ${err?.message ?? err}`);
          }
        } else {
          write(`${DIM}usage: /role | /role set <role> <tool> <model> | /role add <role> <tool> <model> <prompt>${RESET}`);
        }
        break;
      }

      case '/prompt': {
        const getMatch = rest.match(/^get\s+(\S+)$/);
        const setMatch = rest.match(/^set\s+(\S+)\s+([\s\S]+)$/);
        if (getMatch) {
          const name = getMatch[1];
          const role = roleEntry(config, name);
          if (!Object.keys(role).length) {
            write(`${DIM}unknown role: ${name}${RESET}`);
          } else {
            write(role.prompt ? role.prompt : `${DIM}(empty prompt)${RESET}`);
          }
        } else if (setMatch) {
          const [, name, text] = setMatch;
          try {
            await updatePrompt(name, text.trim());
          } catch (err) {
            write(`${ACCENT}prompt update failed:${RESET} ${err?.message ?? err}`);
          }
        } else {
          write(`${DIM}usage: /prompt get <role> | /prompt set <role> <text>${RESET}`);
        }
        break;
      }

      case '/skills': {
        const list = skillRegistry.list();
        if (!list.length) {
          write(`${DIM}No universal skills found in ~/.killermax/skills or .killermax/skills${RESET}`);
        } else {
          write(`\x1b[1mUniversal Skills (${list.length}):\x1b[0m`);
          const rows = list.map((s) => [
            `\x1b[36m${s.name}\x1b[0m`,
            `\x1b[90m(${s.scope})\x1b[0m ${s.description || 'no description'}${s.triggers.length ? ` \x1b[33m[${s.triggers.join(', ')}]\x1b[0m` : ''}`,
          ]);
          write(formatTable(rows));
        }
        break;
      }

      case '/plugins': {
        const list = pluginManager.list();
        if (!list.length) {
          write(`${DIM}No plugins found in ~/.killermax/plugins or .killermax/plugins${RESET}`);
        } else {
          write(`\x1b[1mInstalled Plugins (${list.length}):\x1b[0m`);
          const rows = list.map((p) => {
            const cmds = p.manifest.commands ? Object.keys(p.manifest.commands).join(', ') : 'none';
            return [
              `\x1b[32m${p.name}\x1b[0m \x1b[90mv${p.version} (${p.scope})\x1b[0m`,
              `${p.description || 'no description'} \x1b[90m(commands: ${cmds})\x1b[0m`,
            ];
          });
          write(formatTable(rows));
        }
        break;
      }

      case '/usage':
      case '/quota': {
        if (process.stdout.isTTY) {
          await openUsageModal();
          return;
        }
        for (const l of usageModal.getLines(getCols())) {
          write(l);
        }
        break;
      }

      case '/models': {
        if (process.stdout.isTTY) {
          await openModelPicker('lead');
          return;
        }
        await listModels({ registry, write: writeRaw });
        break;
      }

      case '/status': {
        await showStatus({ registry, config, workspacePath: root, write: writeRaw });
        break;
      }

      case '/browse': {
        if (!rest) {
          write(`${DIM}usage: /browse <url>${RESET}`);
          break;
        }
        try {
          const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
          write(`\x1b[36m● Fetching ${rest} via stealth browser...\x1b[0m`);
          const md = await getCamoufoxBrowser().fetchUrl(rest);
          write(`\n${md}\n`);
        } catch (err) {
          write(`\x1b[31mError fetching URL: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/docs': {
        if (!rest) {
          write(`${DIM}usage: /docs <package or query>${RESET}`);
          break;
        }
        try {
          const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
          write(`\x1b[36m● Searching live documentation for "${rest}"...\x1b[0m`);
          const md = await getCamoufoxBrowser().getDocs(rest);
          write(`\n${md}\n`);
        } catch (err) {
          write(`\x1b[31mError fetching docs: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/search': {
        if (!rest) {
          write(`${DIM}usage: /search <query>${RESET}`);
          break;
        }
        try {
          const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
          write(`\x1b[36m● Stealth search: "${rest}"...\x1b[0m`);
          const items = await getCamoufoxBrowser().search(rest);
          if (!items.length) {
            write('No results found.');
          } else {
            for (const item of items) {
              write(`• \x1b[1m${item.title}\x1b[0m\n  \x1b[34m${item.url}\x1b[0m\n  ${item.snippet}\n`);
            }
          }
        } catch (err) {
          write(`\x1b[31mSearch error: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/checkpoint':
      case '/cp': {
        try {
          const { getGitSandbox } = await import('../git/sandbox.js');
          const sandbox = getGitSandbox(root);
          const cp = sandbox.createCheckpoint(rest || 'manual');
          write(`\x1b[32m✔ Снимок #${cp.id} сохранён: "${cp.label}"\x1b[0m`);
        } catch (err) {
          write(`\x1b[31mОшибка создания снимка: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/checkpoints': {
        try {
          const { getGitSandbox } = await import('../git/sandbox.js');
          const sandbox = getGitSandbox(root);
          const list = sandbox.listCheckpoints();
          if (!list.length) {
            write('Снимков пока нет. Создайте первый: /checkpoint [имя]');
          } else {
            write(`\x1b[1mСохранённые снимки (${list.length}):\x1b[0m`);
            for (const c of list) {
              write(`  • \x1b[36m#${c.id}\x1b[0m [${c.timestamp}] ${c.label} (${c.filesChanged} файлов)`);
            }
          }
        } catch (err) {
          write(`\x1b[31mОшибка: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/undo': {
        try {
          const { getGitSandbox } = await import('../git/sandbox.js');
          const sandbox = getGitSandbox(root);
          const res = sandbox.undo(rest.trim() || null);
          write(`\x1b[32m✔ Откат выполнен к снимку #${res.checkpointId} ("${res.label}"). Предыдущее состояние в #${res.backupId}.\x1b[0m`);
        } catch (err) {
          write(`\x1b[31mОшибка отката: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/judge':
      case '/audit': {
        try {
          const { runCheck } = await import('./checks.js');
          write((await runCheck(command.slice(1),root)).text);
        } catch (error) { write(error.message); }
        break;
      }

      case '/diff': {
        try {
          const { getGitSandbox } = await import('../git/sandbox.js');
          const sandbox = getGitSandbox(root);
          const diffOutput = sandbox.getDiff(rest.trim() || null);
          if (!diffOutput.trim()) {
            write('Рабочая копия чистая, изменений нет.');
          } else {
            write(`\n${diffOutput}\n`);
          }
        } catch (err) {
          write(`\x1b[31mОшибка: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/browser': {
        const sub = rest.toLowerCase().trim();
        try {
          const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
          const browser = getCamoufoxBrowser();
          if (sub === 'fetch' || sub === 'install') {
            write('Fetching Camoufox browser binary (this may take a few minutes)...');
            await browser.fetchBinary((msg) => write(msg));
            write('\x1b[32m✔ Camoufox browser binary ready!\x1b[0m');
          } else {
            const status = await browser.getStatus();
            write(`Camoufox Status:
  Engine: ${status.engine}
  Available: ${status.available ? '✔ Yes' : '✘ No (light fallback active)'}
  Binary: ${status.binaryPath || 'not downloaded (run kil browser fetch)'}
  Cache items: ${status.cacheCount} (${status.cacheSize} bytes)`);
          }
        } catch (err) {
          write(`\x1b[31mBrowser error: ${err.message}\x1b[0m`);
        }
        break;
      }

      case '/team': {
        if (!rest) {
          write(`${DIM}usage: /team <task>${RESET}`);
        } else {
          await runTask(rest, true);
        }
        break;
      }

      case '/ensemble':
      case '/swarm':
      case '/unite': {
        const ensConfig = typeof config?.getEnsemble === 'function'
          ? config.getEnsemble()
          : (config?.ensemble || DEFAULT_CONFIG.ensemble);

        if ((!rest || rest === 'setup' || rest === 'config' || rest === 'window') && process.stdout.isTTY) {
          await openRoleModal('ensemble');
          return;
        }

        if (!rest || rest === 'status') {
          const members = ensConfig.members || [];
          const isExp = members.length >= 4;
          write(`\x1b[1mCLI Ensemble Engine (${members.length} active engines · Mode: ${ensConfig.mode || 'parallel'})\x1b[0m`);
          if (isExp) {
            write(`\x1b[33m⚠ [EXPERIMENTAL MODE: 4-5 engines active. Increased resource & rate-limit risk]\x1b[0m`);
          }
          const b = ensConfig.budget || {};
          write(`\x1b[90mBudget Guard: max $${Number(b.maxUsd ?? 0.10).toFixed(2)} USD | max ${b.maxTokens ?? 50000} tokens | enforce: ${b.enforceBudget !== false}\x1b[0m\n`);
          const rows = members.map((m) => [
            `\x1b[36m${m.id}\x1b[0m \x1b[90m(${m.role})\x1b[0m`,
            `${m.tool} / ${m.model}`,
            m.prompt ? m.prompt.replace(/\s+/g, ' ').slice(0, 50) + (m.prompt.length > 50 ? '...' : '') : '\x1b[90m(default prompt)\x1b[0m',
          ]);
          write(formatTable(rows));
          write(`\n${DIM}Commands: /ensemble run <task> | /ensemble set <tool1,tool2,...> | /ensemble budget <usd> [tokens] | /ensemble mode <parallel|consensus>${RESET}`);
          break;
        }

        const sub = rest.split(/\s+/, 1)[0].toLowerCase();
        const subRest = rest.slice(sub.length).trim();

        if (sub === 'run') {
          if (!subRest) {
            write(`${DIM}usage: /ensemble run <task>${RESET}`);
          } else {
            await runEnsembleTask(subRest);
          }
        } else if (sub === 'set') {
          if (!subRest) {
            write(`${DIM}usage: /ensemble set <tool1,tool2,...> (e.g. /ensemble set agy,claude,cursor)${RESET}`);
            break;
          }
          const toolNames = subRest.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
          if (toolNames.length < 2) {
            write(`${ACCENT}error:${RESET} Ensemble requires at least 2 CLI tools (received ${toolNames.length})`);
            break;
          }
          if (toolNames.length > 5) {
            write(`${ACCENT}error:${RESET} Ensemble allows maximum 5 CLI engines (received ${toolNames.length})`);
            break;
          }
          const newMembers = [];
          for (let i = 0; i < toolNames.length; i++) {
            const t = toolNames[i];
            const adapter = registry ? registry.get(t) : null;
            if (!adapter) {
              write(`${ACCENT}error:${RESET} Unknown CLI adapter tool: "${t}"`);
              return;
            }
            const defaultModel = adapter.defaultModel || 'default';
            const roleName = i === 0 ? 'lead' : (i === 1 ? 'coder' : (i === 2 ? 'reviewer' : `specialist-${i + 1}`));
            newMembers.push({
              id: `${t}-${i + 1}`,
              role: roleName,
              tool: t,
              model: defaultModel,
              prompt: `You are ${roleName.toUpperCase()} in the CLI ensemble. Collaborate on task.`,
            });
          }
          if (typeof config?.setEnsembleMembers === 'function') {
            await config.setEnsembleMembers(newMembers);
          } else {
            ensConfig.members = newMembers;
            await persist();
          }
          const isExp = newMembers.length >= 4;
          write(`\x1b[32m✔ Ensemble updated with ${newMembers.length} engines: ${toolNames.join(', ')}\x1b[0m`);
          if (isExp) {
            write(`\x1b[33m⚠ [EXPERIMENTAL MODE: ${newMembers.length} engines active. Use with care]\x1b[0m`);
          }
        } else if (sub === 'budget') {
          const parts = subRest.split(/\s+/);
          const usd = parseFloat(parts[0]);
          const tokens = parts[1] ? parseInt(parts[1], 10) : undefined;
          if (isNaN(usd) || usd < 0) {
            write(`${DIM}usage: /ensemble budget <maxUsd> [maxTokens] (e.g. /ensemble budget 0.05 30000)${RESET}`);
            break;
          }
          if (typeof config?.setEnsembleBudget === 'function') {
            await config.setEnsembleBudget({ maxUsd: usd, maxTokens: tokens });
          } else {
            ensConfig.budget = { ...ensConfig.budget, maxUsd: usd, ...(tokens ? { maxTokens: tokens } : {}) };
            await persist();
          }
          write(`\x1b[32m✔ Ensemble budget limit set: $${usd.toFixed(2)} USD${tokens ? `, ${tokens} tokens` : ''}\x1b[0m`);
        } else if (sub === 'mode') {
          const modeVal = subRest.toLowerCase();
          if (modeVal !== 'parallel' && modeVal !== 'consensus') {
            write(`${DIM}usage: /ensemble mode <parallel|consensus>${RESET}`);
            break;
          }
          if (typeof config?.setEnsemble === 'function') {
            await config.setEnsemble({ mode: modeVal });
          } else {
            ensConfig.mode = modeVal;
            await persist();
          }
          write(`\x1b[32m✔ Ensemble mode set to: ${modeVal}\x1b[0m`);
        } else if (sub === 'add') {
          const match = subRest.match(/^(\S+)\s+(\S+)\s+(\S+)(?:\s+([\s\S]+))?$/);
          if (!match) {
            write(`${DIM}usage: /ensemble add <role> <tool> <model> [prompt]${RESET}`);
            break;
          }
          const [, rName, rTool, rModel, rPrompt] = match;
          const newMember = {
            id: `${rTool}-${Date.now().toString().slice(-4)}`,
            role: rName,
            tool: rTool,
            model: rModel,
            prompt: rPrompt ? rPrompt.trim() : `You are ${rName}.`,
          };
          try {
            if (typeof config?.addEnsembleMember === 'function') {
              await config.addEnsembleMember(newMember);
            }
            write(`\x1b[32m✔ Added ensemble member: ${rName} (${rTool}/${rModel})\x1b[0m`);
          } catch (err) {
            write(`${ACCENT}failed to add member:${RESET} ${err?.message ?? err}`);
          }
        } else if (sub === 'remove') {
          if (!subRest) {
            write(`${DIM}usage: /ensemble remove <id>${RESET}`);
            break;
          }
          try {
            if (typeof config?.removeEnsembleMember === 'function') {
              await config.removeEnsembleMember(subRest.trim());
            }
            write(`\x1b[32m✔ Removed ensemble member: ${subRest}\x1b[0m`);
          } catch (err) {
            write(`${ACCENT}failed to remove member:${RESET} ${err?.message ?? err}`);
          }
        } else {
          // If user just typed "/ensemble <task>" directly, treat it as "/ensemble run <task>"
          await runEnsembleTask(rest);
        }
        break;
      }

      case '/connections': {
        const {checkTeamConnectivity,printConnectivity}=await import('../adapters/connectivity.js');
        write(printConnectivity(await checkTeamConnectivity(config,registry,{cwd:root})));
        break;
      }
      case '/connect': {
        const {listLoginSpecs}=await import('../adapters/login.js');
        write('Connect an engine in a separate terminal; no credentials are entered into MAX.');
        for(const spec of listLoginSpecs())write('  kil connect '+spec.tool+' - '+spec.displayCommand);
        write('Then run /connections to verify metadata and /setup to select roles and models.');
        break;
      }
      case '/stop': {
        const session=currentSession || sessionManager.getLastSession({currentWorkspace:true});
        const requested=session&&requestSessionAbort({session,sessionManager});
        write(requested?'Stop requested for shared task.':'No active shared task.');
        break;
      }

      case '/sync': {
        const latest = currentSession ? sessionManager.getSession(currentSession.id) : sessionManager.getLastSession({currentWorkspace:true});
        if (latest) restoreAndDisplaySession(latest);
        else {currentSession=null;write('No shared session in this workspace.');}
        break;
      }

      case '/new': {
        currentSession = null;
        write(`\x1b[32m✔ Начата новая сессия диалога\x1b[0m`);
        break;
      }

      case '/durer':
      case '/dr':
      case '/sessions': {
        if (process.stdout.isTTY) {
          await openDurerModal();
          return;
        }
        const sessions = sessionManager.listSessions().filter(s => s.isCurrentWorkspace !== false);
        if (!sessions.length) {
          write(`${DIM}Архив диалогов пуст${RESET}`);
        } else {
          write(`\x1b[1m✦ ALBRECHT DÜRER ARCHIVES (${sessions.length} диалогов) ✦\x1b[0m`);
          const rows = sessions.map((s) => [
            `\x1b[36m${s.id}\x1b[0m`,
            `\x1b[1m${s.title}\x1b[0m \x1b[90m(${s.messageCount} сообщ. · ${s.updatedAt?.slice(0, 16) || ''})\x1b[0m`,
          ]);
          write(formatTable(rows));
        }
        break;
      }

      case '/open':
      case '/load':
      case '/restore': {
        if (!rest) {
          if (process.stdout.isTTY) {
            await openDurerModal();
            return;
          }
          write(`${DIM}usage: /open <session-id>${RESET}`);
          break;
        }
        const target = sessionManager.getSession(rest.trim());
        if (!target) {
          write(`${ACCENT}error:${RESET} Диалог "${rest.trim()}" не найден.`);
          break;
        }
        restoreAndDisplaySession(target);
        return;
      }

      case '/deepwork': {
        if (!rest) {
          write(`${DIM}usage: /deepwork <duration> [budgetUsd] <task> (e.g. /deepwork 30m 2.00 Разработай мод NeoForge)${RESET}`);
          break;
        }
        const parts = rest.split(/\s+/);
        const durStr = parts[0];
        let budgetStr = '2.00';
        let taskStr = '';
        if (parts.length > 2 && !isNaN(parseFloat(parts[1])) && parseFloat(parts[1]) > 0) {
          budgetStr = parts[1];
          taskStr = parts.slice(2).join(' ').trim();
        } else {
          taskStr = parts.slice(1).join(' ').trim();
        }
        if (!parseDuration(durStr)) {
          write(`${ACCENT}error:${RESET} Invalid duration format "${durStr}". Use e.g. 15m, 30m, 1h, 2h.`);
          break;
        }
        if (!taskStr) {
          write(`${DIM}usage: /deepwork <duration> [budgetUsd] <task>${RESET}`);
          break;
        }
        await runDeepWorkTask(taskStr, durStr, budgetStr);
        break;
      }

      case '/clear': {
        if (modelPicker.isOpen) {
          closeModelPickerAndRestoreDock();
        }
        if (menu.isOpen) {
          menu.close();
        }
        clearLog();
        banner();
        drawDock();
        promptOnDock();
        return;
      }

      case '/exit': {
        explicitExit = true;
        rl.close();
        return;
      }

      default: {
        try {
          const pluginResult = await pluginManager.executeCommand(command, {
            args: rest,
            prompt: rest,
            config,
            registry,
            workspacePath: root,
            write,
          });
          if (pluginResult !== null && pluginResult !== false && pluginResult !== undefined) {
            break;
          }
        } catch (err) {
          write(`${ACCENT}plugin command failed:${RESET} ${err?.message ?? err}`);
          break;
        }
        write(`${ACCENT}unknown command:${RESET} ${command} ${DIM}(try /help)${RESET}`);
      }
    }

    write('');
  };

  let queue = Promise.resolve();
  // Readline can emit multiple lines before /exit reaches the promise queue.
  // Track explicit termination separately from EOF so piped commands before exit still run.
  let explicitExit = false;

  rl.on('line', (line) => {
    hideCursor();
    if (durerModal.isOpen) {
      closeDurerModalAndRestoreDock();
    }
    if (roleModal.isOpen) {
      closeRoleModalAndRestoreDock();
    }
    if (usageModal.isOpen) {
      closeUsageModalAndRestoreDock();
    }
    if (modelPicker.isOpen) {
      closeModelPickerAndRestoreDock();
    }
    if (menu.isOpen) {
      closeMenuAndRestoreDock();
    }
    queue = queue.then(async () => {
      if (explicitExit) return;
      const trimmed = String(line ?? '').trim();
      if (!trimmed) {
        promptOnDock();
        return;
      }
      appendHistory(trimmed);
      if (trimmed === '/durer' || trimmed === '/dr' || trimmed === '/sessions') {
        if (process.stdout.isTTY) {
          rl.line = '';
          rl.cursor = 0;
          await openDurerModal();
          return;
        }
      }
      if (trimmed === '/setup' || trimmed === '/roles' || trimmed === '/config') {
        if (process.stdout.isTTY) {
          rl.line = '';
          rl.cursor = 0;
          await openRoleModal('roles');
          return;
        }
      }
      if (trimmed === '/ensemble' || trimmed === '/ensemble setup' || trimmed === '/ensemble config') {
        if (process.stdout.isTTY) {
          rl.line = '';
          rl.cursor = 0;
          await openRoleModal('ensemble');
          return;
        }
      }
      if (trimmed === '/usage' || trimmed === '/quota') {
        if (process.stdout.isTTY) {
          rl.line = '';
          rl.cursor = 0;
          await openUsageModal();
          return;
        }
        await usageModal.open();
        for (const l of usageModal.getLines(getCols())) write(l);
        usageModal.close();
        if (!rl.closed) rl.prompt();
        return;
      }
      if (trimmed === '/models' || trimmed.startsWith('/models ')) {
        const parts = trimmed.split(/\s+/);
        const targetRole = parts[1] === 'coder' ? 'coder' : 'lead';
        if (process.stdout.isTTY) {
          rl.line = '';
          rl.cursor = 0;
          await openModelPicker(targetRole);
          return;
        }
        await listModels({ registry, write: writeRaw });
        if (!rl.closed) rl.prompt();
        return;
      }
      if (process.stdout.isTTY) {
        write(getSep());
        write(PROMPT()+trimmed+'\n');
        const isTeam = trimmed.startsWith('/team');
        drawDock(trimmed.startsWith('/') && !isTeam ? 'Running command...' : isTeam ? 'Team: Running... (Ctrl+C to abort)' : 'Running... (Ctrl+C to abort)');
      }
      await extensionsReady;
      await handle(trimmed);
      if (rl.closed) return;
      if (process.stdout.isTTY) {
        drawDock();
        promptOnDock();
      } else {
        if (!rl.closed) rl.prompt();
      }
    }).catch((err) => {
      write(`${ACCENT}error:${RESET} ${err?.message ?? err}`);
      if (process.stdout.isTTY) {
        drawDock();
        promptOnDock();
      } else {
        if (!rl.closed) rl.prompt();
      }
    });
  });

  rl.on('SIGINT', () => {
    handleSigint();
  });

  onResize = () => {
    if (!process.stdout.isTTY || rl.closed) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (rl.closed) return;
      const row=Math.min(previousDockTop,Math.max(1,getRows()-getDockHeight()+1));
      resetMargins();
      process.stdout.write('\x1b['+row+';1H\x1b[0J');
      initMargins();
      viewportRow=Math.min(viewportRow,getLogBottom());
      viewportCol=Math.min(viewportCol,getCols());
      if (isTaskRunning) drawDock(isTeamRunning ? 'Team: Running... (Ctrl+C to abort)' : 'Running... (Ctrl+C to abort)');
      else { renderCurrentDock(); if (!(durerModal.isOpen || roleModal.isOpen || usageModal.isOpen || modelPicker.isOpen || menu.isOpen)) { rl._refreshLine?.(); showCursor(); } }
    }, 60);
  };

  if (process.stdout.isTTY) {
    process.stdout.on('resize', onResize);
  }

  const onExit = () => {
    showCursor();
    releaseTaskLocks();
  };
  process.on('exit', onExit);

  rl.on('close', () => {
    clearTimeout(resizeTimer);
    if (process.stdout.isTTY) {
      process.stdout.off('resize', onResize);
    }
    // EOF/terminal close requests cancellation. Keep leases until the task
    // actually drains; otherwise a second MAX could edit during cleanup.
    if(isTaskRunning){if(tty){isTaskAborted=true;taskController?.abort();deepWorkEngine.abort();}}
    else{process.off('exit', onExit);releaseTaskLocks();}
    shutdown();
    process.exitCode = 0;
  });

  clearLog();
  banner();

  if (continueLast && currentSession) {
    restoreAndDisplaySession(currentSession);
  } else {
    drawDock();
    promptOnDock();
  }

  if (process.stdout.isTTY) {
    syncTimer=setInterval(()=>{
      if(rl.closed || isTaskRunning || menu.isOpen || roleModal.isOpen || modelPicker.isOpen || usageModal.isOpen || durerModal.isOpen) return;
      try {
        if(config.refresh?.()) drawDock();
        if(!currentSession) return;
        const latest=sessionManager.getSession(currentSession.id);
        if(!latest) {currentSession=null;write('Session deleted in another MAX window.');promptOnDock();return;}
        if(latest.updatedAt===currentSession.updatedAt && latest.messages.length===currentSession.messages.length) return;
        const oldIds=new Set(currentSession.messages.map(m=>m.id));
        const added=latest.messages.filter(m=>!oldIds.has(m.id));
        const reset=latest.messages.length<currentSession.messages.length;
        currentSession=latest;
        if(reset) write('Shared session history was reset in another MAX window.');
        for(const m of added) write('[MAX shared] '+(m.author||m.role)+': '+m.content);
        if(reset || added.length) promptOnDock();
      } catch(error) { /* retry on next command or tick */ }
    },1200);
    syncTimer.unref?.();
  }

  if (openDurer && process.stdout.isTTY) {
    openDurerModal();
  }

  return rl;
}

export default startRepl;
export { splitModel, roleTag };

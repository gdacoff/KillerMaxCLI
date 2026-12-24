import http from 'node:http';
import { URL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { SessionManager } from '../session/manager.js';
import { requestSessionAbort } from '../session/processLock.js';
import {claimWorkspaceLock,releaseWorkspaceLock,workspaceLocked} from '../session/workspaceLock.js';
import { GitSandbox } from '../git/sandbox.js';
import { CodeCourt } from '../court/codeCourt.js';
import { TestWatchdog } from '../court/testWatchdog.js';
import { ConfigManager } from '../config.js';
import registry from '../adapters/registry.js';
import { checkTeamConnectivity, checkCliAuthentication, catalogKind, cachedModelStatus, cachedReasoning, cachedCodexAccount, assertReasoningLevel } from '../adapters/connectivity.js';
import { canonicalTool, listLoginSpecs, assertLoginTool, openLoginTerminal } from '../adapters/login.js';
import { runTask } from './taskRunner.js';
import { writeJson } from '../atomic.js';
import { COMMANDS } from '../cli/commandMenu.js';
import { ModelPicker, formatModelDisplayName, EFFORTS, EFFORT_DESCRIPTIONS, DEFAULT_LEAD_MODELS, DEFAULT_CODER_MODELS } from '../cli/modelPicker.js';
import { DEFAULT_TOOL_MODELS } from '../cli/roleModal.js';
import { UsageModal, formatCountdown } from '../cli/usageModal.js';
import { SkillRegistry } from '../skills/registry.js';
import { PluginManager } from '../plugins/manager.js';
import { DeepWorkEngine } from '../orchestrator/deepWork.js';
import { readDeepWorkState } from '../orchestrator/deepWorkState.js';
import { runRecorded } from '../session/run.js';

const ANSI_REGEX = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g;

export function stripAnsi(str) {
  if (typeof str !== 'string') return '';
  return str.replace(ANSI_REGEX, '');
}

export function toolToEngine(tool = '') {
  const t = String(tool || '').toLowerCase().trim();
  if (t === 'agy' || t === 'antigravity') return 'Antigravity';
  if (t === 'opencode') return 'OpenCode';
  if (t === 'deepseek' || t === 'dsh' || t === 'deepseek-harness') return 'OpenCode';
  if (t === 'claude' || t === 'claudecode') return 'Claude Code';
  if (t === 'codex') return 'Codex';
  if (t === 'cursor') return 'Cursor Agent';
  if (t === 'copilot') return 'Copilot CLI';
  if (t === 'kimi') return 'Kimi Work CLI';
  return tool ? String(tool) : 'Antigravity';
}

export function engineToTool(engine = '') {
  const e=typeof engine==='string'?engine.trim().toLowerCase():'';
  const labels={'claude code':'claude',claudecode:'claude','cursor agent':'cursor','copilot cli':'copilot','github copilot':'copilot','kimi work cli':'kimi','deepseek':'opencode','deepseek-harness':'opencode',dsh:'opencode'};
  return canonicalTool(e) || (Object.hasOwn(labels,e)?labels[e]:null);
}

export const CLI_ENGINES = [
  'Antigravity',
  'OpenCode',
  'Claude Code',
  'Codex',
  'Cursor Agent',
  'Copilot CLI',
  'Kimi Work CLI',
];

export const DEFAULT_CLI_MODELS = {
  Antigravity: 'gemini-3.8-flash-high',
  OpenCode: 'opencode/deepseek-v4.1-flash-free',
  'Claude Code': 'claude-3-7-sonnet',
  Codex: 'default',
  'Cursor Agent': 'auto',
  'Copilot CLI': 'gpt-4o',
  'Kimi Work CLI': 'kimi-k2.5',
};

export function roleTitle(name = '', custom = false) {
  const n = String(name || '').toLowerCase().trim();
  if (n === 'lead') return 'Lead Architect';
  if (n === 'coder') return 'Autonomous Coder';
  if (n === 'reviewer') return 'Code Reviewer';
  if (n === 'security') return 'Security Auditor';
  if (n === 'qa' || n === 'tester') return 'E2E & Test Runner';
  if (n === 'architect') return 'System Architect';
  if (n === 'frontend') return 'Frontend Designer';
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Агент';
}

export function updateRoleInConfig(cfg, roleName, data) {
  if (!data || typeof data !== 'object') return;
  const current = cfg.getRole(roleName) || {};
  if(!data.tool&&Object.hasOwn(data,'cli')&&data.cli&&!engineToTool(data.cli))throw Object.assign(new Error('Unknown CLI selection; role was not changed.'),{statusCode:400});
  const tool =
    typeof data.tool === 'string' && data.tool.trim()
      ? data.tool.trim()
      : (data.cli ? engineToTool(data.cli) : null) || current.tool || (roleName === 'lead' ? 'agy' : 'opencode');
  const model =
    typeof data.model === 'string' && data.model.trim()
      ? data.model.trim()
      : tool===current.tool?(current.model||'default'):'default';
  cfg.setRole(roleName, tool, model);
  if(Object.hasOwn(data,"reasoningEffort"))cfg.setReasoningEffort(roleName,data.reasoningEffort);
  if (typeof data.prompt === 'string') {
    cfg.setPrompt(roleName, data.prompt);
  }
}

export function updateCustomRoleInConfig(cfg, roleName, data) {
  if (!data || typeof data !== 'object') return;
  const current=cfg.getRole(roleName)||{};
  if(!data.tool&&Object.hasOwn(data,'cli')&&data.cli&&!engineToTool(data.cli))throw Object.assign(new Error('Unknown CLI selection; role was not changed.'),{statusCode:400});
  const tool =
    typeof data.tool === 'string' && data.tool.trim()
      ? data.tool.trim()
      : (data.cli ? engineToTool(data.cli) : null) || current.tool || 'opencode';
  const model =
    typeof data.model === 'string' && data.model.trim()
      ? data.model.trim()
      : tool===current.tool?(current.model||'default'):'default';
  const prompt = typeof data.prompt === 'string' ? data.prompt : (current.prompt||'');
  cfg.ensureLoaded();
  if (cfg.getRole(roleName)) {
    cfg.setRole(roleName, tool, model);
    cfg.setPrompt(roleName, prompt);
  } else cfg.addCustomRole(roleName, tool, model, prompt);
  if (typeof data.title === 'string' && data.title.trim()) {
    cfg.findRoleRef(roleName).title = data.title.trim().slice(0, 100);
  }
}

export function buildModelDescriptor(rawModel, role = 'coder', configRole = null) {
  const m = typeof rawModel === 'string' ? rawModel : (rawModel?.id || rawModel?.name || '');
  const lower = m.toLowerCase();

  // 1. Determine engine
  let engine = '';
  if(configRole?.tool)engine=toolToEngine(configRole.tool);
  else if (
    lower.startsWith('opencode/') ||
    lower.includes('-free') ||
    lower.includes('free-') ||
    lower === 'opencode'
  ) {
    engine = 'OpenCode';
  } else if (
    lower.startsWith('deepseek/') ||
    lower.includes('deepseek-flash') ||
    lower.includes('deepseek-v4-pro') ||
    lower.includes('deepseek-harness')
  ) {
    engine = 'OpenCode';
  } else if (lower.startsWith('gemini-') || lower.startsWith('gpt-oss-')) {
    engine = 'Antigravity';
  } else if (lower.startsWith('claude-')) {
    engine = configRole?.tool === 'claude' ? 'Claude Code' : 'Antigravity';
  } else if (lower.startsWith('codex') || lower.includes('codex/')) {
    engine = 'Codex';
  } else if (lower.startsWith('cursor') || lower.includes('cursor/')) {
    engine = 'Cursor Agent';
  } else if (lower.startsWith('copilot') || lower.includes('copilot/')) {
    engine = 'Copilot CLI';
  } else if (lower.startsWith('kimi') || lower.includes('kimi/')) {
    engine = 'Kimi Work CLI';
  } else if (configRole?.tool) {
    engine = toolToEngine(configRole.tool);
  } else {
    engine = role === 'lead' ? 'Antigravity' : 'OpenCode';
  }

  // 2. Determine label
  let label = formatModelDisplayName(m);
  if (lower.startsWith('gemini-3.8-flash-high')) {
    label = 'Gemini 3.8 Flash (High)';
  } else if (lower.startsWith('claude-sonnet-4-6')) {
    label = 'Claude Sonnet 4.6 (Thinking)';
  } else if (lower.startsWith('claude-opus-4-6')) {
    label = 'Claude Opus 4.6 (Thinking)';
  } else if (lower.startsWith('gpt-oss-120b')) {
    label = 'GPT-OSS 120B (Medium)';
  } else if (lower === 'opencode/deepseek-v4.1-flash-free') {
    label = 'DeepSeek V4.1 Flash Free';
  } else if (lower === 'deepseek/deepseek-flash') {
    label = 'DeepSeek V4.1 Flash';
  } else if (lower === 'deepseek/deepseek-v4-pro') {
    label = 'DeepSeek V4.1 Pro';
  } else if (!label) {
    label = m;
  }

  // Only the installed CLI can establish availability or pricing.
  const note = engine + ' · ' + m;

  return {
    id: m,
    label,
    name: label,
    engine,
    note,
  };
}

/* ---------------- ASSETS & VISUAL CONFIG ENGINE ---------------- */
export const ASSET_CATEGORIES = ['wallpapers', 'sounds', 'mascot', 'boot', 'fonts', 'scenes'];

export const MIME_TYPES = {
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.json': 'application/json',
  '.txt': 'text/plain',
};

// Never follow a project-controlled symlink/junction while reading or writing
// MAX assets. The workspace root itself is resolved once for canonical access.
function localDirectory(basePath,...parts) {
  const root=path.resolve(basePath || process.cwd());
  if(!fs.existsSync(root))fs.mkdirSync(root,{recursive:true});
  let current=fs.realpathSync(root);
  for(const name of parts){
    const target=path.join(current,name);
    try {fs.mkdirSync(target);} catch(error){if(error.code!=='EEXIST')throw error;}
    const stat=fs.lstatSync(target);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Object.assign(new Error('MAX storage must be a regular directory inside the workspace: '+name),{statusCode:409});
    current=target;
  }
  return current;
}
export function getKillermaxDir(basePath) {
  return localDirectory(basePath,'.killermax');
}
export function ensureAssetDirs(basePath) {
  const assetsDir=localDirectory(basePath,'.killermax','assets');
  for(const cat of ASSET_CATEGORIES)localDirectory(basePath,'.killermax','assets',cat);
  return assetsDir;
}
function assetDirectory(basePath,category) {
  if(!ASSET_CATEGORIES.includes(category))throw Object.assign(new Error('Unsupported category'),{statusCode:400});
  return localDirectory(basePath,'.killermax','assets',category);
}
function validAssetFilename(filename){
  return typeof filename==='string'&&filename.length>0&&filename.length<=255&&
    !/[<>:"/\\|?*\x00-\x1f]/.test(filename)&&!/[. ]$/.test(filename)&&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(filename)&&
    Object.hasOwn(MIME_TYPES,path.extname(filename).toLowerCase());
}

export function getSkillsConfigPath(basePath) {
  return path.join(getKillermaxDir(basePath), 'skills-config.json');
}

export function loadSkillsConfig(basePath) {
  const filePath = getSkillsConfigPath(basePath);
  if (!fs.existsSync(filePath)) {
    return { disabledSkills: [], disabledPlugins: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return { disabledSkills: [], disabledPlugins: [] };
  }
}

export function saveSkillsConfig(basePath, cfg) {
  const filePath = getSkillsConfigPath(basePath);
  writeJson(filePath, cfg);
}

export const DEFAULT_VISUAL_CONFIG = {
  theme: {
    preset: 'killermax-crimson',
    accentColor: '#e11231',
    fontFamily: 'Inter',
    wallpaper: null,
    wallpaperOpacity: 0.45,
    wallpaperBlur: 0,
    soundEnabled: true,
    volume: 0.8,
  },
  sounds: {
    send: null,
    receive: null,
    complete: null,
    error: null,
    boot: null,
  },
  mascot: {
    enabled: false,
    name: 'Kira',
    idleSprite: null,
    thinkingSprite: null,
    successSprite: null,
    errorSprite: null,
    position: 'bottom-right',
    scale: 1.0,
    opacity: 1.0,
    dialogBubbles: true,
  },
  bootScreen: {
    enabled: true,
    logo: 'geass',
    customLogo: null,
    greeting: 'KillerMax CLI Online',
    sound: null,
  },
};

export function getVisualConfigPath(basePath) {
  const killermaxDir = getKillermaxDir(basePath);
  return path.join(killermaxDir, 'visual.json');
}

export function loadVisualConfig(basePath) {
  const filePath = getVisualConfigPath(basePath);
  if (!fs.existsSync(filePath)) {
    writeJson(filePath, DEFAULT_VISUAL_CONFIG);
    return JSON.parse(JSON.stringify(DEFAULT_VISUAL_CONFIG));
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...parsed,
      theme: { ...DEFAULT_VISUAL_CONFIG.theme, ...(parsed.theme || {}) },
      sounds: { ...DEFAULT_VISUAL_CONFIG.sounds, ...(parsed.sounds || {}) },
      mascot: { ...DEFAULT_VISUAL_CONFIG.mascot, ...(parsed.mascot || {}) },
      bootScreen: { ...DEFAULT_VISUAL_CONFIG.bootScreen, ...(parsed.bootScreen || {}) },
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_VISUAL_CONFIG));
  }
}

export function saveVisualConfig(basePath, patch = {}) {
  const current = loadVisualConfig(basePath);
  const merged = {
    ...current, ...patch,
    theme: { ...current.theme, ...(patch.theme || {}) },
    sounds: { ...current.sounds, ...(patch.sounds || {}) },
    mascot: { ...current.mascot, ...(patch.mascot || {}) },
    bootScreen: { ...current.bootScreen, ...(patch.bootScreen || {}) },
  };
  const filePath = getVisualConfigPath(basePath);
  writeJson(filePath, merged);
  return merged;
}

/* ---------------- I18N AUTO-TRANSLATION CACHE & ENGINE ---------------- */
export function getI18nCachePath(basePath) {
  const killermaxDir = getKillermaxDir(basePath);
  return path.join(killermaxDir, 'i18n-cache.json');
}

export function loadI18nCache(basePath) {
  const filePath = getI18nCachePath(basePath);
  if (!fs.existsSync(filePath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return {};
  }
}

export function saveI18nCache(basePath, cache) {
  const filePath = getI18nCachePath(basePath);
  writeJson(filePath, cache);
}

export const FALLBACK_UI_TRANSLATIONS = {
  en: {
    'Квоты, лимиты и баланс API': 'Quotas, Limits & API Balance',
    'Аккаунт CLI': 'CLI Account',
    'Баланс DeepSeek API': 'DeepSeek API Balance',
    'OpenCode CLI Engine': 'OpenCode CLI Engine',
    'Квоты Google Antigravity': 'Google Antigravity Quotas',
    'Подключённые CLI-движки моделей': 'Connected Model CLI Engines',
    'Лимит бюджета (Budget Guard)': 'Budget Guard Limit',
    'Сохранить лимит': 'Save Limit',
    'Обновить': 'Refresh',
    'Обновление...': 'Refreshing...',
    'Скрыть email': 'Hide email',
    'Показать email': 'Show email',
    'Выбор моделей и движков': 'Models & Engines Selection',
    'Уровень reasoning effort': 'Reasoning Effort Level',
    'Применить': 'Apply',
    'Роли и Ансамбль': 'Roles & Ensemble',
    'Системные промпты': 'System Prompts',
    'Пул ансамбля': 'Ensemble Pool',
    'Кастомная роль': 'Custom Role',
    'Добавить роль': 'Add Role',
    'Удалить': 'Delete',
    'Архив контрольных точек': 'Checkpoint Archive',
    'Создать снимок': 'Create Snapshot',
    'Откатить': 'Rollback',
    'Отмена': 'Cancel',
    'Отправить': 'Send',
    'Стоп': 'Stop',
    'Конструктор Визуала': 'Visual Designer',
    'Обои': 'Wallpapers',
    'Звуки': 'Sounds',
    '2D-Компаньон': '2D Companion',
    'Экран загрузки': 'Boot Screen',
  },
  ru: {
    'Quotas, Limits & API Balance': 'Квоты, лимиты и баланс API',
    'CLI Account': 'Аккаунт CLI',
    'DeepSeek API Balance': 'Баланс DeepSeek API',
    'OpenCode CLI Engine': 'OpenCode CLI Engine',
    'Google Antigravity Quotas': 'Квоты Google Antigravity',
    'Connected Model CLI Engines': 'Подключённые CLI-движки моделей',
    'Budget Guard Limit': 'Лимит бюджета (Budget Guard)',
    'Save Limit': 'Сохранить лимит',
    'Refresh': 'Обновить',
    'Refreshing...': 'Обновление...',
    'Hide email': 'Скрыть email',
    'Show email': 'Показать email',
    'Models & Engines Selection': 'Выбор моделей и движков',
    'Reasoning Effort Level': 'Уровень reasoning effort',
    'Apply': 'Применить',
    'Roles & Ensemble': 'Роли и Ансамбль',
    'System Prompts': 'Системные промпты',
    'Ensemble Pool': 'Пул ансамбля',
    'Custom Role': 'Кастомная роль',
    'Add Role': 'Добавить роль',
    'Delete': 'Удалить',
    'Checkpoint Archive': 'Архив контрольных точек',
    'Create Snapshot': 'Создать снимок',
    'Rollback': 'Откатить',
    'Cancel': 'Отмена',
    'Send': 'Отправить',
    'Stop': 'Стоп',
    'Visual Designer': 'Конструктор Визуала',
    'Wallpapers': 'Обои',
    'Sounds': 'Звуки',
    '2D Companion': '2D-Компаньон',
    'Boot Screen': 'Экран загрузки',
  },
};

// Legacy local translation endpoint: only fixed UI labels, no model/network calls
// and no persistence of arbitrary input strings (which can contain private text).
export async function translateStringsBatch(strings = [], targetLang = 'en') {
  const lang = typeof targetLang === 'string' ? targetLang.trim().toLowerCase() : '';
  if(!['ru','en','zh','ja','de'].includes(lang))throw Object.assign(new Error('Unsupported UI language'),{statusCode:400});
  const dict=Object.hasOwn(FALLBACK_UI_TRANSLATIONS,lang)?FALLBACK_UI_TRANSLATIONS[lang]:{};
  const translations=Object.create(null);
  for(const str of Array.isArray(strings)?strings:[]){
    if(typeof str!=='string'||!str.trim())continue;
    translations[str]=Object.hasOwn(dict,str)?dict[str]:str;
  }
  return translations;
}

export class ApiServer {
  constructor({ port = 3088, workspacePath = process.cwd(), sessionManager = null, gitSandbox = null, adapters = registry, desktop = null, loginLauncher = openLoginTerminal, buildId = null } = {}) {
    this.desktop = desktop;
    this.loginLauncher=loginLauncher;
    this.buildId=buildId;
    this.restartWorker=null;
    this.port = port !== undefined && port !== null ? Number(port) : 3088;
    this.workspacePath = workspacePath;
    this.config = new ConfigManager(workspacePath);
    this.registry = adapters;
    this.sessionManager = sessionManager || new SessionManager({ workspacePath });
    this.gitSandbox = gitSandbox || new GitSandbox({ repoPath: workspacePath });
    this.codeCourt = new CodeCourt();
    this.testWatchdog = new TestWatchdog({ repoPath: workspacePath });
    this.skillRegistry = new SkillRegistry({ workspacePath: this.workspacePath });
    this.pluginManager = new PluginManager({ workspacePath: this.workspacePath, skillRegistry: this.skillRegistry });
    this.deepWorkEngine = new DeepWorkEngine({ config: this.config, registry: this.registry });
    this.deepWorkState = {
      active: false,
      goal: '',
      durationMinutes: 15,
      startTime: 0,
      endTime: 0,
      spentUsd: 0,
      budgetUsd: 2.0,
      currentIteration: 0,
      logs: [],
    };
    this.sessionCostTracker = { totalSpentCents: 0 };
    this.server = null;
    this.url = '';
    this.activeTask = null;

    // Ensure assets storage folders and default visual config are initialized
    ensureAssetDirs(this.workspacePath);
    loadVisualConfig(this.workspacePath);
  }

  async loadExtensions() {
    await this.skillRegistry.load();
    await this.pluginManager.loadAll();
  }

  workspaceBusy() {
    return Boolean(workspaceLocked(this.workspacePath)||this.activeTask || this.deepWorkState.active || this.deepWorkEngine.isRunning ||
      readDeepWorkState(this.workspacePath)?.active ||
      this.sessionManager.listSessions().some(s=>s.isCurrentWorkspace&&s.busy));
  }

  abortActiveTask(sessionId) {
    const task = this.activeTask;
    if (!task || (sessionId && task.sessionId !== sessionId)) {
      if(!sessionId)return {ok:true,aborted:false};
      const session=this.sessionManager.getSession(sessionId);
      this.sessionManager.assertCurrentWorkspace(session);
      const requested=Boolean(session && requestSessionAbort({session,sessionManager:this.sessionManager}));
      return {ok:true,aborted:requested,requested,sessionId};
    }
    task.abortController.abort();
    return { ok: true, aborted: true, sessionId: task.sessionId };
  }

  async start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer(async (req, res) => {
        // Network disconnects are request failures, never reasons to kill MAX.
        req.on('error',()=>{});res.on('error',()=>{});
        try {
          await this.handleRequest(req, res);
        } catch (err) {
          try{this.sendJson(res, err.statusCode || 500, { ok: false, error: err.message });}catch{res.destroy();}
        }
      });

      this.server.on('error', reject);
      this.server.listen(this.port, '127.0.0.1', () => {
        const address = this.server.address();
        const actualPort = typeof address === 'object' && address ? address.port : this.port;
        this.port = actualPort;
        this.url = `http://127.0.0.1:${actualPort}`;
        resolve(this);
      });
    });
  }

  async stop() {
    this.abortActiveTask();
    this.testWatchdog.stop();
    if (this.deepWorkState.active) this.deepWorkEngine.abort();
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => resolve());
    });
  }

  sendJson(res, statusCode, data) {
    if(res.destroyed||res.writableEnded||res.headersSent)return false;
    const json = JSON.stringify(data);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(json),
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end(json);
    return true;
  }

  async readBody(req) {
    const limit = new URL(req.url,'http://127.0.0.1').pathname === '/api/assets/upload' ? 32 * 1024 * 1024 : 1024 * 1024;
    const chunks = [];
    let length = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      length += chunk.length;
      if (length > limit) {
        req.resume();
        throw Object.assign(new Error('Request too large'), { statusCode: 413 });
      }
      chunks.push(chunk);
    }
    if (!length) return {};
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (body && typeof body === 'object' && !Array.isArray(body)) return body;
    } catch {}
    throw Object.assign(new Error('Expected a JSON object'), { statusCode: 400 });
  }

  async handleRequest(req, res) {
    const { registry } = this;
    const config = this.config;
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const method = req.method.toUpperCase();
    const host = req.headers.host;
    const allowed = new Set([this.url, 'http://localhost:' + this.port]);
    if (!this.desktop && this.port === 3088) {
      allowed.add('http://127.0.0.1:1420');
      allowed.add('http://localhost:1420');
    }
    if (!allowed.has('http://' + host) || (req.headers.origin && !allowed.has(req.headers.origin))) {
      return this.sendJson(res, 403, { ok: false, error: 'Local requests only' });
    }
    if (req.headers.origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // CORS preflight
    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      return res.end();
    }

    try {
      const asset = this.desktop?.get(pathname);
      if (asset && method === 'GET') {
        const stream = fs.createReadStream(asset.file);
        res.setHeader('Content-Type', asset.type);
        res.setHeader('Cache-Control', pathname === '/' ? 'no-store' : 'private, max-age=86400');
        stream.once('error', () => res.destroy());
        return stream.pipe(res);
      }

      if (pathname.startsWith('/api/')) config.refresh();

      // Setup only reads executable/account/catalogue metadata. Draft roles
      // are not applied until the separate revision-checked roles save.
      if(pathname==='/api/setup' && method==='GET'){
        return this.sendJson(res,200,{ok:true,providers:listLoginSpecs(),
          roles:['lead','coder'].map(name=>({name,...config.getRole(name),tool:canonicalTool(config.getRole(name)?.tool)||config.getRole(name)?.tool})),
          revision:config.revision});
      }
      if(pathname==='/api/setup/probe' && method==='POST'){
        const body=await this.readBody(req),roles={};
        for(const name of ['lead','coder']){
          const input=body?.[name],tool=canonicalTool(input?.tool);
          if(!tool||typeof input.model!=='string'||input.model.length>160||/[\r\n\x00]/.test(input.model))return this.sendJson(res,400,{ok:false,error:'Invalid CLI role selection.'});
          roles[name]={tool,model:input.model};
        }
        const report=await checkTeamConnectivity({getRole:name=>roles[name]},registry,{cwd:this.workspacePath});
        return this.sendJson(res,200,{ok:true,...report});
      }
      if(pathname==='/api/setup/all' && method==='GET'){
        const results=await Promise.all(listLoginSpecs().map(async spec=>({tool:spec.tool,name:spec.name,...await checkCliAuthentication(registry.get(spec.tool),{cwd:this.workspacePath,withVersion:true})})));
        return this.sendJson(res,200,{ok:true,providers:results,checkedAt:new Date().toISOString(),verifiedInference:false});
      }
      if(pathname==='/api/setup/auth' && method==='GET'){
        const tool=canonicalTool(new URL(req.url,this.url).searchParams.get('tool'));
        if(!tool)return this.sendJson(res,400,{ok:false,error:'Unsupported CLI identifier.'});
        this.authProbes ||= new Map();
        if(!this.authProbes.has(tool))this.authProbes.set(tool,checkCliAuthentication(registry.get(tool),{cwd:this.workspacePath}).finally(()=>this.authProbes.delete(tool)));
        return this.sendJson(res,200,{ok:true,tool,...await this.authProbes.get(tool)});
      }
      if(pathname==='/api/setup/login' && method==='POST'){
        const body=await this.readBody(req);
        if(!body||Object.keys(body).some(key=>key!=='tool'&&key!=='force')||(body.force!==undefined&&typeof body.force!=='boolean'))return this.sendJson(res,400,{ok:false,error:'Only a supported CLI identifier and explicit switch intent are accepted.'});
        const spec=await assertLoginTool(body.tool,registry);
        // Existing provider credentials are never cleared and a normal click
        // does not start reauthentication for an already connected account.
        const auth=await checkCliAuthentication(registry.get(spec.tool),{cwd:this.workspacePath});
        if(['signed-in','configured'].includes(auth.authentication)&&body.force!==true){
          return this.sendJson(res,200,{ok:true,opened:false,alreadyConnected:true,authentication:auth.authentication,authenticated:auth.authentication==='signed-in'});
        }
        this.loginPending ||= new Map();this.loginRecent ||= new Map();
        const recent=this.loginRecent.get(spec.tool);
        if(recent&&Date.now()-recent<15000)return this.sendJson(res,200,{ok:true,opened:true,alreadyOpened:true,independent:true,authenticated:false,command:[spec.command,...spec.args].join(' ')});
        if(!this.loginPending.has(spec.tool))this.loginPending.set(spec.tool,Promise.resolve().then(()=>this.loginLauncher(spec)).then(result=>{if(result?.opened)this.loginRecent.set(spec.tool,Date.now());return result;}).finally(()=>this.loginPending.delete(spec.tool)));
        const result=await this.loginPending.get(spec.tool);
        return this.sendJson(res,200,{ok:true,opened:result?.opened===true,independent:result?.independent===true,command:[spec.command,...spec.args].join(' '),authenticated:false});
      }

      // Only a positively identified idle managed worker may accept a
      // deliberate update request from the local Desktop launcher.
      if(pathname==='/api/runtime/restart' && method==='POST'){
        const body=await this.readBody(req);
        if(!this.restartWorker||body.expectedWorkerPid!==process.pid||body.expectedBuildId!==this.buildId)return this.sendJson(res,409,{ok:false,error:'Desktop update target changed.'});
        if(this.workspaceBusy()||this.testWatchdog.isActive())return this.sendJson(res,409,{ok:false,error:'Stop or finish the active task before updating MAX.'});
        const lease=claimWorkspaceLock(this.workspacePath,'desktop-restart');
        if(!lease)return this.sendJson(res,409,{ok:false,error:'Workspace is busy in another MAX task.'});
        let restarting=false;
        res.once('close',()=>{if(!restarting)releaseWorkspaceLock(lease);});
        res.once('finish',()=>{restarting=true;setImmediate(()=>Promise.resolve().then(()=>this.restartWorker()).catch(()=>{}).finally(()=>releaseWorkspaceLock(lease)));});
        return this.sendJson(res,200,{ok:true,restarting:true});
      }

      if (pathname === '/api/team' && (method === 'GET' || method === 'POST')) {
        const {inspectTeam} = await import('../orchestrator/teamCheck.js');
        if (method === 'POST') {
          const {compact} = await this.readBody(req);
          if (typeof compact !== 'boolean') return this.sendJson(res,400,{ok:false,error:'Неверный режим.'});
          const {useCompactTeam} = await import('../orchestrator/compact.js');
          useCompactTeam(config,compact);
        } else config.load();
        return this.sendJson(res,200,{ok:true,...await inspectTeam(config, registry)});
      }

      if (pathname === '/api/team/connectivity' && method === 'POST') {
        config.load();
        if (!this.pendingConnectivity) this.pendingConnectivity=checkTeamConnectivity(config,registry,{cwd:this.workspacePath}).finally(()=>{ this.pendingConnectivity=null; });
        return this.sendJson(res,200,{ok:true,...await this.pendingConnectivity});
      }

      if (pathname === '/api/team/check' && method === 'POST') {
        const {checkTeam} = await import('../orchestrator/teamCheck.js');
        if (!this.pendingCheck) this.pendingCheck = checkTeam().finally(() => { this.pendingCheck = null; });
        return this.sendJson(res,200,{ok:true,...await this.pendingCheck});
      }

      // 1. GET /api/status
      if (method === 'GET' && pathname === '/api/status') {
        const leadRole = config.getRole('lead') || {};
        const coderRole = config.getRole('coder') || {};
        const gitInfo = this.gitSandbox.getBranchInfo();

        return this.sendJson(res, 200, {
          ok: true,
          version: '0.1.0',
          buildId:this.buildId,canRestart:typeof this.restartWorker==='function',workerPid:process.pid,
          workspace: this.workspacePath,
          workspaceName: path.basename(this.workspacePath),
          branch: gitInfo.currentBranch,
          clean: gitInfo.isClean,
          lead: {
            tool: leadRole.tool || 'agy',
            model: leadRole.model || 'gemini-3.8-flash-high',
          },
          coder: {
            tool: coderRole.tool || 'opencode',
            model: coderRole.model || 'opencode/deepseek-v4.1-flash-free',
          },
          watchdogActive: this.testWatchdog.isActive(),
          watchdog: this.testWatchdog.status(),
        });
      }

      // 2. GET /api/sessions
      if (method === 'GET' && pathname === '/api/sessions') {
        const all = this.sessionManager.listSessions();
        const local = new URL(req.url, this.url).searchParams.get('workspace') === 'current';
        const sessions = local ? all.filter(s => s.isCurrentWorkspace) : all;
        return this.sendJson(res, 200, { ok: true, sessions });
      }

      // 3. POST /api/sessions
      if (method === 'POST' && pathname === '/api/sessions') {
        const body = await this.readBody(req);
        const prompt = body.prompt || '';
        const session = this.sessionManager.createSession({
          prompt,
          config,
          customTitle: body.title,
          id: body.id,
        });
        return this.sendJson(res, 201, { ok: true, session });
      }

      // 4. GET /api/sessions/:id
      if (method === 'GET' && pathname.startsWith('/api/sessions/')) {
        const rawId = pathname.slice('/api/sessions/'.length).replace(/\/+$/, '');
        let id = rawId;
        try {
          id = decodeURIComponent(rawId);
        } catch {}
        const session = this.sessionManager.getSession(id);
        if (!session) {
          return this.sendJson(res, 404, { ok: false, error: 'Session not found' });
        }
        this.sessionManager.assertCurrentWorkspace(session);
        const info=this.sessionManager.listSessions().find(item=>item.id===session.id);
        return this.sendJson(res, 200, { ok: true, session:{...session,busy:Boolean(info?.busy)} });
      }

      // 5. DELETE /api/sessions/:id
      if (method === 'DELETE' && pathname.startsWith('/api/sessions/')) {
        const rawId = pathname.slice('/api/sessions/'.length).replace(/\/+$/, '');
        let id = rawId;
        try {
          id = decodeURIComponent(rawId);
        } catch {}
        const deleted = this.sessionManager.deleteSession(id);
        return this.sendJson(res, 200, { ok: true, deleted, id });
      }

      // 5b. POST /api/sessions/:id/reset
      if (method === 'POST' && pathname.startsWith('/api/sessions/') && pathname.endsWith('/reset')) {
        const id = decodeURIComponent(pathname.slice('/api/sessions/'.length).replace(/\/reset$/, ''));
        const resetSession = this.sessionManager.resetSession(id);
        return this.sendJson(res, 200, { ok: true, session: resetSession });
      }

      // 5c. POST /api/abort
      if (method === 'POST' && pathname === '/api/abort') {
        const result = this.abortActiveTask((await this.readBody(req)).sessionId);
        return this.sendJson(res, 200, result);
      }

      // 5d. GET /api/commands
      if (method === 'GET' && pathname === '/api/commands') {
        return this.sendJson(res, 200, { ok: true, commands: COMMANDS });
      }

      // 5e. GET /api/models
      if (method === 'GET' && pathname === '/api/models') {
        const picker = new ModelPicker({ registry, config });
        try {
          await picker.loadModels();
        } catch {}
        const lead = config.getRole('lead') || {};
        const coder = config.getRole('coder') || {};
        let rawLeadList = picker.modelsByRole.lead.length > 0 ? picker.modelsByRole.lead : DEFAULT_LEAD_MODELS;
        let rawCoderList = picker.modelsByRole.coder.length > 0 ? picker.modelsByRole.coder : DEFAULT_CODER_MODELS;

        // Ensure active models from config are present in the returned list
        if (lead.model && !rawLeadList.some((m) => (typeof m === 'string' ? m : m?.id) === lead.model)) {
          rawLeadList = [lead.model, ...rawLeadList];
        }
        if (coder.model && !rawCoderList.some((m) => (typeof m === 'string' ? m : m?.id) === coder.model)) {
          rawCoderList = [coder.model, ...rawCoderList];
        }

        const leadModel = lead.model || 'gemini-3.8-flash-high';
        const leadCli = toolToEngine(lead.tool || 'agy');
        const coderModel = coder.model || 'opencode/deepseek-v4.1-flash-free';
        const coderCli = toolToEngine(coder.tool || 'opencode');

        return this.sendJson(res, 200, {
          ok: true,
          leadModel,
          leadCli,
          coderModel,
          coderCli,
          leadModels: rawLeadList.map((m) => ({...buildModelDescriptor(m, 'lead', lead),availability:cachedModelStatus(registry.get(lead.tool),typeof m==='string'?m:m?.id),reasoning:cachedReasoning(registry.get(lead.tool),typeof m==='string'?m:m?.id)})),
          coderModels: rawCoderList.map((m) => ({...buildModelDescriptor(m, 'coder', coder),availability:cachedModelStatus(registry.get(coder.tool),typeof m==='string'?m:m?.id),reasoning:cachedReasoning(registry.get(coder.tool),typeof m==='string'?m:m?.id)})),
          leadAccount:lead.tool==="codex"?cachedCodexAccount(registry.get(lead.tool)):null,
          coderAccount:coder.tool==="codex"?cachedCodexAccount(registry.get(coder.tool)):null,
          currentLead: lead ? { ...lead, displayName: formatModelDisplayName(lead.model) } : null,
          currentCoder: coder ? { ...coder, displayName: formatModelDisplayName(coder.model) } : null,
          efforts: EFFORTS.map((e) => ({ id: e, description: EFFORT_DESCRIPTIONS[e] })),
        });
      }

      // 5f. GET /api/usage
      if (method === 'GET' && pathname === '/api/usage') {
        const modal = this.usageModal ||= new UsageModal({registry,config});
        if(!this.usagePending) this.usagePending=modal.open({force:new URL(req.url,this.url).searchParams.get('refresh')==='1'}).finally(()=>{this.usagePending=null;});
        await this.usagePending;
        const { antigravityQuota: agyQuota, openCodeStats: opencodeStats, openCodeAuth: opencodeAuth,
          deepseekInfo: dsBalance, deepseekSources: dsSources, accountEmail } = modal;
        const leadRole = modal.getRoleConfig('lead');
        const coderRole = modal.getRoleConfig('coder');
        let adapterStatuses = [];
        try { adapterStatuses = await registry.checkAll(); } catch {}

        const tokensMatch = (opencodeStats?.activity || '').match(/[\d.]+[mk]?\s+tokens/i);

        return this.sendJson(res, 200, {
          ok: true,
          accountEmail,
          fetchedAt:modal.lastFetched,
          apiBalances:modal.apiBalances,
          antigravity: agyQuota,
          opencode: opencodeStats,
          opencodeAuth,
          deepseek: dsBalance,
          deepseekSources: dsSources,
          adapters: adapterStatuses,
          roles: {
            lead: { ...leadRole, displayName: formatModelDisplayName(leadRole.model) },
            coder: { ...coderRole, displayName: formatModelDisplayName(coderRole.model) },
          },
          ensemble: config.getEnsemble(),
          agyEmail: accountEmail,
          deepseekUsd: dsBalance?.balance ?? null,
          deepseekCents: dsBalance?.cents ?? null,
          
          openCodeSessions: opencodeStats?.sessions ?? null,
          openCodeActivity: opencodeStats?.activity || '',
          openCodeTokens: tokensMatch ? tokensMatch[0] : null,
          toolSuccess: opencodeStats?.reliability || 'N/A',
          geminiWeekly: agyQuota?.gemini?.weekly ?? null,
          gemini5h: agyQuota?.gemini?.fiveHour ?? null,
          geminiReset: agyQuota?.gemini?.fiveHourReset ? formatCountdown(agyQuota.gemini.fiveHourReset) : null,
          claudePool: agyQuota?.claudeGpt?.fiveHour ?? null,
          stepCostCents: null,
          sessionSpentCents: this.sessionCostTracker.totalSpentCents,
          balanceCents: dsBalance?.cents ?? null,
        });
      }

      // 5g. GET /api/roles & POST /api/roles
      if (method === 'GET' && pathname === '/api/roles') {
        const rawRoles = config.listRoles();
        const revision=config.revision;
        const ensemble = config.getEnsemble();
        const defaultModels={...DEFAULT_TOOL_MODELS};
        if (new URL(req.url,this.url).searchParams.get('cached') !== '1') await Promise.all(['agy','opencode','codex','cursor'].map(async tool=>{
          const adapter=registry.get(tool);
          if (!catalogKind(adapter)) return;
          try { const choices=await adapter.listModels(); defaultModels[tool]=choices.length?choices:['default']; }
          catch { defaultModels[tool]=['default']; }
        }));
        const formattedRoles = rawRoles.map((r) => ({
          id: r.name,
          name: r.name,
          title: r.title || roleTitle(r.name, r.custom),
          tool: r.tool,
          cli: toolToEngine(r.tool),
          model: r.model || DEFAULT_CLI_MODELS[toolToEngine(r.tool)] || 'default',
          prompt: r.prompt || '',
          reasoningEffort:r.reasoningEffort||null,
          custom: Boolean(r.custom),
        }));

        return this.sendJson(res, 200, {
          ok: true,
          revision,
          roles: formattedRoles,
          ensemble: { ...ensemble, members: ensemble.members.map(m => ({...m,cli:toolToEngine(m.tool)})) },
          engines: CLI_ENGINES,
          defaultModels,
          defaultCliModels: DEFAULT_CLI_MODELS,
        });
      }
      if (method === 'POST' && pathname === '/api/roles') {
        const body = await this.readBody(req);

        // Validate native effort against the selected CLI/model before changing configuration.
        const submitted=[...["lead","coder"].map(name=>({name,...body[name]})),...(Array.isArray(body.roles)?body.roles:[])];
        for(const row of submitted){
          if(!row?.reasoningEffort||row.reasoningEffort==="default")continue;
          const old=config.getRole(row.name||row.id)||{};const tool=row.tool||(row.cli?engineToTool(row.cli):null)||old.tool;
          await assertReasoningLevel(registry.get(tool),row.model||old.model,row.reasoningEffort,{cwd:this.workspacePath});
        }
        config.transaction(() => {
          // 1. Specific lead / coder shorthand updates
          if (body.lead) {
            updateRoleInConfig(config, 'lead', body.lead);
          } else if (body.leadModel || body.leadCli) {
            updateRoleInConfig(config, 'lead', { model: body.leadModel, cli: body.leadCli });
          }
          if (body.coder) {
            updateRoleInConfig(config, 'coder', body.coder);
          } else if (body.coderModel || body.coderCli) {
            updateRoleInConfig(config, 'coder', { model: body.coderModel, cli: body.coderCli });
          }

          // 2. Roles array sync (built-in + custom roles)
          if (Array.isArray(body.roles)) {
            const customKeysInBody = new Set();
            for (const r of body.roles) {
              const roleName = r.name || r.id;
              if (!roleName) continue;
              if (roleName === 'lead' || roleName === 'coder') {
                updateRoleInConfig(config, roleName, r);
              } else {
                customKeysInBody.add(roleName);
                updateCustomRoleInConfig(config, roleName, r);
              }
            }

            // Remove custom roles not in body.roles
            config.ensureLoaded();
            for (const existingName of Object.keys(config.config.customRoles || {})) {
              if (!customKeysInBody.has(existingName)) {
                config.removeCustomRole(existingName);
              }
            }
          }

          // 3. Direct customRoles object
          if (body.customRoles && typeof body.customRoles === 'object' && !Array.isArray(body.customRoles)) {
            config.config.customRoles = {};
            for (const [name, val] of Object.entries(body.customRoles)) {
              if (Object.hasOwn(config.config.roles, name)) throw new TypeError('Reserved role name');
              updateCustomRoleInConfig(config, name, val);
            }
          }

          // 4. Ensemble configuration (mode, budget, members count 2..5)
          if (body.ensemble && typeof body.ensemble === 'object') {
            config.setEnsemble(body.ensemble);
          } else if (typeof body.ensembleCount === 'number' || typeof body.memberCount === 'number') {
            const count = Math.max(2, Math.min(5, Math.floor(body.ensembleCount || body.memberCount)));
            const allRoles = config.listRoles();
            const currentEnsemble = config.getEnsemble();
            const nextMembers = [];

            for (let i = 0; i < count; i++) {
              const r = allRoles[i] || {
                name: `agent_${i + 1}`,
                tool: 'opencode',
                model: 'opencode/deepseek-v4.1-flash-free',
                prompt: `You are Agent ${i + 1}.`,
              };
              nextMembers.push({
                id: r.name,
                role: r.name,
                tool: r.tool || 'opencode',
                model: r.model || 'default',
                prompt: r.prompt || `You are ${r.name}.`,
              });
            }

            config.setEnsemble({
              ...currentEnsemble,
              members: nextMembers,
            });
          }
        }, body.revision);

        const rawRoles = config.listRoles();
        const revision=config.revision;
        const ensemble = config.getEnsemble();
        const defaultModels={...DEFAULT_TOOL_MODELS};
        if (new URL(req.url,this.url).searchParams.get('cached') !== '1') await Promise.all(['agy','opencode','codex','cursor'].map(async tool=>{
          const adapter=registry.get(tool);
          if (!catalogKind(adapter)) return;
          try { const choices=await adapter.listModels(); defaultModels[tool]=choices.length?choices:['default']; }
          catch { defaultModels[tool]=['default']; }
        }));
        const formattedRoles = rawRoles.map((r) => ({
          id: r.name,
          name: r.name,
          title: r.title || roleTitle(r.name, r.custom),
          tool: r.tool,
          cli: toolToEngine(r.tool),
          model: r.model || DEFAULT_CLI_MODELS[toolToEngine(r.tool)] || 'default',
          prompt: r.prompt || '',
          reasoningEffort:r.reasoningEffort||null,
          custom: Boolean(r.custom),
        }));

        return this.sendJson(res, 200, {
          ok: true,
          revision,
          roles: formattedRoles,
          ensemble: { ...ensemble, members: ensemble.members.map(m => ({...m,cli:toolToEngine(m.tool)})) },
          engines: CLI_ENGINES,
          defaultModels,
          defaultCliModels: DEFAULT_CLI_MODELS,
        });
      }

      // 6. POST /api/chat & POST /api/task
      if (method === 'POST' && (pathname === '/api/chat' || pathname === '/api/task')) {
        return await runTask(this, await this.readBody(req), res);
      }

      // 7. GET /api/checkpoints
      if (method === 'GET' && pathname === '/api/checkpoints') {
        const checkpoints = this.gitSandbox.listSnapshots();
        return this.sendJson(res, 200, { ok: true, checkpoints });
      }

      // 7b. GET /api/diff — uncommitted working-tree diff for the desktop viewer
      if (method === 'GET' && pathname === '/api/diff') {
        return this.sendJson(res, 200, { ok: true, diff: this.gitSandbox.diff() });
      }

      // 8. POST /api/checkpoint
      if (method === 'POST' && pathname === '/api/checkpoint') {
        const body = await this.readBody(req);
        if(this.workspaceBusy())return this.sendJson(res,409,{ok:false,error:'Finish or stop the active MAX task before creating a snapshot.'});
        const label = body.label || `manual-cp-${Date.now()}`;
        const snapshot = this.gitSandbox.createSnapshot(label);
        return this.sendJson(res, 201, { ok: true, snapshot });
      }

      // 9. POST /api/undo/:id
      if (method === 'POST' && pathname.startsWith('/api/undo/')) {
        const snapshotId = decodeURIComponent(pathname.slice('/api/undo/'.length));
        if (this.workspaceBusy()) return this.sendJson(res, 409, { ok: false, error: 'Останови текущую задачу перед откатом.' });
        const restored = this.gitSandbox.undo(snapshotId);
        return this.sendJson(res, 200, { ok: true, ...restored });
      }

      // 10. POST /api/judge
      if (method === 'POST' && pathname === '/api/judge') {
        const body = await this.readBody(req);
        const prompt = body.prompt || 'Architecture and invariant audit';
        const baseResult = await this.codeCourt.judge({
          prompt,
          diff: body.diff || '',
          workspacePath: this.workspacePath,
        });
        return this.sendJson(res, 200, { ok: true, ...baseResult, result: baseResult });
      }

      // 11. POST /api/audit
      if (method === 'POST' && pathname === '/api/audit') {
        try {
          const { auditWebPage } = await import('../browser/auditor.js');
          const result = await auditWebPage(this.workspacePath);
          return this.sendJson(res, 200, {
            ok: true,
            ...result, result,
            stepCostCents: 0,
            sessionSpentCents: this.sessionCostTracker.totalSpentCents,
          });
        } catch (err) {
          return this.sendJson(res, 500, { ok: false, passed: false, errors: [err.message] });
        }
      }

      // 12. POST /api/watchdog
      if (method === 'GET' && pathname === '/api/watchdog') {
        return this.sendJson(res, 200, {ok:true, ...this.testWatchdog.status()});
      }
      if (method === 'POST' && pathname === '/api/watchdog') {
        const body = await this.readBody(req);
        const enabled = Boolean(body.enabled);
        if (enabled) {
          this.testWatchdog.start();
        } else {
          this.testWatchdog.stop();
        }
        return this.sendJson(res, 200, { ok: true, active: this.testWatchdog.isActive() });
      }

      // 13. GET /api/visual-config & POST /api/visual-config
      if (method === 'GET' && pathname === '/api/visual-config') {
        const visualConfig = loadVisualConfig(this.workspacePath);
        return this.sendJson(res, 200, { ok: true, config: visualConfig });
      }

      if (method === 'POST' && pathname === '/api/visual-config') {
        const body = await this.readBody(req);
        const updated = saveVisualConfig(this.workspacePath, body);
        return this.sendJson(res, 200, { ok: true, config: updated });
      }

      // 14. GET /api/assets & GET /api/assets/list
      if (method === 'GET' && (pathname === '/api/assets' || pathname === '/api/assets/list')) {
        const result = {};

        for (const cat of ASSET_CATEGORIES) {
          const catDir = assetDirectory(this.workspacePath,cat);
          if (fs.existsSync(catDir)) {
            result[cat] = fs.readdirSync(catDir,{withFileTypes:true})
              .filter(entry=>entry.isFile()&&!entry.isSymbolicLink()&&!entry.name.startsWith('.')&&validAssetFilename(entry.name))
              .map(entry=>entry.name)
              .map((file) => {
                const ext = path.extname(file).toLowerCase();
                const filePath = path.join(catDir, file);
                let size = 0;
                try { size = fs.statSync(filePath).size; } catch {}
                return {
                  name: file,
                  category: cat,
                  url: `/api/assets/file/${encodeURIComponent(cat)}/${encodeURIComponent(file)}`,
                  mimeType: MIME_TYPES[ext] || 'application/octet-stream',
                  size,
                };
              });
          } else {
            result[cat] = [];
          }
        }

        return this.sendJson(res, 200, { ok: true, assets: result });
      }

      // 15. GET /api/assets/file/:category/:filename (static streaming)
      const assetFileMatch = pathname.match(/^\/api\/assets\/file\/([^/]+)\/(.+)$/);
      if (method === 'GET' && assetFileMatch) {
        const category = decodeURIComponent(assetFileMatch[1]);
        if (!ASSET_CATEGORIES.includes(category)) return this.sendJson(res, 400, { ok:false, error:'Unsupported category' });
        const filename = decodeURIComponent(assetFileMatch[2]);
        if(!validAssetFilename(filename))return this.sendJson(res,400,{ok:false,error:'Invalid filename'});
        const filePath = path.join(assetDirectory(this.workspacePath,category), filename);

        if (!fs.existsSync(filePath)) {
          return this.sendJson(res, 404, { ok: false, error: 'Asset file not found' });
        }

        const ext = path.extname(filename).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const fileStat = fs.lstatSync(filePath);
        if (!fileStat.isFile() || !Object.hasOwn(MIME_TYPES, ext)) return this.sendJson(res, 404, {ok:false, error:'Unknown file'});
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");

        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': fileStat.size,
          'Cache-Control': 'public, max-age=86400',
        });

        const stream = fs.createReadStream(filePath);
        stream.on('error', () => res.destroy());
        return stream.pipe(res);
      }

      // 16. POST /api/assets/upload
      if (method === 'POST' && pathname === '/api/assets/upload') {
        const body = await this.readBody(req);
        const rawCat = body.category || 'wallpapers';
        const category = String(rawCat).trim();
        if (!ASSET_CATEGORIES.includes(category)) return this.sendJson(res, 400, { ok:false, error:'Unsupported category' });
        const rawFilename = body.filename || `asset-${Date.now()}.png`;
        const filename = rawFilename;

        if (!validAssetFilename(filename)) {
          return this.sendJson(res, 400, { ok: false, error: 'Invalid filename' });
        }

        const targetDir = assetDirectory(this.workspacePath,category);

        let buffer = null;
        if (typeof body.dataUrl === 'string') {
          const supplied=body.dataUrl;
          const encoded=supplied.startsWith('data:')?supplied.match(/^data:[^;,]+;base64,([A-Za-z0-9+/=]+)$/)?.[1]:supplied;
          if(encoded&&/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)&&encoded.length%4!==1){
            const decoded=Buffer.from(encoded,'base64');
            // Node's decoder accepts malformed input; verify the exact bytes
            // match canonical encoding (unpadded raw base64 is also accepted).
            const canonical=decoded.toString('base64');
            if(encoded===canonical||encoded===canonical.replace(/=+$/,''))buffer=decoded;
          }
        } else if (typeof body.content==='string') {
          buffer=Buffer.from(body.content,'utf8');
        } else if(Array.isArray(body.content)&&body.content.every(n=>Number.isInteger(n)&&n>=0&&n<=255)){
          buffer=Buffer.from(body.content);
        }

        if (!buffer || buffer.length === 0) {
          return this.sendJson(res, 400, { ok: false, error: 'File data is empty or invalid dataUrl format' });
        }

        const targetPath = path.join(targetDir, filename);
        if (fs.existsSync(targetPath)) return this.sendJson(res, 409, { ok:false, error:'Файл уже существует. Выбери другое имя.' });
        try{fs.writeFileSync(targetPath, buffer, { flag: 'wx' });}
        catch(error){if(error.code==='EEXIST')return this.sendJson(res,409,{ok:false,error:'Asset filename already exists'});throw error;}

        const url = `/api/assets/file/${encodeURIComponent(category)}/${encodeURIComponent(filename)}`;
        return this.sendJson(res, 201, {
          ok: true,
          url,
          category,
          filename,
          size: buffer.length,
        });
      }

      // 17. POST /api/assets/open-folder
      if (method === 'POST' && pathname === '/api/assets/open-folder') {
        const body = await this.readBody(req);
        const rawCat = body.category || 'wallpapers';
        const category = String(rawCat).trim();
        if (!ASSET_CATEGORIES.includes(category)) return this.sendJson(res, 400, { ok:false, error:'Unsupported category' });
        const targetDir = assetDirectory(this.workspacePath,category);

        try {
          const command=os.platform()==='win32'?'explorer.exe':os.platform()==='darwin'?'open':'xdg-open';
          // Spawn can fail asynchronously. Handle the error rather than emitting
          // an unhandled child-process error that crashes the Desktop worker.
          const child=spawn(command,[targetDir],{detached:true,stdio:'ignore'});
          await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
          child.unref();
          return this.sendJson(res, 200, { ok: true, opened: targetDir });
        } catch (err) {
          return this.sendJson(res, 500, { ok: false, error: `Failed to open folder: ${err.message}` });
        }
      }

      // 18. POST /api/i18n/translate
      if (method === 'POST' && pathname === '/api/i18n/translate') {
        const body = await this.readBody(req);
        const requestedLang = body.targetLang ?? body.lang ?? 'en';
        const targetLang = typeof requestedLang === 'string'?requestedLang.trim().toLowerCase():'';
        const strings = Array.isArray(body.strings) ? body.strings : [];
        const translations = await translateStringsBatch(strings, targetLang, this.workspacePath);
        return this.sendJson(res, 200, { ok: true, targetLang, translations });
      }

      // 19. GET /api/skills
      if (method === 'GET' && pathname === '/api/skills') {
        try { await this.skillRegistry.load(); } catch {}
        try { await this.pluginManager.loadAll(); } catch {}
        const cfg = loadSkillsConfig(this.workspacePath);
        const disabledSkills = new Set(cfg.disabledSkills || []);
        const disabledPlugins = new Set(cfg.disabledPlugins || []);

        const skills = this.skillRegistry.list().map((s) => ({
          id: s.name,
          name: s.name,
          description: s.description || '',
          category: s.scope || 'general',
          enabled: !disabledSkills.has(s.name),
        }));

        const plugins = this.pluginManager.list().map((p) => {
          const pid = p.name || p.id;
          return {
            id: pid,
            name: pid,
            description: p.description || '',
            category: p.scope || 'system',
            enabled: !p.trustRequired && !disabledPlugins.has(pid),
            trustRequired: Boolean(p.trustRequired),
          };
        });

        return this.sendJson(res, 200, { ok: true, skills, plugins });
      }

      // 20. POST /api/skills/toggle
      if (method === 'POST' && pathname === '/api/skills/create') {
        const {name, instructions, triggers} = await this.readBody(req);
        if (!/^[a-z0-9_-]{1,60}$/.test(name) || typeof instructions !== 'string' || !instructions.trim()) {
          return this.sendJson(res, 400, {ok:false, error:'Проверь название и инструкции скила.'});
        }
        const keys = String(triggers || '').split(',').map(s => s.trim()).filter(Boolean);
        if (!keys.length) return this.sendJson(res, 400, {ok:false, error:'Добавь ключевые слова.'});
        this.skillRegistry.createSkill({name, instructions, triggers:keys, scope:'project', exclusive:true});
        return this.sendJson(res, 201, {ok:true, name});
      }

      if (method === 'POST' && pathname === '/api/skills/toggle') {
        const body = await this.readBody(req);
        const id = String(body.id || '').trim();
        const type = String(body.type || 'skill').toLowerCase();
        const enabled = Boolean(body.enabled);

        if (!id) {
          return this.sendJson(res, 400, { ok: false, error: 'id is required' });
        }

        if (type === 'plugin' && enabled) {
          await this.pluginManager.loadAll();
          if (this.pluginManager.get(id)?.trustRequired) {
            return this.sendJson(res, 409, { ok:false, error:'Project plugins cannot run until explicitly trusted. See README.' });
          }
        }
        const cfg = loadSkillsConfig(this.workspacePath);
        const listKey = type === 'plugin' ? 'disabledPlugins' : 'disabledSkills';
        const list = new Set(cfg[listKey] || []);

        if (enabled) {
          list.delete(id);
        } else {
          list.add(id);
        }

        cfg[listKey] = Array.from(list);
        saveSkillsConfig(this.workspacePath, cfg);

        return this.sendJson(res, 200, { ok: true, id, type, enabled });
      }

      // 21. POST /api/deepwork/start
      if (method === 'POST' && pathname === '/api/deepwork/start') {
        const body = await this.readBody(req);
        const durationMinutes = Number(body.durationMinutes ?? 15);
        const budgetUsd = Number(body.budgetUsd ?? 2.0);
        const goal = String(body.goal || body.prompt || '').trim();

        if (this.workspaceBusy()) {
          return this.sendJson(res, 409, { ok: false, error: 'DeepWork cycle is already active' });
        }

        if (!goal || !Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > 1440 ||
            !Number.isFinite(budgetUsd) || budgetUsd <= 0) return this.sendJson(res, 400, {ok:false, error:'Проверь задачу, время и бюджет.'});
        const durationMs = durationMinutes * 60 * 1000;
        const lease=claimWorkspaceLock(this.workspacePath,'desktop-deepwork');
        if(!lease)return this.sendJson(res,409,{ok:false,error:'Workspace is busy in another MAX task.'});
        let handedOff=false;
        try{
        if(this.sessionManager.listSessions().some(s=>s.isCurrentWorkspace&&s.busy))return this.sendJson(res,409,{ok:false,error:'Workspace is busy in another MAX task.'});
        const existing=body.sessionId&&this.sessionManager.getSession(body.sessionId);
        this.sessionManager.assertCurrentWorkspace(existing);
        if(existing)this.sessionManager.assertIdle(existing.id);
        // Resolve/create the session before publishing active state. A malformed ID
        // or a conflicting session must not leave the UI stuck indefinitely.
        const sessionId=existing?.id || this.sessionManager.createSession({id:body.sessionId||null,prompt:'',config,customTitle:'DeepWork'}).id;
        this.deepWorkState = {
          active: true, stopping:false,
          goal,
          durationMinutes,
          startTime: Date.now(),
          endTime: Date.now() + durationMs,
          spentUsd: 0,
          budgetUsd,
          currentIteration: 1,
          logs: [`[${new Date().toLocaleTimeString('ru-RU')}] Запуск DeepWork: "${goal}" (${durationMinutes} мин, лимит $${budgetUsd})`],
        };

        // Run asynchronously in background
        const run = this.deepWorkState;
        run.sessionId=sessionId;
        runRecorded({workspacePath:this.workspacePath,workspaceLease:lease,config:new ConfigManager(this.workspacePath),sessionManager:this.sessionManager,sessionId:run.sessionId,handleInterrupt:false,prompt:goal,agent:'deepwork',author:'DeepWork',execute:async({signal,sessionId})=>{
          await this.loadExtensions();
          if(run.stopping || !run.active || signal.aborted)return {aborted:true,success:false,content:'',roundsCompleted:0,spent:{usd:0}};
          const stop=()=>this.deepWorkEngine.abort();signal.addEventListener('abort',stop,{once:true});
          try {const result=await this.deepWorkEngine.run({sessionId,
          prompt: goal, responseLanguage:body.lang,
          durationMs,
          maxBudgetUsd: budgetUsd,
          workspacePath: this.workspacePath,
          skillRegistry: this.skillRegistry,
          pluginManager: this.pluginManager,
          onLog: (chunk) => {
            const clean = stripAnsi(String(chunk)).trim();
            if (clean) {
              run.logs.push(clean.slice(-3000));
              if (this.deepWorkState.logs.length > 300) this.deepWorkState.logs.shift();
            }
          },
          onProgress: (prog) => {
            this.deepWorkState.currentIteration = prog.round;
            this.deepWorkState.spentUsd = prog.spentUsd;
          },
        });
          return {...result,content:result.lastOutput,metadata:{rounds:result.roundsCompleted,spent:result.spent}};
          }finally{signal.removeEventListener('abort',stop);}
        }}).then((res) => {
          if (run !== this.deepWorkState) return;
          this.deepWorkState.active = false;
          this.deepWorkState.stopping = false;
          if (res?.spent?.usd !== undefined) this.deepWorkState.spentUsd = res.spent.usd;
          const state = res.timedOut ? 'Истекло время' : res.aborted ? 'Остановлено' :
            res.success ? 'Завершено' : 'Тесты не прошли';
          run.output = stripAnsi(res.lastOutput || '').slice(-12000);
          run.logs.push(state + '. Завершено итераций — ' + res.roundsCompleted);
        }).catch((err) => {
          if (run !== this.deepWorkState || !run.active) return;
          const stopped=run.stopping||err?.name==='AbortError';
          this.deepWorkState.active = false;
          this.deepWorkState.stopping = false;
          if(stopped)run.logs.push('DeepWork stopped.');
          else this.deepWorkState.logs.push(`[${new Date().toLocaleTimeString('ru-RU')}] DeepWork ошибка: ${err.message}`);
        });

        handedOff=true;
        return this.sendJson(res, 200, {
          ok: true,
          started: true,
          sessionId:run.sessionId,
          goal,
          durationMinutes,
          budgetUsd,
        });
        }finally{if(!handedOff)releaseWorkspaceLock(lease);}
      }

      // 22. GET /api/deepwork/status
      if (method === 'GET' && pathname === '/api/deepwork/status') {
        const shared=readDeepWorkState(this.workspacePath);
        const state=this.deepWorkState.active && !shared?.active ? this.deepWorkState : shared || this.deepWorkState;
        const isRunning = state.active;
        const remainingMs = Math.max(0, (state.endTime || 0) - Date.now());
        const remainingSeconds = isRunning ? Math.ceil(remainingMs / 1000) : 0;
        const spentCents = Number(((state.spentUsd || 0) * 100).toFixed(2));
        const budgetCents = Math.round((state.budgetUsd || 2.0) * 100);

        return this.sendJson(res, 200, {
          ok: true,
          active: isRunning,
          stopping:Boolean(isRunning && this.deepWorkState.stopping),
          remainingSeconds,
          spentCents,
          budgetCents,
          currentIteration: state.currentIteration || 0,
          logs: state.logs || [],
          output: state.output || '',
        });
      }

      // 23. POST /api/deepwork/stop
      if (method === 'POST' && pathname === '/api/deepwork/stop') {
        const shared=readDeepWorkState(this.workspacePath);
        const active=Boolean(shared?.active || this.deepWorkState.active || this.deepWorkEngine.isRunning);
        if(!active)return this.sendJson(res,200,{ok:true,stopped:false,stopping:false});
        const sessionId=shared?.active?shared.sessionId:this.deepWorkState.sessionId;
        if(sessionId){const session=this.sessionManager.getSession(sessionId);this.sessionManager.assertCurrentWorkspace(session);if(session)requestSessionAbort({session,sessionManager:this.sessionManager});}
        if(this.deepWorkState.active)this.deepWorkState.stopping=true;
        this.deepWorkEngine.abort();
        // Keep active=true until the recorded task joins its children/releases locks.
        return this.sendJson(res, 200, { ok: true, stopped: true, stopping:true });
      }

      // 404 for unknown endpoints
      return this.sendJson(res, 404, { ok: false, error: `Endpoint not found: ${method} ${pathname}` });
    } catch (err) {
      return this.sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
  }
}

export async function startApiServer({ port = 3088, workspacePath = process.cwd() } = {}) {
  const server = new ApiServer({ port, workspacePath });
  await server.start();
  return server;
}

import { writeJson } from './atomic.js';
import {normalizeNativeEffort} from './adapters/reasoning.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { claimSessionLock, releaseSessionLock } from './session/processLock.js';

const CONFIG_DIR = '.killermax';
const CONFIG_FILE = 'config.json';
const ROLE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const DEFAULT_CONFIG = {
  roles: {
    lead: {
      tool: 'antigravity',
      model: 'gemini-3.8-flash-high',
      prompt: 'You are Lead Architect. Formulate strict specs.',
    },
    coder: {
      tool: 'opencode',
      model: 'opencode/deepseek-v4.1-flash-free',
      prompt: 'You are Autonomous Coder. Implement clean working code.',
    },
  },
  customRoles: {},
  settings: { memorySaver: true, worktree: true },
  ensemble: {
    enabled: false,
    mode: 'parallel',
    budget: {
      maxUsd: 0.1,
      maxTokens: 50000,
      enforceBudget: true,
    },
    members: [
      {
        id: 'lead',
        role: 'lead',
        tool: 'antigravity',
        model: 'gemini-3.8-flash-high',
        prompt: 'You are Lead Architect. Formulate strict specs.',
      },
      {
        id: 'coder',
        role: 'coder',
        tool: 'opencode',
        model: 'opencode/deepseek-v4.1-flash-free',
        prompt: 'You are Autonomous Coder. Implement clean working code.',
      },
      {
        id: 'reviewer',
        role: 'reviewer',
        tool: 'claude',
        model: 'claude-3-7-sonnet',
        prompt: 'You are Code Reviewer. Audit edge cases and performance.',
      },
    ],
  },
};

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
}

function isSafeKey(key) {
  return typeof key === 'string' && key.length > 0 && !RESERVED_KEYS.has(key);
}

function assertRoleName(name) {
  if (!isSafeKey(name) || !ROLE_NAME_PATTERN.test(name)) {
    throw new TypeError(`Invalid role name: ${String(name)}`);
  }
  return name;
}

function assertText(value, field) {
  if (typeof value !== 'string') {
    throw new TypeError(`${field} must be a string`);
  }
  return value;
}

function assertNonEmpty(value, field) {
  const text = assertText(value, field).trim();
  if (!text) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return text;
}

function normalizeRole(role, fallback = {}) {
  const source = role && typeof role === 'object' ? role : {};
  const tool = typeof source.tool === 'string' && source.tool.trim() ? source.tool.trim() : fallback.tool;
  const model = typeof source.model === 'string' && source.model.trim() ? source.model.trim() : fallback.model;
  const prompt = typeof source.prompt === 'string' ? source.prompt : fallback.prompt ?? '';
  const title = typeof source.title === 'string' ? source.title.trim().slice(0, 100) : '';
  const effort = ['low','medium','high'].includes(source.effort) ? source.effort : null;
  const reasoningEffort=tool==='codex'?normalizeNativeEffort(source.reasoningEffort):null;
  return { tool: tool ?? 'unset', model: model ?? 'unset', prompt,
    ...(title ? { title } : {}), ...(effort ? { effort } : {}), ...(reasoningEffort?{reasoningEffort}:{}) };
}

const ENSEMBLE_MODES = new Set(['parallel', 'consensus']);
const ENSEMBLE_MEMBER_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ENSEMBLE_MIN_MEMBERS = 2;
const ENSEMBLE_MAX_MEMBERS = 5;

function normalizeEnsembleMember(member) {
  if (!member || typeof member !== 'object' || Array.isArray(member)) {
    return null;
  }
  const id = typeof member.id === 'string' ? member.id.trim() : '';
  const role = typeof member.role === 'string' ? member.role.trim() : '';
  const tool = typeof member.tool === 'string' ? member.tool.trim() : '';
  const model = typeof member.model === 'string' ? member.model.trim() : '';
  if (!ENSEMBLE_MEMBER_ID.test(id) || !role || !tool || !model) {
    return null;
  }
  const prompt =
    typeof member.prompt === 'string' && member.prompt.trim() ? member.prompt : `You are ${role}.`;
  const reasoningEffort=tool==="codex"?normalizeNativeEffort(member.reasoningEffort):null;
  return { id, role, tool, model, prompt,...(reasoningEffort?{reasoningEffort}:{}) };
}

function assertEnsembleMembers(members) {
  if (!Array.isArray(members)) {
    throw new TypeError('ensemble members must be an array');
  }
  if (members.length < ENSEMBLE_MIN_MEMBERS) {
    throw new Error(`Ensemble requires at least 2 CLI tools (received ${members.length})`);
  }
  if (members.length > ENSEMBLE_MAX_MEMBERS) {
    throw new Error(`Ensemble allows maximum 5 CLI engines (received ${members.length})`);
  }

  const seen = new Set();
  return members.map((member, index) => {
    const entry = normalizeEnsembleMember(member);
    if (!entry) {
      throw new TypeError(`Invalid ensemble member at index ${index}`);
    }
    if (seen.has(entry.id)) {
      throw new Error(`Duplicate ensemble member id: ${entry.id}`);
    }
    seen.add(entry.id);
    return entry;
  });
}

function normalizeBudget(budget, fallback) {
  const source = budget && typeof budget === 'object' ? budget : {};
  const maxUsd = Number(source.maxUsd);
  const maxTokens = Number(source.maxTokens);
  return {
    maxUsd: Number.isFinite(maxUsd) && maxUsd >= 0 ? maxUsd : fallback.maxUsd,
    maxTokens: Number.isFinite(maxTokens) && maxTokens >= 0 ? Math.floor(maxTokens) : fallback.maxTokens,
    enforceBudget:
      typeof source.enforceBudget === 'boolean' ? source.enforceBudget : fallback.enforceBudget,
  };
}

function normalizeEnsemble(ensemble, fallback) {
  const defaults =
    fallback && typeof fallback === 'object' ? fallback : cloneDefaults().ensemble;
  const source =
    ensemble && typeof ensemble === 'object' && !Array.isArray(ensemble) ? ensemble : {};

  const members = Array.isArray(source.members)
    ? source.members.map(normalizeEnsembleMember)
    : [];
  const usableMembers =
    members.length === source.members?.length &&
    members.every(Boolean) &&
    members.length >= ENSEMBLE_MIN_MEMBERS &&
    members.length <= ENSEMBLE_MAX_MEMBERS
      ? members
      : defaults.members.map((member) => ({ ...member }));

  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : defaults.enabled,
    mode: ENSEMBLE_MODES.has(source.mode) ? source.mode : defaults.mode,
    budget: normalizeBudget(source.budget, defaults.budget),
    members: usableMembers,
  };
}

function normalize(raw) {
  const defaults = cloneDefaults();
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawRoles = source.roles && typeof source.roles === 'object' ? source.roles : {};
  const rawCustom = source.customRoles && typeof source.customRoles === 'object' ? source.customRoles : {};

  const roles = {};
  for (const [name, role] of Object.entries(defaults.roles)) {
    roles[name] = normalizeRole(rawRoles[name], role);
  }
  for (const [name, role] of Object.entries(rawRoles)) {
    if (isSafeKey(name) && ROLE_NAME_PATTERN.test(name) && !Object.hasOwn(roles, name)) {
      roles[name] = normalizeRole(role);
    }
  }

  const customRoles = {};
  for (const [name, role] of Object.entries(rawCustom)) {
    if (isSafeKey(name) && ROLE_NAME_PATTERN.test(name) && !Object.hasOwn(roles, name)) {
      customRoles[name] = normalizeRole(role);
    }
  }

  const settings = { ...defaults.settings };
  if (source.settings && typeof source.settings === 'object') {
    for (const key of Object.keys(defaults.settings)) {
      if (typeof source.settings[key] === 'boolean') {
        settings[key] = source.settings[key];
      }
    }
  }

  const ensemble = normalizeEnsemble(source.ensemble, defaults.ensemble);

  return { roles, customRoles, settings, ensemble };
}

export class ConfigManager {
  constructor(rootDir = process.cwd()) {
    this.config = null;
    this.diskRevision = null;
    this.rootDir = path.resolve(rootDir);
  }

  get configDir() {
    return path.join(this.rootDir, CONFIG_DIR);
  }

  get configPath() {
    return path.join(this.configDir, CONFIG_FILE);
  }

  setRoot(rootDir) {
    if (typeof rootDir !== 'string' || !rootDir.trim()) {
      throw new TypeError('rootDir must be a non-empty string');
    }
    this.rootDir = path.resolve(rootDir);
    this.config = null;
    this.diskRevision = null;
    return this;
  }

  readRevision() {
    try { return createHash('sha256').update(fs.readFileSync(this.configPath)).digest('hex'); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }

  refresh() {
    if (!this.config || this.diskRevision !== this.readRevision()) { this.load(); return true; }
    return false;
  }

  get revision() { this.ensureLoaded(); return this.diskRevision; }

  getConfig() {
    this.ensureLoaded();
    return JSON.parse(JSON.stringify(this.config));
  }

  load(rootDir) {
    if (rootDir !== undefined) {
      this.setRoot(rootDir);
    }
    if (!fs.existsSync(this.configPath)) {
      this.diskRevision = null;
      this.config = cloneDefaults();
      this.save();
      return this.getConfig();
    }

    let parsed;
    try {
      const bytes = fs.readFileSync(this.configPath);
      this.diskRevision = createHash('sha256').update(bytes).digest('hex');
      parsed = JSON.parse(bytes.toString('utf8'));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      this.backupCorruptFile();
      this.diskRevision = null;
      this.config = cloneDefaults();
      this.save();
      return this.getConfig();
    }

    this.config = normalize(parsed);
    return this.getConfig();
  }

  // Validate a batch of synchronous changes before replacing the config file once.
  transaction(update, expectedRevision = undefined) {
    if (this.inTransaction) throw new Error('Already updating configuration');
    const before = this.load();
    if (expectedRevision !== undefined && expectedRevision !== this.diskRevision) {
      throw Object.assign(new Error('Configuration changed in another MAX window. Reopen settings and try again.'), {statusCode:409});
    }
    try {
      this.inTransaction = true;
      update();
      this.inTransaction = false;
      this.save();
    } catch (error) {
      this.config = before;
      throw error;
    } finally {
      this.inTransaction = false;
    }
  }

  save() {
    this.ensureLoaded();
    if (this.inTransaction) return;
    fs.mkdirSync(this.configDir, { recursive: true });

    const lock = {session:{id:'config-write'},sessionManager:{globalDir:this.configDir}};
    if (!claimSessionLock(lock)) throw Object.assign(new Error('Configuration is being saved by another MAX window. Try again.'), {statusCode:409});
    try {
      if (this.diskRevision !== this.readRevision()) {
        this.config = null;
        throw Object.assign(new Error('Configuration changed in another MAX window. Reopen settings and try again.'), {statusCode:409});
      }
      writeJson(this.configPath, this.config);
      this.diskRevision = this.readRevision();
      return this.getConfig();
    } finally { releaseSessionLock(lock); }
  }

  getRole(name) {
    this.ensureLoaded();
    if (!isSafeKey(name) || !ROLE_NAME_PATTERN.test(name)) {
      return null;
    }
    const role = this.findRoleRef(name);
    return role ? { ...role } : null;
  }

  setRole(name, tool, model) {
    assertRoleName(name);
    const nextTool = assertNonEmpty(tool, 'tool');
    const nextModel = assertNonEmpty(model, 'model');
    this.ensureLoaded();

    const role = this.findRoleRef(name);
    if (!role) {
      throw new Error(`Unknown role: ${name}`);
    }
    const changed=role.tool!==nextTool||role.model!==nextModel;
    if(changed)delete role.reasoningEffort;
    role.tool = nextTool;
    role.model = nextModel;
    if(changed)this.syncLinkedRole(name);
    this.save();
    return { ...role };
  }

  setReasoningEffort(name,value) {
    this.ensureLoaded();const role=this.findRoleRef(assertRoleName(name));if(!role)throw new Error("Unknown role: "+name);
    if(value==null||value==="default"){delete role.reasoningEffort;}
    else {if(role.tool!=="codex"||!normalizeNativeEffort(value)||["default","auto"].includes(role.model))throw new TypeError("Unsupported reasoning selection");role.reasoningEffort=value;}
    this.syncLinkedRole(name);this.save();return {...role};
  }

  syncLinkedRole(name){
    if(!["lead","coder"].includes(name))return;const role=this.findRoleRef(name);
    const member=this.config.ensemble.members.find(m=>m.id===name&&m.role===name);if(!member)return;
    member.tool=role.tool;member.model=role.model;
    if(role.reasoningEffort)member.reasoningEffort=role.reasoningEffort;else delete member.reasoningEffort;
  }

  setPrompt(role, promptText) {
    assertRoleName(role);
    const prompt = assertText(promptText, 'promptText');
    this.ensureLoaded();

    const target = this.findRoleRef(role);
    if (!target) {
      throw new Error(`Unknown role: ${role}`);
    }
    target.prompt = prompt;
    this.save();
    return { ...target };
  }

  addCustomRole(name, tool, model, promptText = '') {
    assertRoleName(name);
    const nextTool = assertNonEmpty(tool, 'tool');
    const nextModel = assertNonEmpty(model, 'model');
    const prompt = assertText(promptText, 'prompt');
    this.ensureLoaded();

    if (this.findRoleRef(name)) {
      throw new Error(`Role already exists: ${name}`);
    }
    this.config.customRoles[name] = { tool: nextTool, model: nextModel, prompt };
    this.save();
    return { ...this.config.customRoles[name] };
  }

  removeCustomRole(name) {
    assertRoleName(name);
    this.ensureLoaded();
    if (Object.hasOwn(this.config.customRoles, name)) {
      delete this.config.customRoles[name];
      this.save();
      return true;
    }
    return false;
  }

  listRoles() {
    this.ensureLoaded();
    const toEntry = (name, role, custom) => ({
      name,
      ...(role.title ? { title: role.title } : {}),
      tool: role.tool,
      model: role.model,
      prompt: role.prompt,
      ...(role.reasoningEffort?{reasoningEffort:role.reasoningEffort}:{}),
      custom,
    });

    return [
      ...Object.entries(this.config.roles).map(([name, role]) => toEntry(name, role, false)),
      ...Object.entries(this.config.customRoles).map(([name, role]) => toEntry(name, role, true)),
    ];
  }

  getEnsemble() {
    this.ensureLoaded();
    return JSON.parse(JSON.stringify(this.config.ensemble));
  }

  setEnsemble(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new TypeError('ensemble must be an object');
    }
    this.ensureLoaded();

    const current = this.config.ensemble;
    const merged = { ...current, ...data, budget:{...current.budget,...data.budget} };
    if (data.members !== undefined) {
      assertEnsembleMembers(merged.members);
    }

    this.config.ensemble = normalizeEnsemble(merged, current);
    this.save();
    return this.getEnsemble();
  }

  setEnsembleMembers(members) {
    this.ensureLoaded();
    this.config.ensemble.members = assertEnsembleMembers(members);
    this.save();
    return this.getEnsemble();
  }

  setEnsembleBudget({ maxUsd, maxTokens, enforceBudget } = {}) {
    this.ensureLoaded();
    const budget = { ...this.config.ensemble.budget };

    if (maxUsd !== undefined) {
      const value = Number(maxUsd);
      if (!Number.isFinite(value) || value < 0) {
        throw new TypeError('maxUsd must be a non-negative number');
      }
      budget.maxUsd = value;
    }

    if (maxTokens !== undefined) {
      const value = Number(maxTokens);
      if (!Number.isFinite(value) || value < 0) {
        throw new TypeError('maxTokens must be a non-negative number');
      }
      budget.maxTokens = Math.floor(value);
    }

    if (enforceBudget !== undefined) {
      budget.enforceBudget = Boolean(enforceBudget);
    }

    this.config.ensemble.budget = budget;
    this.save();
    return this.getEnsemble();
  }

  addEnsembleMember(member) {
    this.ensureLoaded();
    const current = this.config.ensemble.members;
    if (current.length >= ENSEMBLE_MAX_MEMBERS) {
      throw new Error(`Ensemble allows maximum 5 CLI engines (received ${current.length + 1})`);
    }
    const entry = normalizeEnsembleMember(member);
    if (!entry) {
      throw new TypeError('Invalid ensemble member');
    }
    if (current.some((existing) => existing.id === entry.id)) {
      throw new Error(`Duplicate ensemble member id: ${entry.id}`);
    }

    this.config.ensemble.members = assertEnsembleMembers([...current, entry]);
    this.save();
    return this.getEnsemble();
  }

  removeEnsembleMember(id) {
    this.ensureLoaded();
    const current = this.config.ensemble.members;
    const index = current.findIndex((member) => member.id === id);
    if (index === -1) {
      throw new Error(`Unknown ensemble member: ${String(id)}`);
    }
    if (current.length - 1 < ENSEMBLE_MIN_MEMBERS) {
      throw new Error('Ensemble requires at least 2 CLI tools (received 1)');
    }

    current.splice(index, 1);
    this.save();
    return this.getEnsemble();
  }

  findRoleRef(name) {
    if (Object.hasOwn(this.config.roles, name)) {
      return this.config.roles[name];
    }
    if (Object.hasOwn(this.config.customRoles, name)) {
      return this.config.customRoles[name];
    }
    return null;
  }

  ensureLoaded() {
    if (!this.config) {
      this.load();
    }
    return this.config;
  }

  backupCorruptFile() {
    const backup = this.configPath + '.bak';
    fs.renameSync(this.configPath, fs.existsSync(backup) ? backup + '.' + Date.now() : backup);
  }
}

export { DEFAULT_CONFIG };

export default new ConfigManager();

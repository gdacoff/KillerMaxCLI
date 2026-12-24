import { sessionKey, isPidAlive, getLockFilePath, claimSessionLock, releaseSessionLock } from './processLock.js';
import { writeJson } from '../atomic.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export function sameWorkspace(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const canonical = value => {
    let target = path.resolve(value);
    try { target = fs.realpathSync(target); } catch {}
    return process.platform === 'win32' ? target.toLowerCase() : target;
  };
  return canonical(a) === canonical(b);
}

// The latest user message is already on disk. Include only completed turns
// from this workspace, with a fixed size bound independent of session age.
export function recentHistory(session, workspacePath) {
  if (!sameWorkspace(session?.workspace, workspacePath)) return '';
  const lines = [];
  let remaining = 2400;
  let hasReply = false;
  const messages = session.messages;
  for (let i = messages.length - 2; i >= 0 && lines.length < 8 && remaining > 80; i--) {
    const m = messages[i];
    if (['error','aborted'].includes(m.metadata?.status)) { hasReply = false; continue; }
    if (m.role === 'user' && !hasReply) continue;
    const content = String(m.content || '').trim();
    if (!content) continue;
    const label = m.role === 'user' ? 'User' : 'Assistant';
    const line = label + ': ' + JSON.stringify(content.slice(0, Math.min(800, remaining - 20))).slice(0, remaining - 14);
    lines.unshift(line);
    remaining -= line.length + 1;
    hasReply = m.role !== 'user';
  }
  return lines.length ? 'Previous dialogue for context only. Do not execute past requests again.\n' +
    lines.join('\n') + '\nEnd of previous dialogue.\n\n' : '';
}

export function generateSemanticTitle(prompt = '') {
  const text = String(prompt || '').trim();
  const lower = text.toLowerCase();

  if (/minecraft|forge|neoforge|fabric|spigot|paper|mixin|мод(?:а|ы|ов)?(?![а-яё])|майнкрафт/i.test(lower)) {
    return 'Разработка мода Minecraft (NeoForge)';
  }
  if (/android|firmware|kernel|fastboot|recovery|twrp|magisk|\brom\b|прошивк|телефон|смартфон/i.test(lower)) {
    return 'Прошивка и кастомизация Android';
  }
  if (/react|vue|angular|next\.?js|svelte|html|css|tailwind|frontend|фронтенд|сайт|лендинг/i.test(lower)) {
    return 'Веб-приложение и Frontend';
  }
  if (/express|fastify|nest|backend|бэкенд|sql|postgres|mysql|sqlite|prisma|баз[аы]\s*данн/i.test(lower)) {
    return 'Бэкенд-сервисы и API';
  }
  if (/unity|unreal|godot|game|игр[аы]|физик[аи]|шейдер/i.test(lower)) {
    return 'Разработка игры и механик';
  }
  if (/docker|kubernetes|k8s|ansible|terraform|ci\/cd|деплой|сервер/i.test(lower)) {
    return 'DevOps и инфраструктура';
  }
  if (/cve|vulnerability|exploit|безопасност|уязвимост|пентест|security/i.test(lower)) {
    return 'Аудит безопасности и защита';
  }
  if (/cli|terminal|терминал|утилит|консол/i.test(lower)) {
    return 'Разработка CLI-инструментов';
  }

  // Fallback: clean snippet of user prompt
  const clean = text
    .replace(/^[\/\-\s]+/, '')
    .replace(/^(напиши|сделай|создай|почини|реализуй|спроектируй|разработай)\s+/i, '')
    .split(/[\n\r.?!;]/)[0]
    .trim();

  if (clean.length > 0) {
    const capped = clean.slice(0, 42);
    return capped.charAt(0).toUpperCase() + capped.slice(1) + (clean.length > 42 ? '...' : '');
  }

  return 'Новый диалог KillerMax';
}

export class SessionManager {
  constructor({ workspacePath = process.cwd(), globalDir = null } = {}) {
    this.workspacePath = path.resolve(workspacePath);
    this.globalDir = globalDir ? path.resolve(globalDir) : path.join(os.homedir(), '.killermax', 'sessions');
    this.localDir = path.join(this.workspacePath, '.killermax', 'sessions');
    this.sessionDir = this.globalDir;
  }

  ensureDir(dir = this.globalDir) {
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {}
    }
  }

  generateId(title = '') {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const date = new Date().toISOString().slice(0, 10);
    const rand = crypto.randomBytes(3).toString('hex');
    return `${date}-${slug || 'chat'}-${rand}`;
  }

  createSession({ prompt = '', config = null, customTitle = null, status = 'active', id = null } = {}) {
    this.ensureDir(this.globalDir);
    const title = customTitle || generateSemanticTitle(prompt);
    const sessionId = sessionKey(id ?? this.generateId(title));
    // Reserve the generated or caller-provided session ID across both interfaces.
    const lock={session:{id:sessionId},sessionManager:this};
    if(!claimSessionLock(lock))throw Object.assign(new Error('Session is being created in another MAX window.'),{statusCode:409});
    try {
    if (this.getSession(sessionId)) throw Object.assign(new Error('Session already exists'), { statusCode: 409 });
    const now = new Date().toISOString();

    const session = {
      id: sessionId,
      title,
      status,
      workspace: this.workspacePath,
      createdAt: now,
      updatedAt: now,
      messages: [],
      configSnapshot: config && typeof config.getConfig === 'function' ? config.getConfig() : null,
    };

    if (prompt) {
      session.messages.push({
        id: crypto.randomUUID(),
        role: 'user',
        author: 'User',
        content: prompt,
        timestamp: now,
      });
    }

    this.saveSession(session);
    return session;
    } finally {releaseSessionLock(lock);}
  }

  saveSession(session) {
    if (!session || !session.id) return null;
    this.ensureDir(this.globalDir);
    session.updatedAt = new Date().toISOString();
    if (!session.workspace) {
      session.workspace = this.workspacePath;
    }
    const name = sessionKey(session.id) + '.json';
    writeJson(path.join(this.globalDir, name), session);
    if (this.localDir !== this.globalDir) {
      try {
        this.ensureDir(this.localDir);
        writeJson(path.join(this.localDir, name), session);
      } catch (err) {
        process.emitWarning('Local session mirror unavailable: ' + err.message);
      }
    }
    return session;
  }

  getSession(id) {
    if (!id) return null;
    const name = sessionKey(id) + '.json';
    let latest = null;
    let failure;
    for (const dir of new Set([this.globalDir, this.localDir])) {
      try {
        const session = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        if (session.id !== id || !Array.isArray(session.messages)) throw new Error('Invalid session file');
        if (!latest || session.updatedAt > latest.updatedAt) latest = session;
      } catch (error) {
        if (error.code !== 'ENOENT') failure = error;
      }
    }
    if (!latest && failure) throw failure;
    return latest;
  }

  assertCurrentWorkspace(session) {
    if (session && !sameWorkspace(session.workspace, this.workspacePath)) {
      throw Object.assign(new Error('This session belongs to another workspace. Open that workspace first.'), { statusCode: 409 });
    }
  }

  assertIdle(id) {
    const lock = getLockFilePath(this.globalDir, id);
    if (fs.existsSync(lock) && isPidAlive(JSON.parse(fs.readFileSync(lock, 'utf8')).pid)) {
      throw Object.assign(new Error('Диалог занят другой задачей'), { statusCode: 409 });
    }
  }

  listSessions() {
    this.ensureDir(this.globalDir);
    const sessionMap = new Map();

    const scanDir = (dir) => {
      if (!fs.existsSync(dir)) return;
      try {
        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
        for (const file of files) {
          try {
            const content = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
            if (content?.id && sessionKey(content.id) + ".json" === file) {
              const existing = sessionMap.get(content.id);
              if (!existing || new Date(content.updatedAt) > new Date(existing.updatedAt)) {
                const isCurrentWs = sameWorkspace(content.workspace, this.workspacePath);
                const now = Date.now();
                const updatedMs = new Date(content.updatedAt).getTime();
                const ageSec = Math.max(0, Math.floor((now - updatedMs) / 1000));
                // A live process lock, not a recently saved timestamp, means busy.
                let busy = false;
                try { busy = isPidAlive(JSON.parse(fs.readFileSync(getLockFilePath(this.globalDir,content.id),'utf8')).pid); } catch {}
                const isActive = busy;
                const wsName = content.workspace ? path.basename(content.workspace) : '';

                sessionMap.set(content.id, {
                  id: content.id,
                  title: content.title || 'Безымянный диалог',
                  createdAt: content.createdAt,
                  updatedAt: content.updatedAt,
                  messageCount: Array.isArray(content.messages) ? content.messages.length : 0,
                  workspace: content.workspace || '',
                  workspaceName: wsName,
                  isCurrentWorkspace: Boolean(isCurrentWs),
                  status: isActive ? 'active' : 'idle',
                  isActive, busy,
                  ageSec,
                });
              }
            }
          } catch {}
        }
      } catch {}
    };

    scanDir(this.globalDir);
    if (this.localDir !== this.globalDir) {
      scanDir(this.localDir);
    }

    return Array.from(sessionMap.values()).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  getLastSession({currentWorkspace = false} = {}) {
    const last = this.listSessions().find(item => !currentWorkspace || item.isCurrentWorkspace);
    return last ? this.getSession(last.id) : null;
  }

  appendMessage(sessionId, { role = 'assistant', author = 'KillerMax', content = '', metadata = {}, id = crypto.randomUUID(), agent, agentLabel, cliEngine, tools, alerts, thoughtDuration } = {}) {
    const session = this.getSession(sessionId);
    if (!session) return null;
    this.assertCurrentWorkspace(session);

    if (!session.messages.length && role === 'user' && session.title === 'Новый диалог') {
      session.title = generateSemanticTitle(content);
    }
    session.messages.push({
      id, agent, agentLabel, cliEngine, tools, alerts, thoughtDuration,
      role,
      author,
      content,
      timestamp: new Date().toISOString(),
      metadata,
    });

    return this.saveSession(session);
  }

  withIdleSession(id, update) {
    this.assertIdle(id);
    const lock={session:{id},sessionManager:this};
    if(!claimSessionLock(lock)) {
      throw Object.assign(new Error('Session is busy in another MAX window.'),{statusCode:409});
    }
    try {return update();} finally {releaseSessionLock(lock);}
  }

  resetSession(id) {
    return this.withIdleSession(id,()=>{
    const session = this.getSession(id);
    if (!session) return null;
    this.assertCurrentWorkspace(session);
    session.messages = [];
    session.status = 'active';
    session.updatedAt = new Date().toISOString();

    return this.saveSession(session);
    });
  }

  deleteSession(id) {
    if (!id) return false;
    return this.withIdleSession(id,()=>{
    this.assertCurrentWorkspace(this.getSession(id));
    const filenames = [sessionKey(id) + '.json'];
    let deleted = false;
    const dirs = [this.localDir, this.globalDir];

    for (const dir of dirs) {
      if (!dir) continue;
      for (const fname of filenames) {
        const fullPath = path.join(dir, fname);
        if (fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
          deleted = true;
        }
      }
    }

    return deleted;
    });
  }
}

export default SessionManager;

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Skill } from '../skills/skill.js';
import { validateManifest } from './manifest.js';

const ENTRY_FILENAMES = ['index.mjs', 'index.js'];
const SKILL_FILENAMES = ['SKILL.md', 'skill.md', 'Skill.md'];

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInside(root, candidate) {
  const normalizedRoot = path.resolve(root);
  const normalizedCandidate = path.resolve(candidate);
  if (normalizedCandidate === normalizedRoot) return true;
  return normalizedCandidate.startsWith(`${normalizedRoot}${path.sep}`);
}

function normalizeCommandName(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function extractHandler(spec) {
  if (typeof spec === 'function') return spec;
  if (!isPlainObject(spec)) return null;
  for (const key of ['handler', 'run', 'execute', 'default']) {
    if (typeof spec[key] === 'function') return spec[key];
  }
  return null;
}

function normalizeCommandCollection(value) {
  const collected = [];

  const push = (name, spec) => {
    const commandName = normalizeCommandName(name);
    if (!commandName || commandName === '/') return;

    const handler = extractHandler(spec);
    const details = isPlainObject(spec) ? spec : {};

    collected.push({
      name: commandName,
      description: typeof details.description === 'string' ? details.description : '',
      args: typeof details.args === 'string' ? details.args : '',
      handler: handler ?? null,
    });
  };

  if (value instanceof Map) {
    for (const [name, spec] of value.entries()) push(name, spec);
    return collected;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      if (!isPlainObject(item)) continue;
      push(item.name ?? item.command ?? item.id, item);
    }
    return collected;
  }

  if (isPlainObject(value)) {
    for (const [name, spec] of Object.entries(value)) push(name, spec);
  }

  return collected;
}

function normalizeHookCollection(value) {
  const collected = [];
  const push = (name, spec) => {
    const hookName = String(name ?? '').trim();
    if (!hookName) return;
    const handler = extractHandler(spec);
    if (!handler) return;
    collected.push({ name: hookName, handler });
  };

  if (value instanceof Map) {
    for (const [name, spec] of value.entries()) push(name, spec);
    return collected;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      if (!isPlainObject(item)) continue;
      push(item.name ?? item.hook, item);
    }
    return collected;
  }

  if (isPlainObject(value)) {
    for (const [name, spec] of Object.entries(value)) push(name, spec);
  }

  return collected;
}

export class Plugin {
  constructor({ id, dir = null, manifest = {}, scope = 'project' } = {}) {
    this.id = typeof id === 'string' && id.trim() ? id.trim() : null;
    this.dir = dir ? path.resolve(dir) : null;
    this.scope = scope === 'global' ? 'global' : 'project';
    this.manifest = isPlainObject(manifest) ? { ...manifest } : {};
    this.name = this.id ?? (typeof this.manifest.name === 'string' ? this.manifest.name : '');
    this.version = typeof this.manifest.version === 'string' ? this.manifest.version : '0.1.0';
    this.description = typeof this.manifest.description === 'string' ? this.manifest.description : '';
    this.commands = new Map();
    this.hooks = new Map();
    this.mcpServers = {};
    this.skills = [];
    this.module = null;
    this.entryPath = null;
  }

  async load() {
    if (!this.dir) {
      throw new Error('Plugin: "dir" is required to load a plugin');
    }

    await this.loadManifest();
    this.applyManifest();
    await this.loadEntryModule();
    this.loadEntryExports();
    await this.resolveManifestSpecs();
    await this.loadSkills();

    return this;
  }

  async loadManifest() {
    const manifestPath = path.join(this.dir, 'plugin.json');
    let raw = null;

    try {
      raw = await fsp.readFile(manifestPath, 'utf8');
    } catch {
      raw = null;
    }

    if (raw === null) {
      if (!this.name) {
        throw new Error(`Plugin: missing plugin.json in ${this.dir}`);
      }
      this.manifest = validateManifest({
        name: this.name,
        version: this.version,
        description: this.description,
        ...this.manifest,
      });
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new Error(`Plugin: invalid JSON in ${manifestPath}: ${err?.message ?? err}`);
    }

    this.manifest = validateManifest(parsed);
  }

  applyManifest() {
    this.name = this.manifest.name ?? this.name;
    this.id = this.id ?? this.name;
    this.version = this.manifest.version ?? this.version;
    this.description = this.manifest.description ?? this.description;
    this.mcpServers = this.manifest.mcpServers ? { ...this.manifest.mcpServers } : {};
  }

  async loadEntryModule() {
    for (const filename of ENTRY_FILENAMES) {
      const candidate = path.join(this.dir, filename);
      try {
        if (!fs.statSync(candidate).isFile()) continue;
      } catch {
        continue;
      }

      try {
        this.module = await import(pathToFileURL(candidate).href);
        this.entryPath = candidate;
      } catch (err) {
        throw new Error(`Plugin "${this.name}": failed to import ${candidate}: ${err?.message ?? err}`);
      }
      return;
    }
  }

  loadEntryExports() {
    const mod = this.module;
    if (!mod) return;

    const defaultExport = isPlainObject(mod.default) ? mod.default : {};
    const exportedCommands = mod.commands ?? defaultExport.commands;
    const exportedHooks = mod.hooks ?? defaultExport.hooks;
    const exportedMcp = mod.mcpServers ?? defaultExport.mcpServers;

    for (const entry of normalizeCommandCollection(exportedCommands)) {
      this.commands.set(entry.name, entry);
    }

    for (const entry of normalizeHookCollection(exportedHooks)) {
      this.hooks.set(entry.name, entry.handler);
    }

    if (isPlainObject(exportedMcp)) {
      this.mcpServers = { ...this.mcpServers, ...exportedMcp };
    }
  }

  resolveExportedReference(reference) {
    if (!this.module) return null;
    const defaultExport = isPlainObject(this.module.default) ? this.module.default : {};

    const candidates = [
      this.module[reference],
      defaultExport[reference],
      this.module.commands?.[reference],
      defaultExport.commands?.[reference],
      this.module.hooks?.[reference],
      defaultExport.hooks?.[reference],
    ];

    for (const candidate of candidates) {
      const handler = extractHandler(candidate);
      if (handler) return handler;
    }
    return null;
  }

  async resolveModuleReference(reference) {
    if (!this.dir) return null;
    const target = path.resolve(this.dir, reference);
    if (!isInside(this.dir, target)) return null;

    try {
      if (!fs.statSync(target).isFile()) return null;
    } catch {
      return null;
    }

    try {
      const imported = await import(pathToFileURL(target).href);
      return extractHandler(imported.default ?? imported) ?? extractHandler(imported);
    } catch {
      return null;
    }
  }

  async resolveSpec(spec) {
    if (typeof spec === 'function') {
      return { handler: spec, description: '', args: '' };
    }

    if (typeof spec === 'string') {
      const exported = this.resolveExportedReference(spec);
      if (exported) return { handler: exported, description: '', args: '' };
      const imported = await this.resolveModuleReference(spec);
      return { handler: imported, description: '', args: '' };
    }

    if (isPlainObject(spec)) {
      const description = typeof spec.description === 'string' ? spec.description : '';
      const args = typeof spec.args === 'string' ? spec.args : '';

      const direct = extractHandler(spec);
      if (direct) return { handler: direct, description, args };

      const reference = spec.handler ?? spec.run ?? spec.execute ?? spec.module ?? spec.path;
      if (typeof reference === 'string') {
        const exported = this.resolveExportedReference(reference);
        if (exported) return { handler: exported, description, args };
        const imported = await this.resolveModuleReference(reference);
        return { handler: imported, description, args };
      }

      return { handler: null, description, args };
    }

    return { handler: null, description: '', args: '' };
  }

  async resolveManifestSpecs() {
    const commands = this.manifest.commands ?? {};
    for (const [rawName, spec] of Object.entries(commands)) {
      const name = normalizeCommandName(rawName);
      if (!name) continue;

      const existing = this.commands.get(name);
      const resolved = await this.resolveSpec(spec);

      this.commands.set(name, {
        name,
        description: resolved.description || existing?.description || '',
        args: resolved.args || existing?.args || '',
        handler: resolved.handler ?? existing?.handler ?? null,
      });
    }

    const hooks = this.manifest.hooks ?? {};
    for (const [rawName, spec] of Object.entries(hooks)) {
      const hookName = String(rawName ?? '').trim();
      if (!hookName) continue;

      const resolved = await this.resolveSpec(spec);
      if (resolved.handler) this.hooks.set(hookName, resolved.handler);
    }
  }

  async loadSkills() {
    if (!this.dir) return this;

    const skillsDir = this.manifest.skillsDir || 'skills';
    const directory = path.resolve(this.dir, skillsDir);
    if (!isInside(this.dir, directory)) return this;

    let entries;
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true });
    } catch {
      return this;
    }

    const seen = new Set();

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;

      let file = null;
      let fallbackName = null;

      if (entry.isDirectory()) {
        fallbackName = entry.name;
        for (const filename of SKILL_FILENAMES) {
          const candidate = path.join(directory, entry.name, filename);
          try {
            if (fs.statSync(candidate).isFile()) {
              file = candidate;
              break;
            }
          } catch {
            // not present
          }
        }
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        fallbackName = entry.name.replace(/\.md$/i, '');
        file = path.join(directory, entry.name);
      }

      if (!file) continue;

      let content;
      try {
        content = await fsp.readFile(file, 'utf8');
      } catch {
        continue;
      }

      const skill = Skill.fromMarkdown({ content, path: file, scope: this.scope, fallbackName });
      if (!skill || seen.has(skill.name)) continue;

      seen.add(skill.name);
      this.skills.push(skill);
    }

    return this;
  }

  getCommand(name) {
    if (typeof name !== 'string') return undefined;
    return this.commands.get(normalizeCommandName(name));
  }

  getHook(name) {
    if (typeof name !== 'string') return undefined;
    return this.hooks.get(name.trim());
  }
}

export default Plugin;

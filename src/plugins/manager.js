import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { serializeFrontmatter } from '../skills/frontmatter.js';
import { Plugin } from './plugin.js';

const PLUGIN_NAME_PATTERN = /^[a-z0-9_-]+$/;

function normalizeCommandName(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export class PluginManager {
  constructor({ workspacePath = process.cwd(), globalPath = null, skillRegistry = null, trustProjectPlugins = process.env.KILLERMAX_TRUST_PROJECT_PLUGINS === '1' } = {}) {
    this.workspacePath = path.resolve(workspacePath || process.cwd());
    this.globalPath = globalPath
      ? path.resolve(globalPath)
      : path.join(os.homedir(), '.killermax', 'plugins');
    this.projectPath = path.join(this.workspacePath, '.killermax', 'plugins');
    this.trustProjectPlugins = trustProjectPlugins === true;
    this.plugins = new Map();
    this.errors = [];
    this.skillRegistry = skillRegistry ?? null;
  }

  async loadAll() {
    this.plugins = new Map();
    this.errors = [];

    const settings = path.join(this.workspacePath, '.killermax', 'skills-config.json');
    this.disabled = new Set();
    try { this.disabled = new Set(JSON.parse(await fsp.readFile(settings, 'utf8')).disabledPlugins || []); }
    catch (err) { if (err.code !== 'ENOENT') throw err; }
    await this.loadDirectory(this.globalPath, 'global');
    await this.loadDirectory(this.projectPath, 'project');

    if (this.skillRegistry && typeof this.skillRegistry.registerSkill === 'function') {
      for (const plugin of this.list()) {
        for (const skill of plugin.skills) {
          try {
            this.skillRegistry.registerSkill(skill);
          } catch {
            // registry rejected the skill; keep loading the remaining plugins
          }
        }
      }
    }

    return this;
  }

  async loadDirectory(directory, scope) {
    let entries;
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;

      const pluginDir = path.join(directory, entry.name);
      const plugin = new Plugin({ id: entry.name, dir: pluginDir, scope });

      try {
        await plugin.loadManifest();
        plugin.applyManifest();
        plugin.trustRequired = scope === 'project' && !this.trustProjectPlugins;
        if (!plugin.trustRequired && !this.disabled?.has(plugin.name)) await plugin.load();
      } catch (err) {
        this.errors.push({ plugin: entry.name, dir: pluginDir, error: err?.message ?? String(err) });
        continue;
      }

      this.registerPlugin(plugin);
    }
  }

  registerPlugin(plugin) {
    if (!plugin || typeof plugin !== 'object') {
      throw new TypeError('PluginManager.registerPlugin: expected a Plugin instance');
    }

    const name = plugin.name || plugin.id;
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('PluginManager.registerPlugin: plugin has no name');
    }

    this.plugins.set(name.trim(), plugin);
    return plugin;
  }

  get(name) {
    if (typeof name !== 'string') return undefined;
    return this.plugins.get(name.trim());
  }

  list() {
    return [...this.plugins.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  getCommands() {
    const commands = [];

    for (const plugin of this.list()) {
      for (const command of plugin.commands.values()) {
        if (!command || typeof command.name !== 'string') continue;
        commands.push({
          name: command.name,
          description: command.description ?? '',
          args: command.args ?? '',
          handler: typeof command.handler === 'function' ? command.handler : null,
          pluginName: plugin.name,
        });
      }
    }

    return commands;
  }

  async executeCommand(name, options = {}) {
    const target = normalizeCommandName(name);
    if (!target) return null;

    const plugins = [...this.plugins.values()].reverse();

    for (const plugin of plugins) {
      const command = plugin.commands.get(target);
      if (!command || typeof command.handler !== 'function') continue;
      return command.handler({ ...options, plugin });
    }

    return null;
  }

  async runHook(hookName, payload = {}, context = {}) {
    const results = [];
    const name = typeof hookName === 'string' ? hookName.trim() : '';
    if (!name) return results;

    for (const plugin of this.plugins.values()) {
      if (this.disabled?.has(plugin.name)) continue;
      const handler = plugin.hooks.get(name);
      if (typeof handler !== 'function') continue;

      try {
        const result = await handler(payload, { ...context, plugin });
        results.push({ plugin: plugin.name, result });
      } catch (err) {
        results.push({ plugin: plugin.name, result: null, error: err?.message ?? String(err) });
      }
    }

    return results;
  }

  createPlugin({ name, description = '', scope = 'project' } = {}) {
    const normalizedName = typeof name === 'string' ? name.trim().toLowerCase() : '';
    if (!normalizedName) {
      throw new TypeError('PluginManager.createPlugin: "name" must be a non-empty string');
    }
    if (!PLUGIN_NAME_PATTERN.test(normalizedName) || normalizedName.includes('..')) {
      throw new Error(
        `PluginManager.createPlugin: invalid name "${name}" (expected lowercase letters, digits, "-" or "_")`
      );
    }

    const baseDir = scope === 'global' ? this.globalPath : this.projectPath;
    const pluginDir = path.join(baseDir, normalizedName);
    fs.mkdirSync(baseDir, { recursive: true });
    try {
      fs.mkdirSync(pluginDir);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      throw new Error('Папка плагина уже существует. Выбери другое имя.');
    }

    const manifest = {
      name: normalizedName,
      version: '0.1.0',
      description: typeof description === 'string' ? description.trim() : '',
      commands: {
        [`/${normalizedName}`]: {
          description: `Run the ${normalizedName} plugin command`,
          args: '[options]',
          handler: 'run',
        },
      },
      hooks: {
        onTaskStart: 'onTaskStart',
      },
      skillsDir: 'skills',
    };

    fs.writeFileSync(
      path.join(pluginDir, 'plugin.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8'
    );

    const entrySource = [
      `export async function run(options = {}) {`,
      `  const { plugin, ...rest } = options;`,
      `  return { plugin: plugin?.name ?? '${normalizedName}', options: rest };`,
      `}`,
      '',
      `export async function onTaskStart(payload = {}, context = {}) {`,
      `  return { plugin: context?.plugin?.name ?? '${normalizedName}', prompt: payload?.prompt ?? null };`,
      `}`,
      '',
      'export default {',
      '  commands: {',
      `    '/${normalizedName}': {`,
      `      description: 'Run the ${normalizedName} plugin command',`,
      `      args: '[options]',`,
      '      handler: run,',
      '    },',
      '  },',
      '  hooks: { onTaskStart },',
      '};',
      '',
    ].join('\n');

    fs.writeFileSync(path.join(pluginDir, 'index.js'), entrySource, 'utf8');

    const skillDir = path.join(pluginDir, 'skills', normalizedName);
    fs.mkdirSync(skillDir, { recursive: true });

    const skillBody = [
      `# ${normalizedName}`,
      '',
      'Bundled skill for the ' + normalizedName + ' plugin.',
      '',
      '## Rules',
      '',
      '1. Describe the first rule this skill enforces.',
    ].join('\n');

    fs.writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      serializeFrontmatter(
        {
          name: normalizedName,
          description: `Bundled skill for the ${normalizedName} plugin`,
          triggers: [normalizedName],
        },
        skillBody
      ),
      'utf8'
    );

    return path.resolve(pluginDir);
  }
}

export default PluginManager;

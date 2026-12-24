import { ACCENT, BOLD, DIM, formatTable, paint, roleMap, roleSummary } from './ui.js';

export const TOOLS = ['agy', 'opencode', 'claude', 'codex', 'cursor', 'kimi', 'copilot'];

const defaultWrite = (text) => process.stdout.write(text);

function writeLine(write, text = '') {
  write(`${text}\n`);
}

export function resolveAdapter(registry, tool) {
  if (!registry) return null;
  if (typeof registry.get === 'function') {
    try {
      const adapter = registry.get(tool);
      if (adapter) return adapter;
    } catch {
      // fall through to direct collection lookup
    }
  }
  const collection = registry.adapters ?? registry.registry;
  if (collection instanceof Map) return collection.get(tool) ?? null;
  if (collection && typeof collection === 'object') return collection[tool] ?? null;
  if (typeof registry.list === 'function') {
    try {
      const items = registry.list();
      if (Array.isArray(items)) {
        return items.find((item) => (item?.tool ?? item?.name) === tool) ?? null;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function modelLabel(entry) {
  if (entry == null) return null;
  if (typeof entry === 'string') return entry;
  if (typeof entry === 'object') return entry.id ?? entry.name ?? entry.model ?? entry.slug ?? null;
  return String(entry);
}

export function normalizeModels(result) {
  if (!result) return [];
  const list = Array.isArray(result)
    ? result
    : Array.isArray(result.models)
      ? result.models
      : Array.isArray(result.data)
        ? result.data
        : [];
  return list.map(modelLabel).filter((model) => typeof model === 'string' && model.length > 0);
}

export async function collectStatus(registry) {
  if (typeof registry?.checkAll !== 'function') return [];
  const result = await registry.checkAll();
  if (Array.isArray(result)) {
    return result.map((item) =>
      typeof item === 'string' ? { tool: item } : { ...item, tool: item?.tool ?? item?.name ?? '?' },
    );
  }
  if (result && typeof result === 'object') {
    return Object.entries(result).map(([tool, value]) =>
      value && typeof value === 'object'
        ? { ...value, tool: value.tool ?? tool }
        : { tool, installed: Boolean(value), ok: Boolean(value) },
    );
  }
  return [];
}

export function isInstalled(entry) {
  return Boolean(entry.installed ?? entry.ok ?? entry.available ?? entry.found);
}

export async function listModels({ registry, tools = TOOLS, write = defaultWrite } = {}) {
  for (const tool of tools) {
    const adapter = resolveAdapter(registry, tool);
    if (!adapter) {
      writeLine(write, `\n${paint(BOLD, tool)} ${paint(DIM, 'adapter not registered')}`);
      continue;
    }
    if (typeof adapter.listModels !== 'function') {
      writeLine(write, `\n${paint(BOLD, tool)} ${paint(DIM, 'listModels() unsupported')}`);
      continue;
    }
    try {
      const models = normalizeModels(await adapter.listModels());
      writeLine(write, `\n${paint(BOLD, tool)}`);
      if (!models.length) {
        writeLine(write, `  ${paint(DIM, 'no models reported')}`);
      } else {
        for (const model of models) writeLine(write, `  • ${model}`);
      }
    } catch (err) {
      writeLine(write, `\n${paint(BOLD, tool)} ${paint(ACCENT, 'error:')} ${err?.message ?? err}`);
    }
  }
}

export async function showStatus({ registry, config, workspacePath = process.cwd(), write = defaultWrite } = {}) {
  let entries = [];
  try {
    entries = await collectStatus(registry);
  } catch (err) {
    writeLine(write, `${paint(ACCENT, 'registry.checkAll() failed:')} ${err?.message ?? err}`);
  }

  writeLine(write, `\n${paint(BOLD, 'Binaries')}`);
  if (!entries.length) {
    writeLine(write, `  ${paint(DIM, 'no adapters registered')}`);
  } else {
    for (const entry of entries) {
      const version = entry.version ? ` v${entry.version}` : '';
      const location = entry.path ?? entry.binary ?? entry.executable ?? '';
      const label = isInstalled(entry) ? 'installed' : 'missing';
      writeLine(write, `  ${entry.tool}: ${label}${version}${location ? ` (${location})` : ''}`);
    }
  }

  writeLine(write, `\n${paint(BOLD, 'Configuration')}`);
  const roles = config ? roleMap(config) : {};
  const rows = Object.keys(roles).map((name) => {
    const role = roleSummary(config, name);
    return [name, `${role.tool} · ${role.model}`];
  });
  writeLine(write, rows.length ? formatTable(rows) : `  ${paint(DIM, 'no roles configured')}`);
  writeLine(write, `  ${paint(DIM, 'workspace:')} ${workspacePath}`);
}

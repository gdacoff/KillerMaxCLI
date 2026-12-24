export const RESET = '\x1b[0m';
export const DIM = '\x1b[2m';
export const BOLD = '\x1b[1m';
export const ACCENT = '\x1b[38;2;225;29;72m';

export function colorEnabled(stream = process.stdout) {
  if (!stream?.isTTY) return false;
  // The official interactive launcher opts into the brand palette even if
  // a parent shell injects NO_COLOR. Direct CLI invocations keep their preference.
  if (process.env.KILLERMAX_COLOR === '0') return false;
  if (process.env.KILLERMAX_COLOR === '1') return true;
  return !process.env.NO_COLOR;
}

export function paint(code, text, stream = process.stdout) {
  const value = String(text);
  return colorEnabled(stream) ? `${code}${value}${RESET}` : value;
}

export function formatTable(rows, indent = '  ') {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  const width = rows.reduce((max, [label]) => Math.max(max, String(label).length), 0);
  return rows
    .map(([label, description]) => `${indent}${paint(BOLD, String(label).padEnd(width))}  ${description}`)
    .join('\n');
}

export function roleMap(config) {
  if (typeof config?.listRoles === 'function') {
    const map = {};
    for (const role of config.listRoles()) map[role.name] = role;
    return map;
  }
  if (!config.roles || typeof config.roles !== 'object') config.roles = {};
  return config.roles;
}

export function roleEntry(config, name) {
  if (typeof config?.getRole === 'function') {
    return config.getRole(name) || {};
  }
  const role = roleMap(config)[name];
  return role && typeof role === 'object' ? role : {};
}

export function roleSummary(config, name) {
  const role = roleEntry(config, name);
  return {
    tool: role.tool ?? '-',
    model: role.model ?? '-',
    prompt: typeof role.prompt === 'string' ? role.prompt : '',
  };
}

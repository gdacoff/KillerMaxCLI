const PLUGIN_NAME_PATTERN = /^[a-z0-9_-]+$/;

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeCommandName(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function validateManifest(data) {
  if (!isPlainObject(data)) {
    throw new TypeError('plugin.json: expected a JSON object');
  }

  const rawName = data.name;
  if (typeof rawName !== 'string' || !rawName.trim()) {
    throw new Error('plugin.json: "name" is required and must be a string');
  }

  const name = rawName.trim();
  if (!PLUGIN_NAME_PATTERN.test(name)) {
    throw new Error(
      `plugin.json: invalid name "${name}" (expected lowercase letters, digits, "-" or "_")`
    );
  }

  const rawVersion = data.version;
  const version = rawVersion === undefined || rawVersion === null ? '0.1.0' : rawVersion;
  if (typeof version !== 'string' || !version.trim()) {
    throw new Error('plugin.json: "version" must be a non-empty string');
  }

  const rawDescription = data.description;
  const description = rawDescription === undefined || rawDescription === null ? '' : rawDescription;
  if (typeof description !== 'string') {
    throw new Error('plugin.json: "description" must be a string');
  }

  const rawCommands = data.commands;
  const commandsSource = rawCommands === undefined || rawCommands === null ? {} : rawCommands;
  if (!isPlainObject(commandsSource)) {
    throw new Error('plugin.json: "commands" must be an object');
  }

  const commands = {};
  for (const [key, value] of Object.entries(commandsSource)) {
    const commandName = normalizeCommandName(key);
    if (!commandName || commandName === '/') {
      throw new Error('plugin.json: "commands" keys must be non-empty command names');
    }
    commands[commandName] = value;
  }

  const rawHooks = data.hooks;
  const hooksSource = rawHooks === undefined || rawHooks === null ? {} : rawHooks;
  if (!isPlainObject(hooksSource)) {
    throw new Error('plugin.json: "hooks" must be an object');
  }

  const hooks = {};
  for (const [key, value] of Object.entries(hooksSource)) {
    const hookName = String(key ?? '').trim();
    if (!hookName) {
      throw new Error('plugin.json: "hooks" keys must be non-empty hook names');
    }
    hooks[hookName] = value;
  }

  const rawMcpServers = data.mcpServers;
  const mcpServersSource = rawMcpServers === undefined || rawMcpServers === null ? {} : rawMcpServers;
  if (!isPlainObject(mcpServersSource)) {
    throw new Error('plugin.json: "mcpServers" must be an object');
  }

  const rawSkillsDir = data.skillsDir;
  const skillsDirSource = rawSkillsDir === undefined || rawSkillsDir === null ? 'skills' : rawSkillsDir;
  if (typeof skillsDirSource !== 'string' || !skillsDirSource.trim()) {
    throw new Error('plugin.json: "skillsDir" must be a non-empty string');
  }

  return {
    name,
    version: version.trim(),
    description,
    commands,
    hooks,
    mcpServers: { ...mcpServersSource },
    skillsDir: skillsDirSource.trim(),
  };
}

export default validateManifest;

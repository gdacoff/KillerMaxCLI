import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { serializeFrontmatter } from './frontmatter.js';
import { Skill } from './skill.js';

const SKILL_FILENAMES = ['SKILL.md', 'skill.md', 'Skill.md'];
const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

function defaultInstructions(name) {
  return [
    `# ${name}`,
    '',
    'One sentence describing the standard this skill enforces.',
    '',
    '## When to use',
    '',
    '- Describe the prompts, file types, or tasks this skill applies to.',
    '',
    '## Rules',
    '',
    '1. State the first non-negotiable rule.',
    '2. State the second rule.',
  ].join('\n');
}

function findSkillFile(directory) {
  for (const filename of SKILL_FILENAMES) {
    const candidate = path.join(directory, filename);
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // candidate does not exist
    }
  }
  return null;
}

export class SkillRegistry {
  constructor({ workspacePath = process.cwd(), globalPath = null, bridgePaths = null } = {}) {
    this.workspacePath = path.resolve(workspacePath || process.cwd());
    this.globalPath = globalPath
      ? path.resolve(globalPath)
      : path.join(os.homedir(), '.killermax', 'skills');
    this.projectPath = path.join(this.workspacePath, '.killermax', 'skills');
    this.bridgePaths = bridgePaths !== null
      ? bridgePaths
      : (globalPath ? [] : [path.join(os.homedir(), '.gemini', 'config', 'skills')]);
    this.skills = new Map();
  }

  async load() {
    this.skills = new Map();
    this.disabled = new Set();
    const settings = path.join(this.workspacePath, '.killermax', 'skills-config.json');
    if (fs.existsSync(settings)) this.disabled = new Set(JSON.parse(fs.readFileSync(settings, 'utf8')).disabledSkills || []);
    for (const bPath of this.bridgePaths) {
      await this.loadDirectory(bPath, 'bridge:agy');
    }
    await this.loadDirectory(this.globalPath, 'global');
    await this.loadDirectory(this.projectPath, 'project');
    return this;
  }

  async loadDirectory(directory, scope) {
    let entries;
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }

    const discovered = [];

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;

      let file = null;
      let fallbackName = null;

      if (entry.isDirectory()) {
        file = findSkillFile(path.join(directory, entry.name));
        fallbackName = entry.name;
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        file = path.join(directory, entry.name);
        fallbackName = entry.name.replace(/\.md$/i, '');
      }

      if (!file) continue;

      let content;
      try {
        content = await fsp.readFile(file, 'utf8');
      } catch {
        continue;
      }

      const skill = Skill.fromMarkdown({ content, path: file, scope, fallbackName });
      if (skill) discovered.push(skill);
    }

    for (const skill of discovered) {
      this.registerSkill(skill);
    }
  }

  registerSkill(skill) {
    if (!skill || typeof skill.name !== 'string' || !skill.name) {
      throw new TypeError('SkillRegistry.registerSkill: expected a Skill instance with a name');
    }
    this.skills.set(skill.name, skill);
    return skill;
  }

  get(name) {
    if (typeof name !== 'string') return undefined;
    return this.skills.get(name.trim().toLowerCase());
  }

  list() {
    return [...this.skills.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  findMatching(text) {
    if (typeof text !== 'string' || !text.trim()) return [];
    return this.list().filter((skill) => !this.disabled?.has(skill.name) && skill.matches(text));
  }

  buildContext(text) {
    const matched = this.findMatching(text);
    if (!matched.length) return '';

    const header = [
      '## Active Skills',
      '',
      'The following skills are relevant to this task. Apply their instructions.',
      '',
    ].join('\n');

    return `${header}${matched.map((skill) => skill.toPromptSnippet()).join('\n\n')}`;
  }

  createSkill({ name, description = '', triggers = [], instructions = '', scope = 'project', exclusive = true } = {}) {
    const normalizedName = typeof name === 'string' ? name.trim().toLowerCase() : '';
    if (!normalizedName) {
      throw new TypeError('SkillRegistry.createSkill: "name" must be a non-empty string');
    }
    if (!SKILL_NAME_PATTERN.test(normalizedName) || normalizedName.includes('..')) {
      throw new Error(
        `SkillRegistry.createSkill: invalid name "${name}" (expected lowercase letters, digits, "-" or "_")`
      );
    }

    const body = typeof instructions === 'string' && instructions.trim() ? instructions.trim() : defaultInstructions(normalizedName);
    const skill = new Skill({ name: normalizedName, description, triggers, instructions: body, scope });

    const baseDir = skill.scope === 'global' ? this.globalPath : this.projectPath;
    const targetDir = path.join(baseDir, skill.name);
    fs.mkdirSync(baseDir, {recursive:true});
    try {
      fs.mkdirSync(targetDir, {recursive:!exclusive});
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      throw Object.assign(new Error('Папка скила уже существует. Выбери другое имя.'), {statusCode:409});
    }

    const filePath = path.join(targetDir, 'SKILL.md');
    const content = serializeFrontmatter(
      { name: skill.name, description: skill.description, triggers: skill.triggers },
      skill.instructions
    );
    fs.writeFileSync(filePath, content, {encoding:'utf8',flag:exclusive ? 'wx' : 'w'});

    skill.path = filePath;
    this.registerSkill(skill);

    return filePath;
  }
}

export default SkillRegistry;

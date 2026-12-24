import { parseFrontmatter } from './frontmatter.js';

function normalizeTriggers(triggers) {
  const source = Array.isArray(triggers)
    ? triggers
    : typeof triggers === 'string'
      ? triggers.split(',')
      : [];

  const seen = new Set();
  const normalized = [];

  for (const entry of source) {
    if (entry === null || entry === undefined) continue;
    const value = String(entry).trim().toLowerCase();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    normalized.push(value);
  }

  return normalized;
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim();
}

export class Skill {
  constructor({
    name,
    description = '',
    triggers = [],
    instructions = '',
    path = null,
    scope = 'project',
    rawAttributes = {},
  } = {}) {
    const normalizedName = normalizeText(name).toLowerCase();
    if (!normalizedName) {
      throw new TypeError('Skill: "name" must be a non-empty string');
    }

    this.name = normalizedName;
    this.description = normalizeText(description);
    this.triggers = normalizeTriggers(triggers);
    this.instructions = normalizeText(instructions);
    this.path = typeof path === 'string' && path.trim() ? path : null;
    this.scope = typeof scope === 'string' && scope.trim() ? scope.trim() : 'project';
    this.rawAttributes = rawAttributes && typeof rawAttributes === 'object' ? { ...rawAttributes } : {};
  }

  matches(text) {
    if (typeof text !== 'string') return false;
    const haystack = text.toLowerCase();
    if (!haystack.trim()) return false;

    const terms = [this.name, ...this.triggers];
    for (const term of terms) {
      if (term && haystack.includes(term)) return true;
    }
    return false;
  }

  toPromptSnippet() {
    return [
      `### Skill: ${this.name}`,
      `Description: ${this.description}`,
      'Instructions:',
      this.instructions,
    ].join('\n');
  }

  static fromMarkdown({ content, path = null, scope = 'project', fallbackName = null } = {}) {
    const { attributes, body } = parseFrontmatter(typeof content === 'string' ? content : '');

    const declaredName = attributes.name ?? attributes.skill ?? fallbackName;
    const name = normalizeText(declaredName);
    if (!name) return null;

    const triggers = attributes.triggers ?? attributes.trigger ?? attributes.keywords ?? [];

    return new Skill({
      name,
      description: attributes.description ?? '',
      triggers,
      instructions: body.trim(),
      path,
      scope,
      rawAttributes: attributes,
    });
  }
}

export default Skill;

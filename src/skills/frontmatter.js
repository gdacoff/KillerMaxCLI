import { parse, stringify } from 'yaml';

export function parseFrontmatter(content = '') {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(content);
  if (!match || match.index !== 0) return { attributes: {}, body: content };
  const attributes = parse(match[1], { maxAliasCount: 20 }) ?? {};
  return { attributes, body: content.slice(match[0].length) };
}

export function serializeFrontmatter(attributes, body = '') {
  return '---\n' + stringify(attributes) + '---\n' + body;
}

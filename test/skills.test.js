import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFrontmatter, serializeFrontmatter } from '../src/skills/frontmatter.js';
import { Skill } from '../src/skills/skill.js';
import { SkillRegistry } from '../src/skills/registry.js';

test('parseFrontmatter parses attributes and body cleanly', () => {
  const content = `---
name: frontend-design
description: "Premium UI/UX guidelines"
version: 1.0.0
active: true
triggers:
  - ui
  - design
  - css
---
# Frontend Standards

Enforce modern CSS and micro-interactions.
`;

  const { attributes, body } = parseFrontmatter(content);
  assert.equal(attributes.name, 'frontend-design');
  assert.equal(attributes.description, 'Premium UI/UX guidelines');
  assert.equal(attributes.version, '1.0.0');
  assert.equal(attributes.active, true);
  assert.deepEqual(attributes.triggers, ['ui', 'design', 'css']);
  assert.match(body, /# Frontend Standards/);
});

test('parseFrontmatter supports inline list triggers', () => {
  const content = `---
name: unslop
triggers: [fluff, preamble, corporate]
---
Eliminate conversational fluff.
`;

  const { attributes, body } = parseFrontmatter(content);
  assert.equal(attributes.name, 'unslop');
  assert.deepEqual(attributes.triggers, ['fluff', 'preamble', 'corporate']);
  assert.match(body, /Eliminate conversational fluff/);
});

test('parseFrontmatter gracefully handles missing or unclosed frontmatter', () => {
  const plain = '# Just plain markdown';
  const res1 = parseFrontmatter(plain);
  assert.deepEqual(res1.attributes, {});
  assert.equal(res1.body, plain);

  const unclosed = '---\nname: test\n# Never closed';
  const res2 = parseFrontmatter(unclosed);
  assert.deepEqual(res2.attributes, {});
  assert.equal(res2.body, unclosed);
});

test('serializeFrontmatter formats valid frontmatter block and body', () => {
  const attrs = {
    name: 'perf-audit',
    description: 'Performance engineering',
    triggers: ['perf', 'latency'],
  };
  const body = 'Keep latency under 50ms.';

  const serialized = serializeFrontmatter(attrs, body);
  assert.match(serialized, /^---\n/);
  assert.match(serialized, /name: perf-audit/);
  assert.match(serialized, /description: Performance engineering/);
  assert.match(serialized, /triggers:\n  - perf\n  - latency/);
  assert.match(serialized, /Keep latency under 50ms\./);

  const parsed = parseFrontmatter(serialized);
  assert.equal(parsed.attributes.name, 'perf-audit');
  assert.deepEqual(parsed.attributes.triggers, ['perf', 'latency']);
  assert.equal(parsed.body.trim(), body);
});

test('Skill matches by name and trigger keywords case-insensitively', () => {
  const skill = new Skill({
    name: 'security-guidance',
    description: 'Zero-trust input validation',
    triggers: ['security', 'sql', 'xss'],
    instructions: 'Always sanitize inputs.',
  });

  assert.equal(skill.matches('Please do a security review'), true);
  assert.equal(skill.matches('Prevent SQL injection here'), true);
  assert.equal(skill.matches('Use security-guidance standard'), true);
  assert.equal(skill.matches('Just write a simple hello world function'), false);
  assert.equal(skill.matches(''), false);
});

test('Skill toPromptSnippet formats active instructions', () => {
  const skill = new Skill({
    name: 'db-migration',
    description: 'Safe schema changes',
    instructions: 'Always use Expand-and-Contract.',
  });

  const snippet = skill.toPromptSnippet();
  assert.match(snippet, /### Skill: db-migration/);
  assert.match(snippet, /Description: Safe schema changes/);
  assert.match(snippet, /Instructions:\nAlways use Expand-and-Contract\./);
});

test('SkillRegistry loads skills, matches tasks, builds context, and scaffolds new skill', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-skill-test-'));
  const globalSkillsDir = path.join(tempDir, 'global-skills');
  const projectSkillsDir = path.join(tempDir, 'workspace', '.killermax', 'skills');

  try {
    fs.mkdirSync(globalSkillsDir, { recursive: true });
    fs.mkdirSync(projectSkillsDir, { recursive: true });

    // 1. Create a global skill in standalone file
    fs.writeFileSync(
      path.join(globalSkillsDir, 'unslop.md'),
      `---
name: unslop
description: Eliminate filler
triggers: [fluff, filler]
---
Cut out corporate preambles.
`
    );

    // 2. Create a global skill that will be overridden by project
    fs.writeFileSync(
      path.join(globalSkillsDir, 'test-style.md'),
      `---
name: test-style
description: Global style
---
Global test style.
`
    );

    // 3. Create project skill directory overriding test-style
    const projectSkillFolder = path.join(projectSkillsDir, 'test-style');
    fs.mkdirSync(projectSkillFolder, { recursive: true });
    fs.writeFileSync(
      path.join(projectSkillFolder, 'SKILL.md'),
      `---
name: test-style
description: Project specific style
triggers: [tdd, testing]
---
Use node:test strictly.
`
    );

    const registry = new SkillRegistry({
      workspacePath: path.join(tempDir, 'workspace'),
      globalPath: globalSkillsDir,
    });

    await registry.load();
    const skills = registry.list();
    assert.equal(skills.length, 2);

    const unslop = registry.get('unslop');
    assert.equal(unslop.scope, 'global');

    const testStyle = registry.get('test-style');
    assert.equal(testStyle.scope, 'project');
    assert.match(testStyle.instructions, /Use node:test strictly/);

    // Matching
    const matched = registry.findMatching('Let us write some tdd tests');
    assert.equal(matched.length, 1);
    assert.equal(matched[0].name, 'test-style');

    const context = registry.buildContext('Remove the fluff and filler');
    assert.match(context, /## Active Skills/);
    assert.match(context, /### Skill: unslop/);

    // Scaffolding via createSkill
    const createdPath = registry.createSkill({
      name: 'perf-audit',
      description: 'Audit render loops',
      triggers: ['perf', 'render'],
      scope: 'project',
    });
    assert.equal(fs.existsSync(createdPath), true);
    assert.match(createdPath, /perf-audit[\\/]SKILL\.md/);

    const createdContent = fs.readFileSync(createdPath, 'utf8');
    assert.match(createdContent, /name: perf-audit/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBanner } from '../src/cli/banner.js';
import { ACCENT, colorEnabled, paint } from '../src/cli/ui.js';

function withoutColor(fn) {
  const previous = process.env.NO_COLOR;
  process.env.NO_COLOR = '1';
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = previous;
  }
}

test('buildBanner renders roles and workspace without ANSI colors when NO_COLOR is set', () => {
  const banner = withoutColor(() =>
    buildBanner(
      {
        getRole(name) {
          if (name === 'lead') return { tool: 'agy', model: 'gemini' };
          if (name === 'coder') return { tool: 'opencode', model: 'deepseek' };
          return null;
        },
      },
      'C:/workspace',
    ),
  );

  assert.ok(!banner.includes('\x1b['), 'banner must not contain ANSI escapes');
  assert.match(banner, /Lead:\s+agy \(gemini\)/);
  assert.match(banner, /Coder:\s+opencode \(deepseek\)/);
  assert.match(banner, /Workspace:\s+C:\/workspace/);
});

test('interactive launcher honors explicit crimson while redirected output remains plain', () => {
  const prior = process.env.KILLERMAX_COLOR;
  try {
    process.env.KILLERMAX_COLOR='1';
    withoutColor(() => {
      assert.equal(colorEnabled({isTTY:true}), true);
      assert.equal(colorEnabled({isTTY:false}), false);
      assert.match(paint(ACCENT,'V',{isTTY:true}), /^\x1b\[38;2;225;29;72mV\x1b\[0m$/);
      assert.equal(paint(ACCENT,'V',{isTTY:false}),'V');
    });
    process.env.KILLERMAX_COLOR='0';
    assert.equal(colorEnabled({isTTY:true}),false);
  } finally {
    if (prior===undefined) delete process.env.KILLERMAX_COLOR;
    else process.env.KILLERMAX_COLOR=prior;
  }
});

test('buildBanner supports plain config objects and reports missing roles', () => {
  const banner = withoutColor(() => buildBanner({ roles: { lead: { tool: 'agy' } } }, '/tmp/work'));

  assert.match(banner, /Lead:\s+agy \(unknown\)/);
  assert.match(banner, /Coder:\s+not configured/);
});

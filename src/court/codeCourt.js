import { GitSandbox } from '../git/sandbox.js';

const rules = [
  ['conflicts', 'Маркеры конфликтов Git', /^(?:<{7} |={7}$|>{7} )/],
  ['debugger', 'Оставленные точки останова', /^\s*debugger\s*;?\s*(?:\/\/.*)?$/],
  ['whitespace', 'Пробелы в конце строк', /[ \t]+$/],
];

export class CodeCourt {
  async judge({ diff, workspacePath = process.cwd() } = {}) {
    const patch = diff || new GitSandbox({ repoPath: workspacePath }).getDiff();
    const matches = rules.map(() => []);
    let file, line, count = 0;
    for (const row of patch.split(/\r?\n/)) {
      if (row.startsWith('diff --git ')) { line = null; continue; }
      if (line == null && row.startsWith('+++ ')) { file = row.slice(4).replace(/^b\//, '').replace(/\t$/, ''); continue; }
      const hunk = row.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
      if (hunk) { line = Number(hunk[1]); continue; }
      if (line == null) continue;
      if (row.startsWith('+')) {
        count++;
        rules.forEach(([, , pattern], i) => {
          if (pattern.test(row.slice(1))) matches[i].push(file + ':' + line);
        });
      }
      if (/^[+ ]/.test(row)) line++;
    }
    const checks = count ? rules.map(([id, name], i) => ({
      id, name, passed: !matches[i].length, status: matches[i].length ? 'FAIL' : 'PASS',
      details: matches[i].length ? matches[i].slice(0, 5).join(', ') : 'Не обнаружены',
    })) : [];
    const issues = checks.filter(c => !c.passed).map(c => c.name + ' — ' + c.details);
    return {
      verdict: !count ? 'NO_CHANGES' : issues.length ? 'REVIEW' : 'PASS',
      score: count ? Math.round(100 * (1 - issues.length / checks.length)) : null,
      summary: count ? 'Добавленных строк проверено — ' + count : 'Нет добавленных строк для проверки. Без Git сначала создай снимок.',
      checks, invariants: checks, issues, timestamp: new Date().toISOString(),
    };
  }
}

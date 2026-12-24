// Economy mode only compresses information that can be reconstructed exactly.
// Non-log code, unique diagnostics, the user's requirements, history and skills
// remain available to both roles. Full mode is always an escape hatch.
const OPEN = /^ {0,3}(~{3,}|\x60{3,})[ \t]*([^\r\n]*)$/;
function closing(line, marker) {
  const match = line.match(/^ {0,3}(~{3,}|\x60{3,})[ \t]*\r?$/);
  return !!match && match[1][0] === marker[0] && match[1].length >= marker.length;
}
export function compactLogs(input) {
  const lines = input.split('\n');
  const result = [];
  for (let i=0; i<lines.length; i++) {
    const opener = lines[i].replace(/\r$/, '').match(OPEN);
    if (!opener) { result.push(lines[i]); continue; }
    const marker = opener[1];
    let end = i+1;
    while (end<lines.length && !closing(lines[end], marker)) end++;
    // A malformed/unclosed fence can contain anything. Preserve it verbatim.
    if (end === lines.length) { for (; i<lines.length; i++) result.push(lines[i]); break; }
    result.push(lines[i]);
    if (!/^(log|logs|console|stderr|stdout)$/i.test(opener[2].trim())) {
      for (let j=i+1; j<=end; j++) result.push(lines[j]);
      i = end;
      continue;
    }
    for (let j=i+1; j<end; j++) {
      const line = lines[j];
      let next = j+1;
      while (next<end && lines[next]===line) next++;
      const count = next-j;
      const compact = '[KillerMax: '+count+' identical lines] '+line;
      // Use observable savings only. Keep the exact line and multiplicity.
      if (count>=3 && line.trim().length>=12 && compact.length < count*(line.length+1)-1) {
        result.push(compact);
        j=next-1;
      } else {
        result.push(line);
      }
    }
    result.push(lines[end]);
    i=end;
  }
  return result.join('\n');
}

function withoutEcho(plan, task) {
  if (task.length<100) return plan;
  // Remove only an exact standalone prefix, never text inside code or a quote.
  // Coder receives the complete task immediately after the plan.
  if (plan===task) return '[Lead repeated Original Task verbatim.]';
  if (plan.startsWith(task+'\n\n')) return '[Original Task repeated; see below.]'+plan.slice(task.length);
  if (plan.startsWith(task+'\r\n\r\n')) return '[Original Task repeated; see below.]'+plan.slice(task.length);
  return plan;
}

function customRoleText(text, builtIn) {
  // Drop only the exact stock role sentence, already enforced below. User
  // prompts and any effort hint are left untouched.
  if (text===builtIn) return '';
  if (text.startsWith(builtIn+'\n')) return text.slice(builtIn.length+1);
  return text;
}
const toolsHint = 'Verify APIs; kil docs <query>, kil browse <url>.\n';

export function compactPair({prompt, history='', skills, leadPrompt, coderPrompt, conversational, leadRole, coderRole, leadModel, coderModel}) {
  const task = compactLogs(prompt);
  const context = history + (skills ? skills + '\n\n' : '');
  const header = (role, current, model) =>
    (conversational ? '[KillerMax CLI Team Context]\n' : '')+role+' running via '+current.tool+' / '+model+'. Speak only for yourself.\n';
  const lead = header('LEAD',leadRole,leadModel) + (conversational
    ? 'Casual chat. Reply briefly; no tools or edits.\n'
    : 'Strict spec; no edits. Give Coder steps, constraints, risks, tests. Do not echo task.\n'+toolsHint);
  const coder = header('CODER',coderRole,coderModel) + (conversational
    ? 'Casual chat. Reply briefly; no tools or edits.\n'
    : 'Implement clean code and verify user task; plan is guidance. Report changes, checks, limits.\n'+toolsHint);
  return {
    lead:lead + customRoleText(leadPrompt,'You are Lead Architect. Formulate strict specs.') + '\n\n' + context + (conversational ? 'User asked the team: "'+task+'"' : 'Task: '+task),
    coder(plan) {
      const transfer = compactLogs(withoutEcho(withoutEcho(plan, prompt), task));
      return coder + customRoleText(coderPrompt,'You are Autonomous Coder. Implement clean working code.') + '\n\n' + context + (conversational
        ? 'User asked the team: "'+task+'"\nLead Architect ('+leadRole.tool+' / '+leadModel+') answered:\n'+transfer
        : 'Architecture Plan:\n'+transfer+'\n\nOriginal Task: '+task);
    },
  };
}

export function useCompactTeam(config, enabled) {
  if (typeof enabled !== 'boolean') throw new TypeError('Expected boolean for compact mode');
  config.transaction(() => { config.config.settings.memorySaver = enabled; });
  return config.getConfig().settings.memorySaver;
}


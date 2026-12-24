import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AntigravityAdapter } from '../adapters/antigravity.adapter.js';
import { OpencodeAdapter } from '../adapters/opencode.adapter.js';
import { DEFAULT_CONFIG } from '../config.js';
import { TeamPipeline } from './pipeline.js';

const peer = fileURLToPath(new URL('../diagnostic-peer.js',import.meta.url));
const roles = {
  lead:{...DEFAULT_CONFIG.roles.lead,model:'offline-lead'},
  coder:{...DEFAULT_CONFIG.roles.coder,model:'offline-coder'},
};
const fixtureConfig = { getRole: role => roles[role] };
const task = 'Сложи числа из input.json. Сохрани результат в sum.json и проверь отрицательные числа.';

export async function inspectTeam(config, registry) {
  const roles = await Promise.all(['lead','coder'].map(async name => {
    const {tool,model} = config.getRole(name);
    const adapter = registry.get(tool);
    const available = typeof adapter?.isAvailable === 'function' ? await adapter.isAvailable() : null;
    return {name,tool,model,available};
  }));
  return {roles,compact:config.getConfig().settings.memorySaver !== false};
}

export async function verifyTransfer({compact=true}={}) {
  const dir = await mkdtemp(join(tmpdir(),'kil-pair-'));
  const pids = [];
  function simulated(Adapter,role) {
    return new class extends Adapter {
      getCommand() { return process.execPath; }
      getArgs(options) { return [peer,role,...super.getArgs(options)]; }
      run(options) {
        const job = super.run(options);
        pids.push(this.child?.pid);
        return job;
      }
    }({command:process.execPath,catalogPreflight:false});
  }
  const peers = {antigravity:simulated(AntigravityAdapter,'lead'), opencode:simulated(OpencodeAdapter,'coder')};
  try {
    await writeFile(join(dir,'input.json'),'[8, -3, 10, 4]');
    const stages = [];
    const result = await new TeamPipeline().runTeamTask({
      prompt:task, config:fixtureConfig, registry:{get:name=>peers[name]}, workspacePath:dir,
      compact, signal:AbortSignal.timeout(12000),
      onStageChange:stage=>stages.push(stage.stage+':'+stage.status),
    });
    const output = JSON.parse(await readFile(join(dir,'sum.json'),'utf8'));
    if (pids.length!==2 || !pids[0] || pids[0]===pids[1] || output.pid!==pids[1] ||
        !result.leadOutput.includes('Pass '+output.ticket+'.') || output.sum!==19 ||
        !result.coderOutput.includes('Sum 19.') ||
        stages.join(',')!=='lead:start,lead:complete,coder:start,coder:complete') {
      throw new Error('Проверка передачи данных не прошла.');
    }
    return {processes:2,handedOff:true,verified:true,sum:output.sum,compact};
  } finally { await rm(dir,{recursive:true,force:true,maxRetries:4}); }
}

let encoder;
async function tokenize() {
  if (!encoder) {
    const [{Tiktoken},{default:ranks}] = await Promise.all([
      import('js-tiktoken/lite'),import('js-tiktoken/ranks/o200k_base'),
    ]);
    encoder = new Tiktoken(ranks);
  }
  return text=>encoder.encode(text,[],[]).length;
}

// Compare the literal adapter inputs for both isolated roles and both team
// modes using the same fixed responses. The raw prompt baseline is a neutral
// lower bound, NOT measured usage of an external CLI or its internal context.
export async function comparePrompts(prompt, plan, reply, {history='', skills=''}={}) {
  const size = await tokenize();
  async function measure(mode) {
    const inputs = [];
    const registry = {get:tool=>({run:async options=>{
      inputs.push(options.prompt);
      return {output:tool==='antigravity'?plan:reply};
    }})};
    const pipeline = new TeamPipeline();
    const options = {config:fixtureConfig,registry,prompt,history,skillRegistry:{buildContext:()=>skills}};
    if (mode === 'independent') {
      await pipeline.runLeadTask(options);
      await pipeline.runCoderTask(options);
    } else {
      await pipeline.runTeamTask({...options,compact:mode==='compact'});
    }
    return size(inputs[0])+size(inputs[1]);
  }
  const output = size(plan)+size(reply);
  const independent = await measure('independent');
  const full = await measure('full');
  const compact = await measure('compact');
  const bare = 2*size(prompt);
  return {
    full, compact, bare, independent, output,
    fullToCompact: full/compact,
    independentToCompact: independent/compact,
    bareToCompact: bare/compact,
    // These totals include only the fixed example outputs, not tool traces.
    totals:{full:full+output,compact:compact+output,independent:independent+output,bare:bare+output},
  };
}

export async function checkTeam() {
  const verification = await verifyTransfer({compact:true});
  const fullVerification = await verifyTransfer({compact:false});
  const logs = Array(16).fill('ERROR worker: cannot open input.json (ENOENT), retry scheduled in 250 ms').join('\n');
  const samples = [
    ['Короткая задача',task,'Read input.json. Check negatives. Write sum.json.','Сумма 19. Проверка пройдена.'],
    ['Задача с кодом','Исправь потерю нулей. Сохрани порядок и проверь пустой массив.\n~~~js\nconst clean = a => a.filter(Boolean);\n~~~',
      'Filter only null and undefined. Cover zeros and empty arrays.','Исправил фильтр и проверил три случая.'],
    ['Повторяющийся лог',task+'\n~~~log\n'+logs+'\nERROR retries exhausted\n~~~',
      'Check missing input.json before reading. Report the missing file once.','Добавил проверку файла и сохранил оригинальное сообщение об ошибке.'],
  ];
  const rows = [];
  for (const [label,prompt,plan,reply] of samples) {
    rows.push({label,...await comparePrompts(prompt,plan,reply)});
  }
  return {verification,fullVerification,encoding:'o200k_base',rows};
}

export function printReport(settings, report) {
  const lines = settings.roles.map(r => r.name+' · '+r.tool+' · '+(r.available===true?'найден':r.available===false?'не найден':'не проверен'));
  lines.push('Офлайн-проверка пройдена. Два локальных процесса, передача плана и проверка sum.json (оба режима).',
    'Внешние модели не запускались. Не проверены авторизация, доступ к модели, реальное качество и расход API.',
    'Входные токены '+report.encoding+': сырой запрос ×2 / отдельные роли KillerMax / полный режим / компактный режим / фиксированные ответы',
    'Сырые запросы не включают внутренние инструкции, инструменты или историю внешних CLI; это только нижняя ориентировочная граница.');
  for (const r of report.rows) {
    lines.push(r.label+'   '+[r.bare,r.independent,r.full,r.compact,r.output].join(' / ')+
      '  · экономия против отдельных ролей (входы): '+r.independentToCompact.toFixed(2)+'×');
  }
  return lines.join('\n');
}


#!/usr/bin/env node
import fs from 'node:fs';
import config from '../config.js';
import registry from '../adapters/registry.js';
import pipeline from '../orchestrator/pipeline.js';
import { printBanner } from './banner.js';
import { startRepl } from './repl.js';
import { listModels, showStatus } from './diagnostics.js';
import { SkillRegistry } from '../skills/registry.js';
import { PluginManager } from '../plugins/manager.js';
import { UsageModal } from './usageModal.js';
import { runRecorded } from '../session/run.js';
import { cleanText } from './terminalLayout.js';
import { colorEnabled } from './ui.js';

const PACKAGE_URL = new URL('../../package.json', import.meta.url);

function readVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(PACKAGE_URL, 'utf8'));
    return typeof pkg.version === 'string' && pkg.version.length ? pkg.version : '0.1.0';
  } catch {
    return '0.1.0';
  }
}

const VERSION = readVersion();

const HELP = [
  'KillerMax CLI — multi-agent orchestration',
  '',
  'Usage:',
  '  kil                                 Start the interactive REPL',
  '  kil -c, --continue                  Resume the last conversation context',
  '  kil durer, kil dr                   Open Albrecht Dürer session archives',
  '  kil deepwork <time> [usd] "<task>"  Iterate on a task with time and budget limits',
  '  kil doctor                          Verify the team with offline test processes',
  '  kil connect [engine]                Show or run official CLI sign-in (no generation)',
  '  kil doctor connections              Check installed CLI auth/catalogue metadata; no model requests',
  '  kil economy [on|off]                Toggle compact team prompts',
  '  kil team "<task>"                   Run the agent team on a task',
  '  kil ensemble "<task>"               Run multi-CLI parallel ensemble on a task',
  '  kil "<task>"                        Shorthand for kil team',
  '  kil checkpoint [name]               Save a working tree snapshot',
  '  kil checkpoints                     List snapshots for this workspace',
  '  kil undo [id]                       Restore a snapshot with an automatic backup',
  '  kil diff [id]                       Show changes against HEAD or a snapshot',
  '  kil judge                           Check added lines for common mistakes',
  '  kil audit                           Check a local HTML build in Chromium',
  '  kil usage                           Show live model quotas and API balances',
  '  kil skill list                      List available universal skills',
  '  kil skill create <name>             Scaffold a new skill directory',
  '  kil plugin list                     List installed plugins',
  '  kil plugin create <name>            Scaffold a new plugin directory',
  '  kil browse <url>                    Read a web page as Markdown',
  '  kil docs <query>                    Search and fetch live documentation for package or API',
  '  kil search <query>                  Look up web results',
  '  kil browser [fetch|status]          Manage the local browser engine',
  '',
  'Options:',
  '  -c, --continue                      Resume last conversation session',
  '  -h, --help                          Show this help',
  '  -v, --version                       Print the CLI version',
  '      --status                        Show adapter binary status and configuration',
  '      --models                        List adapter models and defaults',
].join('\n');

function printHelp() {
  process.stdout.write(`${HELP}\n`);
}

async function runTask(prompt, workspacePath, continueLast=false) {
  if (typeof pipeline?.runTeamTask !== 'function') {
    throw new Error('pipeline.runTeamTask is unavailable');
  }
  printBanner(config, workspacePath);
  const skillRegistry = new SkillRegistry({ workspacePath });
  const pluginManager = new PluginManager({ workspacePath, skillRegistry });
  await skillRegistry.load();
  await pluginManager.loadAll();
  const recorded=await runRecorded({workspacePath,config,prompt,continueLast,execute:async({signal,history})=>{
  const result = await pipeline.runTeamTask({signal,history,
    skillRegistry, pluginManager,
    prompt,
    config,
    registry,
    workspacePath,
    onLeadOutput: text => process.stdout.write('\n' + text + '\n'),
  });
  process.stdout.write('\n' + result.coderOutput + '\n');
  return {content:['### Lead',result.leadOutput,'### Coder',result.coderOutput].join('\n\n'),metadata:{transfer:result.transfer}};
  }});
  return recorded;
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const separator = rawArgs.indexOf('--');
  const optionArgs = separator < 0 ? rawArgs : rawArgs.slice(0, separator);
  const literalArgs = separator < 0 ? [] : rawArgs.slice(separator + 1);
  const knownFlags = new Set(['-h', '--help', '-v', '--version', '--status', '--models', '--usage', '--quota', '-c', '--continue', '--durer', '--dr']);
  const argv = [...optionArgs.filter(arg => !knownFlags.has(arg)), ...literalArgs];
  const workspacePath = process.cwd();
  const hasFlag = (...names) => optionArgs.some((arg) => names.includes(arg));

  if (hasFlag('-h', '--help')) {
    printHelp();
    return 0;
  }

  if (hasFlag('-v', '--version')) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  if (hasFlag('--status')) {
    await showStatus({ registry, config, workspacePath });
    return 0;
  }

  if (hasFlag('--models')) {
    await listModels({ registry });
    return 0;
  }

  if (hasFlag('--usage') || hasFlag('--quota') || argv[0] === 'usage' || argv[0] === 'quota') {
    const modal = new UsageModal({ registry, config });
    await modal.open();
    for (const l of modal.getLines(80)) {
      process.stdout.write(cleanText(l,colorEnabled())+'\n');
    }
    return 0;
  }

  const continueLast = hasFlag('-c', '--continue');
  const openDurer = hasFlag('--durer', '--dr') || argv[0] === 'durer' || argv[0] === 'dr';

  const unknown = optionArgs.find((arg) => arg.startsWith('-') && !knownFlags.has(arg));
  if (unknown) {
    process.stderr.write(`Unknown option: ${unknown}\n\n`);
    printHelp();
    return 1;
  }

  const [first] = argv;

  if(first==='connect'){
    const {listLoginSpecs,runLoginHere}=await import('../adapters/login.js');
    if(argv[1]){if(argv.length>3||(argv[2]&&argv[2]!=='switch'))throw new Error('Usage: kil connect <engine> [switch]');return await runLoginHere(argv[1],registry,{force:argv[2]==='switch'});}
    process.stdout.write('Connect your two CLI engines. Sign in directly with the provider; MAX does not ask for API keys.\n'+listLoginSpecs().map(s=>'  kil connect '+s.tool+'  -  '+s.displayCommand).join('\n')+'\nThen run kil doctor connections and /setup to choose current models.\n');
    return 0;
  }
  if (first === 'doctor') {
    if (argv[1]==='connections') {
      const {checkTeamConnectivity,printConnectivity}=await import('../adapters/connectivity.js');
      const report=await checkTeamConnectivity(config,registry,{cwd:workspacePath});
      process.stdout.write(printConnectivity(report)+'\n');
      return report.roles.some(r=>r.available===false || r.catalog==='missing' || r.authentication==='not-signed-in')?1:0;
    }
    if (argv[1]) throw new Error('kil doctor [connections]');
    const {checkTeam,inspectTeam,printReport} = await import('../orchestrator/teamCheck.js');
    const settings = await inspectTeam(config,registry);
    process.stdout.write(printReport(settings,await checkTeam()) + '\n');
    return 0;
  }
  if (first === 'economy') {
    const {useCompactTeam} = await import('../orchestrator/compact.js');
    if (argv[1] && !['on','off'].includes(argv[1])) throw new Error('kil economy [on|off]');
    if (argv[1]) useCompactTeam(config,argv[1] === 'on');
    process.stdout.write('Compact team prompts ' + (config.getConfig().settings.memorySaver ? 'on' : 'off') + '\n');
    return 0;
  }

  if (first === 'browse') {
    const url = argv[1];
    if (!url) {
      process.stderr.write('kil: missing URL. Usage: kil browse <url>\n');
      return 1;
    }
    const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
    const md = await getCamoufoxBrowser().fetchUrl(url);
    process.stdout.write(`${md}\n`);
    return 0;
  }

  if (first === 'docs') {
    const query = argv.slice(1).join(' ').trim();
    if (!query) {
      process.stderr.write('kil: missing query. Usage: kil docs <package or query>\n');
      return 1;
    }
    const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
    const md = await getCamoufoxBrowser().getDocs(query);
    process.stdout.write(`${md}\n`);
    return 0;
  }

  if (first === 'search') {
    const query = argv.slice(1).join(' ').trim();
    if (!query) {
      process.stderr.write('kil: missing query. Usage: kil search <query>\n');
      return 1;
    }
    const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
    const results = await getCamoufoxBrowser().search(query);
    if (!results.length) {
      process.stdout.write('No results found.\n');
    } else {
      for (const r of results) {
        process.stdout.write(`• ${r.title}\n  ${r.url}\n  ${r.snippet}\n\n`);
      }
    }
    return 0;
  }

  if (first === 'checkpoint' || first === 'cp') {
    const label = argv.slice(1).join(' ').trim() || 'manual';
    const { getGitSandbox } = await import('../git/sandbox.js');
    const s = getGitSandbox(workspacePath);
    const cp = s.createCheckpoint(label);
    process.stdout.write(`\u2714 Snapshot #${cp.id} saved: "${cp.label}"\n`);
    return 0;
  }

  if (first === 'checkpoints') {
    const { getGitSandbox } = await import('../git/sandbox.js');
    const s = getGitSandbox(workspacePath);
    const list = s.listCheckpoints();
    if (!list.length) {
      process.stdout.write('No checkpoints found.\n');
    } else {
      process.stdout.write(`Checkpoints (${list.length}):\n`);
      for (const c of list) {
        process.stdout.write(`  • #${c.id} [${c.timestamp}] ${c.label} (${c.filesChanged} files)\n`);
      }
    }
    return 0;
  }

  if (first === 'undo') {
    const id = argv[1] || null;
    const { getGitSandbox } = await import('../git/sandbox.js');
    const s = getGitSandbox(workspacePath);
    const res = s.undo(id);
    process.stdout.write(`\u2714 Rolled back to snapshot #${res.checkpointId} ("${res.label}"). Previous state: #${res.backupId}\n`);
    return 0;
  }

  if (first === 'judge' || first === 'audit') {
    const { runCheck } = await import('./checks.js');
    const report = await runCheck(first, workspacePath);
    process.stdout.write(report.text + '\n');
    return report.ok ? 0 : 1;
  }

  if (first === 'diff') {
    const id = argv[1] || null;
    const { getGitSandbox } = await import('../git/sandbox.js');
    const s = getGitSandbox(workspacePath);
    const out = s.getDiff(id);
    process.stdout.write(out ? `${out}\n` : 'No changes detected.\n');
    return 0;
  }

  if (first === 'browser') {
    const sub = argv[1] || 'status';
    const { getCamoufoxBrowser } = await import('../browser/camoufox.js');
    const browser = getCamoufoxBrowser();
    if (sub === 'fetch' || sub === 'install') {
      process.stdout.write('Fetching Camoufox browser binary...\n');
      await browser.fetchBinary((m) => process.stdout.write(`${m}\n`));
      process.stdout.write('\n✔ Camoufox browser ready!\n');
      return 0;
    }
    const s = await browser.getStatus();
    process.stdout.write(
      `Camoufox Status:\n  Engine: ${s.engine}\n  Available: ${s.available ? '✔ Yes' : '✘ No'}\n  Binary: ${s.binaryPath || 'not downloaded'}\n  Cache items: ${s.cacheCount} (${s.cacheSize} bytes)\n`
    );
    return 0;
  }

  if (first === 'durer' || first === 'dr' || openDurer) {
    startRepl({ config, registry, workspacePath, openDurer: true });
    return 0;
  }

  if (continueLast && !first) {
    startRepl({ config, registry, workspacePath, continueLast: true });
    return 0;
  }

  if (first === 'deepwork') {
    const rest = argv.slice(1);
    if (!rest.length) {
      process.stderr.write('Usage: kil deepwork <duration> [budgetUsd] "<task>"\nExample: kil deepwork 30m 2.00 "Build NeoForge mod"\n');
      return 1;
    }
    const { default: deepWorkEngine, parseDuration } = await import('../orchestrator/deepWork.js');
    const durMs = parseDuration(rest[0]);
    let budgetUsd = 2.00;
    let taskPrompt = '';
    if (rest[1] && !isNaN(parseFloat(rest[1])) && parseFloat(rest[1]) > 0 && rest.length > 2) {
      budgetUsd = parseFloat(rest[1]);
      taskPrompt = rest.slice(2).join(' ').trim();
    } else {
      taskPrompt = rest.slice(1).join(' ').trim();
    }
    if (!durMs) {
      process.stderr.write(`Invalid duration format: "${rest[0]}". Use 15m, 30m, 1h, 2h.\n`);
      return 1;
    }
    if (!taskPrompt) {
      process.stderr.write('Missing task prompt for deepwork.\n');
      return 1;
    }
    const skillRegistry = new SkillRegistry({workspacePath});
    const pluginManager = new PluginManager({workspacePath, skillRegistry});
    await skillRegistry.load();
    await pluginManager.loadAll();
    const recorded=await runRecorded({workspacePath,config,prompt:taskPrompt,continueLast,author:'DeepWork',agent:'deepwork',execute:async({signal,sessionId})=>{
    const onAbort=()=>deepWorkEngine.abort();signal.addEventListener('abort',onAbort,{once:true});
    try {const result = await deepWorkEngine.run({sessionId,
      skillRegistry, pluginManager,
      prompt: taskPrompt,
      durationMs: durMs,
      maxBudgetUsd: budgetUsd,
      workspacePath,
      onLog: (msg) => {
        const str = typeof msg === 'string' ? msg : (msg?.message || String(msg));
        process.stdout.write(str.endsWith('\n') ? str : `${str}\n`);
      },
    });
    if (result.lastOutput) process.stdout.write(result.lastOutput + '\n');
    return {content:result.lastOutput,metadata:{rounds:result.roundsCompleted,spent:result.spent},success:result.success};
    } finally {signal.removeEventListener('abort',onAbort);}
    }});
    return recorded.success ? 0 : 1;
  }

  if (first === 'skill') {
    const sub = argv[1] || 'list';
    const skillRegistry = new SkillRegistry({ workspacePath });
    if (sub === 'create') {
      const name = argv[2];
      if (!name) {
        process.stderr.write('kil: missing skill name. Usage: kil skill create <name>\n');
        return 1;
      }
      const createdPath = skillRegistry.createSkill({ name, exclusive:true });
      process.stdout.write(`✔ Created skill "${name}" at ${createdPath}\n`);
      return 0;
    }
    await skillRegistry.load();
    const pluginManager = new PluginManager({ workspacePath, skillRegistry });
    await pluginManager.loadAll().catch(() => {});
    const skills = skillRegistry.list();
    if (!skills.length) {
      process.stdout.write('No universal skills found in ~/.killermax/skills or .killermax/skills\n');
      return 0;
    }
    process.stdout.write('Universal Skills:\n');
    for (const s of skills) {
      const triggerStr = s.triggers.length ? ` [triggers: ${s.triggers.join(', ')}]` : '';
      process.stdout.write(`  • ${s.name} (${s.scope})${triggerStr} — ${s.description || 'no description'}\n`);
    }
    return 0;
  }

  if (first === 'plugin') {
    const sub = argv[1] || 'list';
    const pluginManager = new PluginManager({ workspacePath });
    if (sub === 'create') {
      const name = argv[2];
      if (!name) {
        process.stderr.write('kil: missing plugin name. Usage: kil plugin create <name>\n');
        return 1;
      }
      const createdPath = pluginManager.createPlugin({ name });
      process.stdout.write(`✔ Created plugin "${name}" at ${createdPath}\n`);
      return 0;
    }
    await pluginManager.loadAll();
    const plugins = pluginManager.list();
    if (!plugins.length) {
      process.stdout.write('No plugins found in ~/.killermax/plugins or .killermax/plugins\n');
      return 0;
    }
    process.stdout.write('Installed Plugins:\n');
    for (const p of plugins) {
      const cmds = p.manifest.commands ? Object.keys(p.manifest.commands).join(', ') : '';
      const cmdStr = cmds ? ` [commands: ${cmds}]` : '';
      process.stdout.write(`  • ${p.name} v${p.version} (${p.scope})${cmdStr} — ${p.description || 'no description'}\n`);
    }
    return 0;
  }

  if (first === 'ensemble' || first === 'swarm' || first === 'unite') {
    const ensArgs = argv.slice(1).join(' ').trim();
    const ensConfig = config.getEnsemble();
    const members = ensConfig.members || [];
    if (!ensArgs || ensArgs === 'status') {
      process.stdout.write(`CLI Ensemble (${members.length} engines, mode: ${ensConfig.mode})\n`);
      for (const m of members) {
        process.stdout.write(`  • [${m.id}] ${m.role}: ${m.tool}/${m.model}\n`);
      }
      return 0;
    }
    const { default: ensembleOrchestrator } = await import('../orchestrator/ensemble.js');
    const { BudgetGuard } = await import('../orchestrator/budgetGuard.js');
    const budgetGuard = new BudgetGuard(ensConfig.budget || {});
    const skillRegistry = new SkillRegistry({workspacePath});
    const pluginManager = new PluginManager({workspacePath, skillRegistry});
    await skillRegistry.load();
    await pluginManager.loadAll();
    await runRecorded({workspacePath,config,prompt:ensArgs,continueLast,author:'Ensemble',agent:'ensemble',execute:async({signal,history})=>{
    const result = await ensembleOrchestrator.runParallel({signal,history,
      prompt: ensArgs,
      members, mode: ensConfig.mode,
      workspacePath,
      budgetGuard,
      skillRegistry, pluginManager,
    });
    for (const {member, output} of result.responses) process.stdout.write('\n[' + member.role + ']\n' + output + '\n');
    return {content:result.responses.map(r=>'### '+r.member.role+'\n'+r.output).join('\n\n'),metadata:{spent:result.spent}};
    }});
    return 0;
  }

  const args = first === 'team' ? argv.slice(1) : argv;
  const prompt = args.join(' ').trim();

  if (first === 'team' && !prompt) {
    process.stderr.write('Usage: kil team "<task>"\n');
    return 1;
  }
  if (!prompt) {
    startRepl({ config, registry, workspacePath, continueLast, openDurer });
    return 0;
  }

  await runTask(prompt, workspacePath, continueLast);
  return 0;
}

main()
  .then((code) => {
    if (typeof code === 'number') process.exitCode = code;
  })
  .catch((err) => {
    process.stderr.write(`kil: ${err?.message ?? err}\n`);
    process.exitCode = 1;
  });

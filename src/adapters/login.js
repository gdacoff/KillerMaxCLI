import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {launchViaExplorer} from '../windowsShell.js';
import {checkCliAuthentication} from './connectivity.js';
import {spawn as crossSpawn} from 'cross-spawn';

// Fixed, documented CLI sign-in subcommands. Never accept shell text or form
// credentials from a browser/API caller. The provider owns its login UI.
const specs = Object.freeze({
  agy:{name:'Antigravity',command:'agy',args:['login'],docs:'https://antigravity.google/docs/getting-started/?tab=cli'},
  opencode:{name:'OpenCode',command:'opencode',args:['auth','login'],docs:'https://opencode.ai/docs/cli/providers/'},
  claude:{name:'Claude Code',command:'claude',args:['auth','login']},
  codex:{name:'Codex',command:'codex',args:['login']},
  cursor:{name:'Cursor Agent',command:'agent',args:['login']},
  copilot:{name:'Copilot CLI',command:'copilot',args:['login']},
  kimi:{name:'Kimi Work CLI',command:'kimi',args:['login']},
});
const aliases=Object.freeze({antigravity:'agy',oc:'opencode','claude-code':'claude',agent:'cursor','cursor-agent':'cursor','github-copilot':'copilot','kimi-code':'kimi'});
export function canonicalTool(value){
  if(typeof value!=='string')return null;
  const name=value.toLowerCase().trim();
  return Object.hasOwn(specs,name)?name:Object.hasOwn(aliases,name)?aliases[name]:null;
}
export function loginSpec(value){
  const tool=canonicalTool(value);
  return tool?{tool,...specs[tool],args:[...specs[tool].args]}:null;
}
export function listLoginSpecs(){return Object.keys(specs).map(tool=>{const s=loginSpec(tool);return {...s,displayCommand:[s.command,...s.args].join(' '),canOpenTerminal:process.platform==='win32'};});}
export async function assertLoginTool(tool,registry){
  const spec=loginSpec(tool);
  if(!spec)throw Object.assign(new Error('Unsupported CLI login command.'),{statusCode:400});
  const adapter=registry.get(spec.tool);
  if(!adapter||!await adapter.isAvailable?.())throw Object.assign(new Error('CLI executable not found. Install the CLI and check again.'),{statusCode:409});
  return spec;
}
export async function openLoginTerminal(spec,{platform=process.platform,spawnFn=spawn}={}){
  const fixed=loginSpec(spec?.tool);
  if(!fixed)throw Object.assign(new Error('Unsupported CLI login command.'),{statusCode:400});
  if(platform!=='win32')throw Object.assign(new Error('Open a terminal and run the displayed sign-in command.'),{statusCode:409});
  const shell=path.join(process.env.SystemRoot||'C:\\Windows','System32','cmd.exe');
  // /k keeps the independent visible console open after the provider's login
  // command returns. It never logs out or kills another provider process.
  const result=await launchViaExplorer(shell,['/d','/k',fixed.command,...fixed.args],{cwd:os.homedir(),visible:true,platform,spawnFn});
  return {...result,command:[fixed.command,...fixed.args].join(' ')};
}
export async function runLoginHere(value,registry,{force=false}={}){
  const spec=await assertLoginTool(value,registry);
  if(!force){const auth=await checkCliAuthentication(registry.get(spec.tool),{cwd:os.homedir()});if(['signed-in','configured'].includes(auth.authentication)){process.stdout.write(spec.name+' already reports saved authentication. No login started. Use kil connect '+spec.tool+' switch only to intentionally connect another account/provider.\n');return 0;}}
  return new Promise((resolve,reject)=>{
    const child=crossSpawn(spec.command,spec.args,{cwd:os.homedir(),stdio:'inherit',shell:false});
    child.once('error',reject);child.once('close',code=>resolve(code??1));
  });
}

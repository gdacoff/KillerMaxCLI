// Read-only metadata probes for installed, documented CLI commands only.
// Never run a model prompt, print credentials, or change auth state here.
import { stripVTControlCharacters } from 'node:util';
import { startChild } from '../process.js';
import { fetchCodexModelIds } from './codexCatalog.js';
import {codexReasoningAccess,unknownCodexAccount} from './codexPlan.js';

const cache = new WeakMap();
const catalogTtl = 60_000;
const failureTtl = 5_000;
const maxOutput = 1_000_000;

export function catalogKind(adapter) {
  const name = String(adapter?.tool || adapter?.name || '').toLowerCase();
  if (typeof adapter?.getCommand !== 'function') return null;
  if (name==='agy' || name==='antigravity') return 'agy';
  if (name==='opencode' || name==='oc') return 'opencode';
  if (name==='codex') return 'codex';
  if (name==='cursor'||name==='agent'||name==='cursor-agent') return 'cursor';
  return null;
}

export function authenticationKind(adapter) {
  const known=catalogKind(adapter);
  if(known)return known;
  const name=String(adapter?.tool || adapter?.name || '').toLowerCase();
  return typeof adapter?.getCommand==='function' && ['codex','claude','cursor','copilot','kimi'].includes(name)?name:null;
}

export function runMetadata(command, args, {cwd, signal, timeout=15_000}={}) {
  const deadline = AbortSignal.timeout(timeout);
  const localSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  return new Promise(resolve => {
    let child, stdout='', stderr='', completed=false;
    const onAbort=()=>finish(null,'aborted');
    const finish = (code, error=null) => {
      if (completed) return;
      completed=true;
      localSignal.removeEventListener('abort',onAbort);
      resolve({code,stdout:stripVTControlCharacters(stdout),stderr:stripVTControlCharacters(stderr),error,
        timeout:deadline.aborted,aborted:!!signal?.aborted});
    };
    try {
      child = startChild(command,args,{cwd,signal:localSignal,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
    } catch (error) {
      finish(null,error?.code || 'launch');
      return;
    }
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data',chunk=>{if(stdout.length<maxOutput) stdout+=chunk.slice(0,maxOutput-stdout.length);});
    child.stderr?.on('data',chunk=>{if(stderr.length<maxOutput) stderr+=chunk.slice(0,maxOutput-stderr.length);});
    child.once('error',error=>finish(null,error?.code || 'launch'));
    child.once('close',code=>finish(code));
    localSignal.addEventListener('abort',onAbort,{once:true});
    if (localSignal.aborted) onAbort();
  });
}

function resultText(result) { return String(result?.stdout || '')+'\n'+String(result?.stderr || ''); }
function issue(result) {
  if (result?.aborted) return 'aborted';
  if (result?.timeout || result?.error==='ETIMEDOUT') return 'timeout';
  if (['EACCES','EPERM'].includes(result?.error) ||
      /permission denied|access (?:is )?denied|PermissionDenied|EPERM|EACCES/i.test(resultText(result))) return 'permissions';
  if (/connection refused|deadline exceeded|timed? out|network error|socket hang up|ENOTFOUND/i.test(resultText(result))) return 'network';
  if (result?.error) return 'launch';
  return result?.code===0 ? null : 'failed';
}

export function parseCatalog(kind, stdout) {
  const rows = new Set();
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const line=stripVTControlCharacters(raw).trim();
    if (kind==='opencode') {
      // The installed CLI emits one provider/model ID per line.
      if (/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._#-]+$/.test(line)) rows.add(line);
    } else if (kind==='cursor') {
      // Cursor lists model identifiers, optionally followed by display text.
      // Do not turn error prose or credential material into model IDs.
      const id=line.match(/^(?:[-*]\s+)?([a-z0-9][a-z0-9._/#-]{1,119})(?:\t| {2,}|\s+[–—-]\s+|:\s+|$)/)?.[1];
      if(id && (id==='auto'||/[-.]/.test(id)) && !/(?:^sk-|token|secret|password|credential|api[-_]?key|email)/i.test(id))rows.add(id);
    } else if (kind==='agy') {
      // AGY emits its model ID in the first column of a model table.
      // Ignore headings, labels, arbitrary error text and account data.
      const id=line.match(/^([a-z0-9][a-z0-9._-]{1,159})(?:\t| {2,}|$)/)?.[1];
      if (id?.includes('-')) rows.add(id);
    }
  }
  return [...rows];
}

export async function fetchCatalog(adapter, {force=false,cwd,signal}={}) {
  const kind=catalogKind(adapter);
  if (!kind || adapter?.catalogPreflight===false) return {verified:false,models:[],issue:'unsupported'};
  const previous=cache.get(adapter);
  if (previous?.pending) return previous.pending;
  if (!force && previous?.value && Date.now()-previous.at <
      (previous.value.verified ? catalogTtl : failureTtl)) return previous.value;
  const runner=adapter.metadataRunner || runMetadata;
  const task=(async()=>{
    try {
      if(kind==='codex')return await (adapter.catalogRunner || fetchCodexModelIds)(adapter.getCommand(),{cwd,signal});
      const result=await runner(adapter.getCommand(),['models'],{cwd,signal});
      const problem=issue(result);
      const models=problem ? [] : parseCatalog(kind,result.stdout);
      return {verified:!problem && models.length>0,models,issue:problem || (models.length===0?'empty':null)};
    } catch { return {verified:false,models:[],issue:'failed'}; }
  })();
  cache.set(adapter,{pending:task});
  const value=await task;
  cache.set(adapter,{value,at:Date.now()});
  return value;
}

export function modelStatus(catalog,model) {
  if (!catalog?.verified || !model || ['auto','default'].includes(model)) return 'unknown';
  if (catalog.models.includes(model)) return 'listed';
  // OpenCode's documented syntax provider/model#variant: only catalogue base
  // existence is known; do not imply the variant itself was verified.
  if (model.includes('#') && catalog.models.includes(model.split('#')[0])) return 'unknown';
  return 'missing';
}

export async function assertReasoningLevel(adapter,model,level,options={}) {
  if(!level||level==="default")return;
  const catalogue=await fetchCatalog(adapter,{...options,force:level==="ultra"||options.force});
  options.signal?.throwIfAborted();
  const meta=reasoningFor(catalogue,model);
  if(meta?.blocked?.[level])throw Object.assign(new Error(meta.blocked[level]==="plan"?"Ultra is not available on the current ChatGPT plan ("+meta.account.plan+"). Choose Max or a lower supported level. No model request was started.":"Ultra access could not be verified for this account or workspace. No model request was started."),{statusCode:400});
  if(catalogKind(adapter)!=="codex"||!meta?.levels.includes(level))throw Object.assign(new Error("Codex reasoning level is not verified for the selected model. Choose a supported level or use CLI default. No model request was started."),{statusCode:400});
}

function reasoningFor(catalog,model){return catalog?.verified&&catalog.reasoning&&Object.hasOwn(catalog.reasoning,model)?codexReasoningAccess(catalog.reasoning[model],catalog.account):null;}
export function cachedReasoning(adapter,model) {return reasoningFor(cache.get(adapter)?.value,model);}
export function cachedCodexAccount(adapter){return cache.get(adapter)?.value?.account||unknownCodexAccount();}

export function cachedModelStatus(adapter,model) {
  return modelStatus(cache.get(adapter)?.value,model);
}

export async function assertCatalogModel(adapter, model, options={}) {
  options.signal?.throwIfAborted();
  if (!catalogKind(adapter) || adapter?.catalogPreflight===false || !model || ['auto','default'].includes(model)) return;
  const catalog=await fetchCatalog(adapter,options);
  options.signal?.throwIfAborted();
  // Codex lists only picker-visible models. A custom/hidden model may still
  // be valid and must not be blocked based on a picker catalogue alone.
  if (catalogKind(adapter)!=='codex' && modelStatus(catalog,model)==='missing') {
    throw new Error('Configured model "'+model+'" is not listed by the installed '+adapter.tool+
      ' CLI. Select a current model in the model picker or run kil doctor connections. No model request was started.');
  }
}

function parseVersion(kind,result) {
  if (issue(result)) return null;
  const patterns={
    agy:/^\s*(v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\s*$/m,
    opencode:/^\s*opencode\s+(v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\s*$/im,
    codex:/^\s*codex(?:-cli)?\s+(v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\s*$/im,
  };
  const generic=['claude','cursor','copilot','kimi'].includes(kind)?/\b(v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\b/m:null;
  return (patterns[kind]||generic)?.exec(resultText(result))?.[1] || null;
}

function parseAuthentication(kind,result) {
  const problem=issue(result);
  if (kind==='codex') {
    // Official read-only codex login status reports a login method, not
    // account details. Never infer a signed-in session from exit code alone.
    if (!problem && /^\s*Logged in using (?:ChatGPT(?: access token)?|(?:an? )?API key|access token)\s*$/im.test(resultText(result))) {
      return {status:'signed-in',credentialCount:null};
    }
    if (problem==='failed' && result?.code===1 &&
        /^\s*(?:Not logged in|Not signed in|Not authenticated|No credentials(?: found)?)\.?\s*$/im.test(resultText(result))) {
      return {status:'not-signed-in',credentialCount:null};
    }
    return {status:'unknown',credentialCount:null,issue:problem || 'unrecognized'};
  }
  if(kind==='claude'||kind==='cursor'){
    if(problem&&problem!=='failed')return {status:'unknown',credentialCount:null,issue:problem};
    try {
      const data=JSON.parse(String(result.stdout||''));
      const value=kind==='claude'?data?.loggedIn:data?.isAuthenticated;
      if(value===true&&!problem)return {status:'signed-in',credentialCount:null};
      if(value===false)return {status:'not-signed-in',credentialCount:null};
    }catch{}
    return {status:'unknown',credentialCount:null,issue:problem||'unrecognized'};
  }
  if (kind==='agy') {
    if (!problem) return {status:'signed-in',credentialCount:null};
    if (problem==='failed' && result?.code===1 &&
        /not signed in|not logged in|not authenticated|unauthenticated|no credentials/i.test(resultText(result))) {
      return {status:'not-signed-in',credentialCount:null};
    }
    return {status:'unknown',credentialCount:null,issue:problem};
  }
  if (problem) return {status:'unknown',credentialCount:null,issue:problem};
  try {
    const json=JSON.parse(String(result.stdout || ''));
    // Only keep the number of listed integration/credential entries, never
    // names, emails, IDs, JSON fields, tokens, or credential values.
    const entries=Array.isArray(json)?json:Array.isArray(json?.integrations)?json.integrations:
      Array.isArray(json?.credentials)?json.credentials:null;
    if (entries) return {status:entries.length?'configured':'unconfigured',credentialCount:entries.length};
  } catch {}
  return {status:'unknown',credentialCount:null,issue:'unrecognized'};
}

const issueNotes = {
  permissions:'CLI metadata could not be read because access was denied.',
  timeout:'CLI metadata command did not finish in time.',
  network:'CLI metadata reported a connection error.',
  launch:'CLI metadata command could not be launched.',
  failed:'CLI metadata command failed.',
  empty:'CLI did not return a recognizable model catalogue.',
  unrecognized:'CLI authentication status output was not recognized.',
  aborted:'CLI metadata check was cancelled.',
};

// Authentication polling must not start a login flow, catalogue process, or model.
export async function checkCliAuthentication(adapter,{cwd,signal,withVersion=false}={}) {
  let available=null;
  try { if (typeof adapter?.isAvailable==='function') available=await adapter.isAvailable(); } catch { available=false; }
  const kind=authenticationKind(adapter);
  if (!kind || !available) return {available,kind,version:null,
    authentication:kind?'unknown':'unsupported',credentialCount:null,notes:[]};
  const runner=adapter.metadataRunner || runMetadata;
  let ver=null,auth={status:'unknown',credentialCount:null},command;
  try {command=adapter.getCommand();} catch {return {available,kind,version:null,authentication:'unknown',credentialCount:null,notes:[issueNotes.launch]};}
  if(withVersion)try { ver=parseVersion(kind,await runner(command,['--version'],{cwd,signal})); } catch {}
  if(kind==='copilot'||kind==='kimi'){
    const configured=kind==='copilot'&&['COPILOT_GITHUB_TOKEN','GH_TOKEN','GITHUB_TOKEN','COPILOT_PROVIDER_API_KEY'].some(key=>Boolean(process.env[key]));
    const notes=[kind==='copilot'?'Copilot does not expose a documented non-interactive own-account status command. Check /user in its terminal.':'Kimi does not expose a documented non-interactive own-account status command. Complete sign-in in its terminal.'];
    if(configured)notes.push('A documented Copilot credential environment variable is set; server authentication and license are not verified.');
    return {available,kind,version:ver,authentication:configured?'configured':'unsupported',credentialCount:null,notes};
  }
  const authArgs=kind==='agy'?['login','--status']:kind==='codex'?['login','status']:kind==='claude'?['auth','status','--json']:kind==='cursor'?['status','--format','json']:['auth','list','--format','json'];
  try { auth=parseAuthentication(kind,await runner(command,authArgs,{cwd,signal})); } catch {auth={status:'unknown',credentialCount:null,issue:'launch'};}
  const notes=[];
  if (auth.issue && issueNotes[auth.issue]) notes.push(issueNotes[auth.issue]);
  if (withVersion && !ver) notes.push('Installed version was not confirmed.');
  if (['agy','codex','claude','cursor'].includes(kind) && auth.status==='signed-in') notes.push('CLI reports a signed-in session; model inference was not checked.');
  if (kind==='opencode' && ['configured','unconfigured'].includes(auth.status)) {
    notes.push('Credential entries are local integration metadata, not proof of provider authentication.');
  }
  return {available,kind,version:ver,authentication:auth.status,credentialCount:auth.credentialCount,notes};
}

async function probeAdapter(adapter,{cwd,signal}={}) {
  const auth=await checkCliAuthentication(adapter,{cwd,signal,withVersion:true});
  const supported=Boolean(catalogKind(adapter));
  const catalog=(!auth.available||!supported)
    ? {verified:false,models:[],issue:supported?'missing-binary':'unsupported'}
    : await fetchCatalog(adapter,{force:true,cwd,signal});
  const notes=[...auth.notes];
  if(catalog.issue&&issueNotes[catalog.issue]&&!notes.includes(issueNotes[catalog.issue]))notes.push(issueNotes[catalog.issue]);
  if(auth.kind==='codex')notes.push(catalog.verified?'Codex model/list returned picker-visible models; this is not an entitlement or inference check. Hidden/custom model IDs may be entered manually.':'Codex catalogue was not returned; enter a model ID manually or use default. Sign-in is independent of model availability.');
  return {...auth,catalog,notes};
}

export async function checkTeamConnectivity(config,registry, options={}) {
  const probes=new Map();
  const roles=await Promise.all(['lead','coder'].map(async name=>{
    const {tool,model}=config.getRole(name);
    const adapter=registry.get(tool);
    if (!probes.has(adapter)) probes.set(adapter,probeAdapter(adapter,options));
    const data=await probes.get(adapter);
    const catalog=data.catalog.issue==='unsupported'?'unsupported':modelStatus(data.catalog,model);
    const notes=[...data.notes];
    if (catalog==='missing') notes.push(data.kind==='codex'?'Selected Codex model is absent from the picker catalogue; a hidden/custom model may still be valid.':'Selected model is absent from the returned catalogue. Choose a listed model before running a task.');
    if (catalog==='listed') notes.push('Selected model is in the returned catalogue; inference availability and cost are unverified.');
    if (data.available===false) notes.push('Configured CLI executable was not found.');
    return {name,tool,model,available:data.available,version:data.version,authentication:data.authentication,
      credentialCount:data.credentialCount,catalog,catalogCount:data.catalog.verified?data.catalog.models.length:null,
      modelsPreview:data.catalog.models.slice(0,60),...(data.kind==="codex"?{account:data.catalog.account||unknownCodexAccount()}:{}),reasoning:Object.fromEntries(Object.keys(data.catalog.reasoning||{}).map(id=>[id,reasoningFor(data.catalog,id)])),notes,verifiedInference:false};
  }));
  let binaries=[];
  try {
    binaries=(await registry.checkAll?.() || []).map(x=>({tool:x.tool,installed:x.installed}));
  } catch {}
  return {roles,binaries,checkedAt:new Date().toISOString(),verifiedInference:false};
}

export function printConnectivity(report) {
  const lines=['CLI connectivity metadata (no model requests):'];
  for (const r of report.roles) {
    lines.push(r.name+' / '+r.tool+' '+(r.version || '(version unknown)')+' · '+r.model,
      '  executable: '+(r.available===true?'found':r.available===false?'missing':'unknown')+
      ' · auth: '+r.authentication+' · catalogue: '+r.catalog+(r.catalogCount===null?'':' ('+r.catalogCount+' models)'));
    if(r.account)lines.push("  Codex account: "+(r.account.type==="chatgpt"?"ChatGPT / "+r.account.plan:r.account.type)+" (per-model entitlement not verified)");
    if (r.credentialCount!==null) lines.push('  local integration entries: '+r.credentialCount);
    for (const note of r.notes) lines.push('  '+note);
    if (r.catalog==='missing' && r.modelsPreview.length) lines.push('  available catalogue IDs: '+r.modelsPreview.join(', '));
  }
  if (report.binaries.length) lines.push('Binary availability (not auth): '+report.binaries.map(x=>x.tool+' '+(x.installed?'found':'missing')).join(', '));
  lines.push('No inference/session prompt, actual generation quality or API cost was tested.');
  return lines.join('\n');
}


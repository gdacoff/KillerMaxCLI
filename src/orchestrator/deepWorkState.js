import fs from 'node:fs';
import path from 'node:path';
import {stripVTControlCharacters} from 'node:util';
import {writeJson} from '../atomic.js';
import {claimSessionLock,releaseSessionLock,isPidAlive} from '../session/processLock.js';
const directory=workspace=>path.join(workspace,'.killermax');
const filename=workspace=>path.join(directory(workspace),'deepwork-state.json');
const lockFor=workspace=>({session:{id:'deepwork'},sessionManager:{globalDir:directory(workspace)}});
export function readDeepWorkState(workspace) {
  try {
    const state=JSON.parse(fs.readFileSync(filename(workspace),'utf8'));
    let owner=null;try{owner=JSON.parse(fs.readFileSync(path.join(directory(workspace),'deepwork.lock'),'utf8'));}catch{}
    state.active=Boolean(state.active && owner?.pid===state.pid && isPidAlive(state.pid));
    return state;
  } catch {return null;}
}
export async function publishDeepWork(options,run) {
  if(!options.sessionId) return run(options);
  const workspace=options.workspacePath??process.cwd();
  const lock=lockFor(workspace);
  if(!claimSessionLock(lock))throw Object.assign(new Error('DeepWork is already running in another MAX window.'),{statusCode:409});
  const now=Date.now();
  const state={sessionId:options.sessionId,pid:process.pid,active:true,goal:options.prompt,
    startTime:now,endTime:now+(options.durationMs||900000),budgetUsd:options.maxBudgetUsd??2,spentUsd:0,currentIteration:0,logs:[],output:''};
  let last=0;
  const flush=(force=false)=>{if(force||Date.now()-last>=500){writeJson(filename(workspace),state);last=Date.now();}};
  try {
    flush(true);
    const result=await run({...options,onLog(chunk){const clean=stripVTControlCharacters(String(chunk)).trim();if(clean){state.logs.push(clean.slice(-2000));state.logs=state.logs.slice(-50);flush();}options.onLog?.(chunk);},
      onProgress(progress){state.currentIteration=progress.round;state.spentUsd=progress.spentUsd;flush(true);options.onProgress?.(progress);}});
    state.output=stripVTControlCharacters(String(result.lastOutput??'')).slice(-12000);
    state.spentUsd=result.spent?.usd??state.spentUsd;
    state.logs.push(result.aborted?'DeepWork stopped.':result.success?'DeepWork completed.':'DeepWork finished with errors.');
    return result;
  } catch(error) {state.logs.push(String(error.message??error).slice(0,2000));throw error;}
  finally {state.active=false;try{flush(true);}finally{releaseSessionLock(lock);}}
}

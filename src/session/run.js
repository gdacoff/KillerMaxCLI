import { SessionManager, recentHistory, generateSemanticTitle } from './manager.js';
import { claimSessionLock, releaseSessionLock, watchSessionAbort } from './processLock.js';
import {claimWorkspaceLock,releaseWorkspaceLock,workspaceLeaseMatches,workspaceBusyError} from './workspaceLock.js';

// One-shot entry points must leave the same durable history as the REPL/desktop.
export async function runRecorded({workspacePath,config,prompt,continueLast=false,sessionId=null,handleInterrupt=true,author='Team',agent='team',execute,workspaceLease=null,sessionManager=new SessionManager({workspacePath})}) {
  const lease=workspaceLease||claimWorkspaceLock(workspacePath,'recorded-'+agent);
  if(!lease)throw workspaceBusyError();
  if(!workspaceLeaseMatches(lease,workspacePath))throw new Error('Invalid workspace lease');
  try {
  // Older MAX processes might still have only a session lock.
  if(sessionManager.listSessions().some(s=>s.isCurrentWorkspace&&s.busy))throw workspaceBusyError();
  config.refresh?.();
  const session=(sessionId && sessionManager.getSession(sessionId)) || (continueLast && sessionManager.getLastSession({currentWorkspace:true})) ||
    sessionManager.createSession({config,id:sessionId,customTitle:generateSemanticTitle(prompt)});
  sessionManager.assertCurrentWorkspace(session);
  const lock={session,sessionManager};
  if(!claimSessionLock(lock)) throw Object.assign(new Error('Session is busy in another MAX window.'),{statusCode:409});
  const controller=new AbortController();
  const stop=watchSessionAbort(lock,()=>controller.abort());
  const interrupt=()=>controller.abort();
  if(handleInterrupt)process.on('SIGINT',interrupt);
  let recordedStop=false;
  try {
    const current=sessionManager.appendMessage(session.id,{role:'user',author:'User',content:prompt});
    if(!current) throw new Error('Session was deleted.');
    const result=await execute({sessionId:session.id,signal:controller.signal,history:recentHistory(current,workspacePath)});
    // DeepWork can report cancellation itself before the outer session
    // abort watcher fires. Record an explicit stop (and any real completed
    // partial output), never the generic "no completed result" failure.
    if(result?.aborted||controller.signal.aborted){
      const partial=typeof result?.content==='string'&&Boolean(result.content.trim());
      sessionManager.appendMessage(session.id,{role:'assistant',author:partial?author:'KillerMax',agent,
        content:partial?result.content:(result?.timedOut?'Task stopped: time limit reached.':'Task stopped.'),
        metadata:{...(result?.metadata||{}),status:'aborted',partial,timedOut:Boolean(result?.timedOut)}});
      recordedStop=true;
      controller.signal.throwIfAborted();
      return result;
    }
    if(result?.content) sessionManager.appendMessage(session.id,{role:'assistant',author,agent,content:result.content,metadata:{...(result.metadata||{}),...(result.success===false?{status:'error',partial:true}:{})}});
    else if(result?.success===false) sessionManager.appendMessage(session.id,{role:'assistant',author:'KillerMax',content:'Task returned no completed result.',metadata:{status:'error'}});
    return result;
  } catch(error) {
    if(!recordedStop)sessionManager.appendMessage(session.id,{role:'assistant',author:'KillerMax',content:controller.signal.aborted?'Task aborted.':String(error.message||error),metadata:{status:controller.signal.aborted?'aborted':'error'}});
    throw error;
  } finally {process.off('SIGINT',interrupt);stop();releaseSessionLock(lock);}
  } finally {releaseWorkspaceLock(lease);}
}

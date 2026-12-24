
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {isPidAlive} from './processLock.js';

// Atomic publication by renaming a prepared, nonempty directory. A stale
// reaper removes only the old owner's unique marker, then rmdir (empty-only).
// It cannot unlink/rmdir a newly published nonempty directory even if several
// processes reclaim a dead owner simultaneously.
const owned=new Map();
const markerPattern=/^owner-(\d+)-([0-9a-f-]{36})\.json$/i;
export const workspaceBusyError=()=>Object.assign(new Error('Workspace is busy in another MAX task. Finish or stop it first.'),{statusCode:409});
function location(workspace,create=false){
  const root=fs.realpathSync(path.resolve(workspace||process.cwd()));
  const dir=path.join(root,'.killermax');
  if(create)try{fs.mkdirSync(dir);}catch(e){if(e.code!=='EEXIST')throw e;}
  try{const info=fs.lstatSync(dir);if(!info.isDirectory()||info.isSymbolicLink())throw new Error('Workspace lock storage must be a regular directory');}
  catch(e){if(e.code!=='ENOENT'||create)throw e;}
  return path.join(dir,'workspace-task.lockdir');
}
function inspect(file){
  try{
    const stat=fs.lstatSync(file);
    if(!stat.isDirectory()||stat.isSymbolicLink())return {corrupt:true};
    const names=fs.readdirSync(file);
    if(!names.length)return {empty:true};
    if(names.length!==1)return {corrupt:true};
    const match=markerPattern.exec(names[0]);
    if(!match)return {corrupt:true};
    const marker=path.join(file,names[0]);
    const info=fs.lstatSync(marker);
    if(!info.isFile()||info.isSymbolicLink())return {corrupt:true};
    const data=JSON.parse(fs.readFileSync(marker,'utf8'));
    if(data.pid!==Number(match[1])||data.token!==match[2])return {corrupt:true};
    return {marker,pid:data.pid,token:data.token};
  }catch(e){return e.code==='ENOENT'?null:{corrupt:true};}
}
export function workspaceLocked(workspace){
  const record=inspect(location(workspace));
  return Boolean(record?.corrupt||record?.pid&&isPidAlive(record.pid));
}
function tryRemoveEmpty(dir){
  try {fs.rmdirSync(dir);}catch(e){if(!['ENOENT','ENOTEMPTY','EEXIST','EPERM','EACCES'].includes(e.code))throw e;}
}
export function claimWorkspaceLock(workspace,kind='task'){
  const file=location(workspace,true);
  const token=randomUUID(),markerName='owner-'+process.pid+'-'+token+'.json';
  const candidate=fs.mkdtempSync(path.join(path.dirname(file),'.workspace-owner-'));
  const candidateMarker=path.join(candidate,markerName);
  try{
    fs.writeFileSync(candidateMarker,JSON.stringify({pid:process.pid,token,kind}),{flag:'wx',flush:true,mode:0o600});
    for(let attempt=0;attempt<5;attempt++){
      try{
        fs.renameSync(candidate,file);
        const lease=Object.freeze({file,markerName,token});
        owned.set(token,lease);
        return lease;
      }catch(error){
        if(!['ENOTEMPTY','EEXIST','EPERM','EACCES','ENOENT'].includes(error.code))throw error;
        const previous=inspect(file);
        if(previous?.corrupt||previous?.pid&&isPidAlive(previous.pid))return null;
        if(previous?.marker){
          // Every generation has a unique marker. If another process already
          // replaced the dead lock, this exact leaf does not exist anymore.
          try{fs.unlinkSync(previous.marker);}catch(e){if(e.code!=='ENOENT')throw e;}
        }
        tryRemoveEmpty(file);
      }
    }
    return null;
  }finally{
    try{fs.unlinkSync(candidateMarker);}catch(e){if(e.code!=='ENOENT')throw e;}
    tryRemoveEmpty(candidate);
  }
}
export function workspaceLeaseMatches(lease,workspace){
  return Boolean(lease&&owned.get(lease.token)===lease&&lease.file===location(workspace));
}
export function releaseWorkspaceLock(lease){
  if(!lease||owned.get(lease.token)!==lease)return false;
  const marker=path.join(lease.file,lease.markerName);
  try{fs.unlinkSync(marker);}catch(e){if(e.code!=='ENOENT')throw e;}
  tryRemoveEmpty(lease.file);
  owned.delete(lease.token);return true;
}
export function withWorkspaceLock(workspace,kind,action){
  const lease=claimWorkspaceLock(workspace,kind);
  if(!lease)throw workspaceBusyError();
  try{return action();}finally{releaseWorkspaceLock(lease);}
}

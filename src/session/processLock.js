import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export function isPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (err) { return err.code === 'EPERM'; }
}

export function sessionKey(id) {
  if (typeof id !== 'string' || !/^[\p{L}\p{N}_-]{1,160}$/u.test(id) ||
      /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(id)) {
    throw Object.assign(new Error('Invalid session id'), { statusCode: 400 });
  }
  return id;
}

export function getLockFilePath(dir, id) {
  return path.join(dir, sessionKey(id) + '.lock');
}

const owned = new Map();

function owner(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error('Cannot read session lock: ' + file);
  }
}

// One exclusive file per session, shared by the desktop and all terminals.
// A PID read from disk is never a reason to terminate another process.
export function claimSessionLock({ session, sessionManager }) {
  const dir = sessionManager.globalDir;
  const file = getLockFilePath(dir, session.id);
  fs.mkdirSync(dir, { recursive: true });
  const token = randomUUID();
  const data = JSON.stringify({ token, pid: process.pid, sessionId: session.id });
  for (let i = 0; i < 2; i++) {
    try {
      fs.writeFileSync(file, data, { flag: 'wx' });
      owned.set(file, token);
      return true;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const previous = owner(file);
      if (previous && isPidAlive(previous.pid)) return false;
      if (previous) fs.unlinkSync(file);
    }
  }
  return false;
}

export function releaseSessionLock({ session, sessionManager }) {
  const file = getLockFilePath(sessionManager.globalDir, session.id);
  const token = owned.get(file);
  if (!token || owner(file)?.token !== token) return false;
  fs.rmSync(file+'.'+token+'.abort',{force:true});
  fs.unlinkSync(file);
  owned.delete(file);
  return true;
}

// Cooperative cancellation: never signal or kill a PID from another window.
export function requestSessionAbort({session,sessionManager}) {
  const file=getLockFilePath(sessionManager.globalDir,session.id);
  const current=owner(file);
  if(!current || !isPidAlive(current.pid) || !/^[0-9a-f-]{36}$/i.test(current.token)) return false;
  try {fs.writeFileSync(file+'.'+current.token+'.abort','stop',{flag:'wx',mode:0o600});}
  catch(error) {if(error.code!=='EEXIST')throw error;}
  return true;
}
export function watchSessionAbort({session,sessionManager},stop) {
  const file=getLockFilePath(sessionManager.globalDir,session.id);
  const token=owned.get(file);
  if(!token) return ()=>{};
  const timer=setInterval(()=>{
    if(owned.get(file)!==token || !fs.existsSync(file+'.'+token+'.abort'))return;
    clearInterval(timer);stop();
  },200);
  timer.unref?.();
  return ()=>clearInterval(timer);
}

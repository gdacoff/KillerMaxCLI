import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import {withWorkspaceLock} from '../session/workspaceLock.js';

const refs = 'refs/killermax/checkpoints/';
const ignored = ['.killermax', '.agents', 'node_modules', 'desktop/node_modules', 'desktop/dist'];
const opts = { encoding: 'utf8', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 };

export class GitSandbox {
  constructor({ repoPath = process.cwd(), storage = path.join(os.homedir(), '.killermax', 'checkpoints') } = {}) {
    this.repoPath = path.resolve(repoPath);
    const key = createHash('sha256').update(this.repoPath).digest('hex');
    this.privateDir = path.join(storage, key);
  }

  git(args, env = {}, input) {
    return execFileSync('git', args, {
      ...opts, input, cwd: this.repoPath, env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' },
    }).replace(/\r?\n$/, '');
  }

  // Never run restore in an enclosing repository, even when opened from a subfolder.
  context(create = false) {
    let root;
    try {
      root = this.git(['rev-parse', '--show-toplevel']);
    } catch (error) {
      if (error.code === 'ENOENT' || fs.existsSync(path.join(this.repoPath, '.git'))) throw error;
      if (!fs.existsSync(path.join(this.privateDir, 'HEAD'))) {
        if (!create) return null;
        this.git(['init', '--bare', '--quiet', this.privateDir]);
      }
      return { GIT_DIR: this.privateDir, GIT_WORK_TREE: this.repoPath };
    }
    if (fs.realpathSync(root) !== fs.realpathSync(this.repoPath)) {
      throw new Error('Открой корень репозитория для работы со снимками.');
    }
    return {};
  }

  getBranchInfo() {
    try {
      const currentBranch = this.git(['branch', '--show-current']) || 'HEAD';
      return { currentBranch, isClean: !this.git(['status', '--porcelain']) };
    } catch {
      return { currentBranch: null, isClean: null };
    }
  }

  listCheckpoints() {
    const env = this.context();
    if (!env) return [];
    const rows = this.git(['for-each-ref', '--sort=-version:refname', '--format=%(objectname) %(subject)', refs], env);
    return rows ? rows.split('\n').map(row => {
      const [oid, data] = [row.slice(0, row.indexOf(' ')), row.slice(row.indexOf(' ') + 1)];
      return { ...JSON.parse(data), oid };
    }) : [];
  }

  listSnapshots() { return this.listCheckpoints(); }
  createSnapshot(label) { return this.createCheckpoint(label); }

  withIndex(env, fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-index-'));
    const index = path.join(dir, 'index');
    try {
      return fn((args, input) => this.git(args, { ...env, GIT_INDEX_FILE: index }, input));
    } finally {
      fs.rmSync(index, { force: true });
      fs.rmSync(index + '.lock', { force: true });
      fs.rmdirSync(dir);
    }
  }

  head(env) {
    if (env.GIT_DIR) return null;
    const commit = this.git(['rev-parse', '--revs-only', 'HEAD'], env);
    return commit || null;
  }

  configFlag(name, env, fallback) {
    try {return this.git(['config','--bool',name],env)==='true';} catch {return fallback;}
  }

  treeEntries(oid,env) {
    const rows=this.git(['ls-tree','-r','-z',oid],env);
    return new Map(rows.split('\0').filter(Boolean).map(row=>{
      const tab=row.indexOf('\t'),[mode,type,hash]=row.slice(0,tab).split(' ');
      return [row.slice(tab+1),{mode,type,oid:hash}];
    }));
  }

  statOrMissing(file) {
    try {return fs.lstatSync(file);} catch(error) {
      if(['ENOENT','ENOTDIR'].includes(error.code))return null;
      throw error;
    }
  }

  worktreePath(name,plannedRemovals=new Set()) {
    // Git paths always use "/" separators. Reject paths that could resolve
    // outside the workspace (including Windows-specific path aliases).
    const parts=name.split('/');
    if(!name||name.includes('\\')||name.includes(':')||parts.some(part=>!part||part==='.'||part==='..'||part.toLowerCase()==='.git'||(process.platform==='win32'&&/[. ]$/.test(part))))throw new Error('Unsafe checkpoint path: '+name);
    let current=this.repoPath;
    for(let n=0;n<parts.length-1;n++){
      current=path.join(current,parts[n]);const info=this.statOrMissing(current);
      if(info&&(!info.isDirectory()||info.isSymbolicLink())&&!plannedRemovals.has(parts.slice(0,n+1).join('/')))throw new Error('Unsafe checkpoint parent: '+name);
    }
    return path.join(this.repoPath,...parts);
  }

  capture(env) {
    // Preserve the real index separately. Worktree blobs must never pass
    // through git-add's autocrlf, .gitattributes or external clean filters.
    const staged=this.git(['write-tree'],env);
    const tracked=this.treeEntries(staged,env);
    const names=this.git(['ls-files','--cached','--others','--exclude-standard','-z','--','.',...ignored.map(dir=>':(exclude)'+dir)],env);
    const entries=[],regular=[];
    const fileMode=this.configFlag('core.filemode',env,process.platform!=='win32');
    const symlinks=this.configFlag('core.symlinks',env,process.platform!=='win32');
    for(const name of new Set(names.split('\0').filter(Boolean))){
      const file=this.worktreePath(name),info=this.statOrMissing(file),prior=tracked.get(name);
      if(!info)continue;
      if(prior?.mode==='160000'){entries.push([name,prior.mode,prior.oid]);continue;}
      if(info.isSymbolicLink()){
        const link=fs.readlinkSync(file,{encoding:'buffer'});
        const hash=this.git(['hash-object','-w','--no-filters','--stdin'],env,link);
        entries.push([name,'120000',hash]);continue;
      }
      if(!info.isFile())throw new Error('Checkpoint cannot capture non-regular file: '+name);
      const mode=prior?.mode==='120000'&&!symlinks?'120000':
        fileMode?(info.mode&0o111?'100755':'100644'):(prior?.mode==='100755'?'100755':'100644');
      regular.push([name,mode]);
    }
    // Hash many paths in one process while staying well below Windows'
    // command-line size limit; paths remain literal argv entries.
    let batch=[],chars=0;
    const flush=()=>{if(!batch.length)return;
      const hashes=this.git(['hash-object','-w','--no-filters','--',...batch.map(([n])=>n)],env).split(/\r?\n/);
      if(hashes.length!==batch.length)throw new Error('Incomplete checkpoint blob capture');
      batch.forEach(([n,mode],idx)=>entries.push([n,mode,hashes[idx]]));batch=[];chars=0;
    };
    for(const item of regular){if(chars+item[0].length*2>10000||batch.length>=128)flush();batch.push(item);chars+=item[0].length*2+10;}flush();
    const tree=this.withIndex(env,git=>{
      git(['read-tree','--empty']);
      if(entries.length)git(['update-index','-z','--index-info'],entries.map(([n,mode,hash])=>mode+' '+hash+'\t'+n+'\0').join(''));
      return git(['write-tree']);
    });
    return {staged,tree};
  }

  writeRawBlob(file,entry,env,symlinks) {
    const temporary=path.join(path.dirname(file),'.km-restore-'+randomUUID());
    try{
      if(entry.mode==='120000'&&symlinks){
        const link=execFileSync('git',['cat-file','blob',entry.oid],{...opts,encoding:'buffer',cwd:this.repoPath,env:{...process.env,...env,GIT_TERMINAL_PROMPT:'0'}});
        fs.symlinkSync(link.toString('utf8'),temporary);
      }else{
        const fd=fs.openSync(temporary,'wx',entry.mode==='100755'?0o755:0o644);
        try{
          execFileSync('git',['cat-file','blob',entry.oid],{...opts,stdio:['ignore',fd,'pipe'],cwd:this.repoPath,env:{...process.env,...env,GIT_TERMINAL_PROMPT:'0'}});
          fs.fsyncSync(fd);
        }finally{fs.closeSync(fd);}
      }
      if(this.statOrMissing(file)?.isSymbolicLink())fs.unlinkSync(file);
      fs.renameSync(temporary,file);
      if(process.platform!=='win32'&&entry.mode!=='120000')fs.chmodSync(file,entry.mode==='100755'?0o755:0o644);
    }finally{fs.rmSync(temporary,{force:true});}
  }

  restoreRaw(backup,target,env,changes) {
    const before=this.treeEntries(backup.oid,env),after=this.treeEntries(target.oid,env);
    const removed=new Set(changes.filter(n=>!after.has(n)));
    const emptyDirectories=new Set();
    const checkEmptyAfterRemoval=(name,file)=>{
      for(const child of fs.readdirSync(file,{withFileTypes:true})){
        const childName=name+'/'+child.name,childPath=path.join(file,child.name);
        if(child.isDirectory()&&!child.isSymbolicLink())checkEmptyAfterRemoval(childName,childPath);
        else if(!removed.has(childName))throw new Error('Rollback would overwrite an untracked or ignored file: '+childName);
      }
      emptyDirectories.add(file);
    };
    // Preflight every change before touching worktree files, including file ↔
    // directory transitions and ignored files created after a checkpoint.
    for(const name of changes){
      const file=this.worktreePath(name,removed),info=this.statOrMissing(file),entry=after.get(name);
      if(before.get(name)?.mode==='160000'||entry?.mode==='160000')throw new Error('Rollback of submodule contents is not supported: '+name);
      if(entry&&!before.has(name)&&info){
        if(info.isDirectory()&&!info.isSymbolicLink())checkEmptyAfterRemoval(name,file);
        else throw new Error('Rollback would overwrite an untracked or ignored file: '+name);
      }else if(info?.isDirectory()&&!info.isSymbolicLink())throw new Error('Unexpected directory at checkpoint path: '+name);
    }
    for(const name of [...removed].sort((a,b)=>b.length-a.length)){
      const file=this.worktreePath(name);if(this.statOrMissing(file))fs.unlinkSync(file);
    }
    for(const dir of [...emptyDirectories].sort((a,b)=>b.length-a.length))fs.rmdirSync(dir);
    const symlinks=this.configFlag('core.symlinks',env,process.platform!=='win32');
    for(const name of changes.filter(n=>after.has(n)).sort((a,b)=>a.length-b.length)){
      const file=this.worktreePath(name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      this.writeRawBlob(this.worktreePath(name),after.get(name),env,symlinks);
    }
  }

  createCheckpoint(label = 'manual') {return withWorkspaceLock(this.repoPath,'checkpoint',()=>this.captureCheckpoint(label));}

  captureCheckpoint(label = 'manual') {
    if (typeof label !== 'string' || /[\x00-\x1f]/.test(label) || label.length > 200) {
      throw new Error('Укажи название снимка до 200 символов без управляющих знаков.');
    }
    const env = this.context(true);
    const latest = this.listCheckpoints()[0];
    const id = String(Number(latest?.id || 0) + 1);
    const head = this.head(env);
    const { staged, tree } = this.capture(env);
    const base = head || latest?.oid || this.git(['mktree'], env, '');
    const paths = this.git(['diff', '--name-only', '-z', base, tree], env);
    const info = { id, label, head, rawWorktree:true, timestamp: new Date().toISOString(), filesChanged: paths.split('\0').filter(Boolean).length };
    const commit = (hash, message, parents = []) => this.git([
      '-c', 'user.name=KillerMax', '-c', 'user.email=snapshot@localhost', 'commit-tree', hash, ...parents,
    ], env, message);
    const indexCommit = commit(staged, 'KillerMax index');
    const oid = commit(tree, JSON.stringify(info), ['-p', indexCommit]);
    this.git(['update-ref', refs + id, oid, ''], env);
    return { ...info, oid };
  }

  find(id) {
    const all = this.listCheckpoints();
    const target = id == null ? all[0] : all.find(c => c.id === String(id));
    if (!target) throw new Error(id == null ? 'No checkpoints found to undo' : 'Unknown checkpoint: ' + id);
    return target;
  }

  undo(id = null) {return withWorkspaceLock(this.repoPath,'rollback',()=>this.restoreCheckpoint(id));}

  restoreCheckpoint(id = null) {
    const target = this.find(id);
    const env = this.context();
    if (target.head !== this.head(env)) throw new Error('HEAD изменился после снимка. Откат отменён.');
    const backup = this.captureCheckpoint('Перед откатом к #' + target.id);
    // Compare the two worktree snapshots, including non-ignored untracked files.
    // Restore only changed paths. Refuse to overwrite files that became ignored.
    const changes = this.git(['diff', '--no-renames', '--name-only', '-z', backup.oid, target.oid], env);
    try {
      if(target.rawWorktree) {
        this.restoreRaw(backup,target,env,changes.split('\0').filter(Boolean));
      }else{
        // Historical checkpoints contain normalized Git bytes. They remain
        // restorable with legacy semantics; original bytes cannot be inferred.
        const added=this.git(['diff','--no-renames','--diff-filter=A','--name-only','-z',backup.oid,target.oid],env);
        for(const name of added.split('\0').filter(Boolean)){
          if(fs.existsSync(this.worktreePath(name)))throw new Error('Rollback would overwrite an untracked or ignored file: '+name);
        }
        if(changes)this.withIndex(env,git=>{
          git(['read-tree',backup.oid]);
          git(['--literal-pathspecs','restore','--worktree','--source='+target.oid,'--pathspec-from-file=-','--pathspec-file-nul'],changes);
        });
      }
      if (!env.GIT_DIR) this.git(['read-tree', target.oid + '^'], env);
    } catch (err) {
      throw new Error('Откат не завершён. Предыдущее состояние сохранено в #' + backup.id + '. ' + err.message);
    }
    return { checkpointId: target.id, label: target.label, backupId: backup.id, exactBytes:Boolean(target.rawWorktree) };
  }

  rollback(id) {
    try { this.undo(id); return true; } catch { return false; }
  }

  getDiff(id = null) {
    const env = this.context();
    if (!env) {
      if (id != null) this.find(id);
      return '';
    }
    const base = id != null ? this.find(id).oid :
      this.head(env) || this.listCheckpoints()[0]?.oid || (!env.GIT_DIR && this.git(['mktree'],env,''));
    if (!base) return '';
    return this.git(['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', base, this.capture(env).tree], env);
  }

  diff() { return this.getDiff(); }
}

const sandboxes = new Map();
export function getGitSandbox(repoPath = process.cwd()) {
  const norm = path.resolve(repoPath);
  if (!sandboxes.has(norm)) sandboxes.set(norm, new GitSandbox({ repoPath: norm }));
  return sandboxes.get(norm);
}

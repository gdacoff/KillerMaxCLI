// Read-only model catalogue for the installed Codex CLI, using its documented
// stdio JSON-Lines app-server protocol. Only account/read (no refresh),
// model/list and protocol handshake; never thread, turn, auth mutation,
// configuration or tool requests. Only sanitized catalogue and plan survive.
import {spawn} from 'cross-spawn';
import {stopChild} from '../process.js';
import {normalizeReasoningMeta} from './reasoning.js';
import {parseCodexAccount,unknownCodexAccount} from './codexPlan.js';

const maxFrame=1_000_000;
const maxPages=20;
const idPattern=/^[A-Za-z0-9][A-Za-z0-9._/-]{0,159}$/;
const failed=issue=>({verified:false,models:[],issue});

export function parseCodexModels(result) {
  if(!Array.isArray(result?.data))return null;
  const ids=new Set();
  for(const entry of result.data){
    if(!entry||entry.hidden===true||typeof entry.model!=='string')continue;
    if(idPattern.test(entry.model))ids.add(entry.model);
  }
  return [...ids];
}

export function fetchCodexModelIds(command,{cwd,signal,timeout=15_000,spawnFn=spawn,stopFn=stopChild}={}) {
  if(signal?.aborted)return Promise.resolve(failed('aborted'));
  return new Promise(resolve=>{
    let child,buffer='',phase='initialize',requestId=1,pageCount=0,outcome=null,finished=false;
    let deadline,grace,account=unknownCodexAccount();
    const ids=new Set(),cursors=new Set(),reasoning=Object.create(null);
    const onAbort=()=>settle(failed('aborted'));
    function finish(){
      if(finished)return;
      finished=true;
      clearTimeout(deadline);clearTimeout(grace);
      signal?.removeEventListener('abort',onAbort);
      resolve(outcome||failed('failed'));
    }
    function settle(result){
      if(outcome||finished)return;
      outcome=account.type!=="unknown"&&!result.account?{...result,account}:result;
      clearTimeout(deadline);
      signal?.removeEventListener('abort',onAbort);
      // EOF is the documented normal app-server shutdown; avoid stopping any
      // external daemon or other terminal session.
      grace=setTimeout(()=>{
        try{stopFn(child);}catch{}
        finish();
      },2000);
      try{child.stdin.end();}catch{}
    }
    function send(message){
      if(outcome||finished)return;
      try{child.stdin.write(JSON.stringify(message)+'\n');}
      catch{settle(failed('launch'));}
    }
    function nextPage(cursor){
      if(++pageCount>maxPages)return settle(failed('failed'));
      const params={includeHidden:false,limit:100};
      if(cursor!=null)params.cursor=cursor;
      send({id:++requestId,method:'model/list',params});
    }
    function handleLine(line){
      if(outcome||finished||!line.trim())return;
      let message;
      try{message=JSON.parse(line);}catch{return;}
      // Ignore notifications or server-originated requests. Accept responses
      // only for our own request IDs; never process arbitrary payloads.
      if(message?.method!==undefined||message?.id!==requestId)return;
      if(phase==='account'){
        if(!message.error)account=parseCodexAccount(message.result);
        phase='models';nextPage(null);return;
      }
      if(message.error)return settle(failed('failed'));
      if(phase==='initialize'){
        if(!message.result||typeof message.result!=='object')return settle(failed('unrecognized'));
        phase='account';
        send({method:'initialized',params:{}});
        send({id:++requestId,method:'account/read',params:{refreshToken:false}});
        return;
      }
      const result=message.result,models=parseCodexModels(result);
      if(!models)return settle(failed('unrecognized'));
      for(const id of models)ids.add(id);
      for(const entry of result.data){if(!entry||!models.includes(entry.model)||entry.hidden===true)continue;const meta=normalizeReasoningMeta(entry);if(meta)reasoning[entry.model]=meta;}
      const cursor=result.nextCursor;
      if(cursor!==null&&cursor!==undefined){
        if(typeof cursor!=='string'||!cursor||cursor.length>4096||cursors.has(cursor))return settle(failed('unrecognized'));
        cursors.add(cursor);
        nextPage(cursor);
        return;
      }
      settle(ids.size?{verified:true,models:[...ids],issue:null,account,...(Object.keys(reasoning).length?{reasoning}: {})}:failed('empty'));
    }
    try{
      child=spawnFn(command,['app-server','--listen','stdio://','-c','analytics.enabled=false'],{
        cwd,windowsHide:true,shell:false,stdio:['pipe','pipe','ignore'],
      });
    }catch{outcome=failed('launch');finish();return;}
    child.once('error',error=>{
      if(!outcome)outcome=failed(['EACCES','EPERM'].includes(error?.code)?'permissions':'launch');
      finish();
    });
    child.once('close',finish);
    child.stdin.on('error',()=>settle(failed('failed')));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{
      if(outcome||finished)return;
      buffer+=chunk;
      // Bound response fragments: do not accumulate unbounded process output.
      if(buffer.length>maxFrame)return settle(failed('unrecognized'));
      let at;
      while((at=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,at);
        buffer=buffer.slice(at+1);
        handleLine(line);
      }
    });
    deadline=setTimeout(()=>settle(failed('timeout')),timeout);
    signal?.addEventListener('abort',onAbort,{once:true});
    if(signal?.aborted){onAbort();return;}
    send({id:requestId,method:'initialize',params:{clientInfo:{name:'killermax_cli',title:'KillerMax CLI',version:'0.1.0'}}});
  });
}

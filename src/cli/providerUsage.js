import {query} from '../process.js';

const number=value=>value!==null && value!==undefined && value!=='' && Number.isFinite(Number(value)) ? Number(value) : null;
const amount=value=>number(value)===null?null:Math.abs(number(value))<0.005?'0.00':number(value).toFixed(2);
const statusFor=code=>code===401?'unauthorized':code===403?'forbidden':code===429?'rate-limited':'unavailable';
const baseBalance={balance:null,cents:null,currency:null,isAvailable:null,balances:[]};

export function getDeepSeekKey(env=process.env) {
  return typeof env.DEEPSEEK_API_KEY==='string' && env.DEEPSEEK_API_KEY.trim()?env.DEEPSEEK_API_KEY.trim():null;
}
export function detectDeepSeekKeySources(env=process.env) {return getDeepSeekKey(env)?['DEEPSEEK_API_KEY']:[];}
export async function metadataGet(url,key,fetcher=fetch) {
  if(!key)return {status:'not-configured',data:null};
  try {
    const response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});
    if(!response.ok)return {status:statusFor(response.status),httpStatus:response.status,data:null};
    const data=await response.json();
    return {status:'ok',data};
  }catch{return {status:'unavailable',data:null};}
}
export function parseDeepSeekBalance(data){
  const balances=Array.isArray(data?.balance_infos)?data.balance_infos.filter(b=>b&&typeof b.currency==='string'&&number(b.total_balance)!==null).map(b=>({
    currency:b.currency==='USD'||b.currency==='CNY'?b.currency:'unknown',
    balance:amount(b.total_balance),granted:amount(b.granted_balance),toppedUp:amount(b.topped_up_balance),
  })):[];
  const info=balances.find(b=>b.currency==='USD')||balances[0];
  return {...baseBalance,status:info?'ok':'unavailable',balance:info?.balance??null,currency:info?.currency??null,
    cents:info?.currency==='USD'?Math.round(Number(info.balance)*100):null,
    isAvailable:typeof data?.is_available==='boolean'?data.is_available:null,balances};
}
export async function fetchLiveDeepSeekBalance(apiKey=getDeepSeekKey(),fetcher=fetch){
  const result=await metadataGet('https://api.deepseek.com/user/balance',apiKey,fetcher);
  return result.status==='ok'?parseDeepSeekBalance(result.data):{...baseBalance,status:result.status,httpStatus:result.httpStatus};
}
function openRouterSources(env){
  const list=[];
  const add=(source,key)=>{if(typeof key==='string'&&key.trim()&&!list.some(x=>x.key===key.trim()))list.push({source,key:key.trim()});};
  add('OPENROUTER_API_KEY',env.OPENROUTER_API_KEY);
  try{
    const url=new URL(env.ANTHROPIC_BASE_URL||'');
    if(url.protocol==='https:'&&url.hostname==='openrouter.ai'&&!url.username&&!url.password&&!url.port){
      add('ANTHROPIC_AUTH_TOKEN',env.ANTHROPIC_AUTH_TOKEN);add('ANTHROPIC_API_KEY',env.ANTHROPIC_API_KEY);
    }
  }catch{}
  return list;
}
export function parseOpenRouterKey(data){
  const d=data?.data;
  if(!d||typeof d!=='object')return {status:'unavailable'};
  const limit=number(d.limit),remaining=number(d.limit_remaining);
  return {status:'ok',limit,remaining,limitSet:d.limit===null?false:limit!==null?true:null,
    reset:typeof d.limit_reset==='string'?d.limit_reset:null,
    usage:number(d.usage),usageDaily:number(d.usage_daily),usageWeekly:number(d.usage_weekly),usageMonthly:number(d.usage_monthly)};
}
export function parseOpenRouterCredits(data){
  const total=number(data?.data?.total_credits),used=number(data?.data?.total_usage);
  return total===null||used===null?{status:'unavailable',balance:null}:{status:'ok',balance:amount(total-used),currency:'USD',total,used};
}
export async function fetchApiBalances(env=process.env,fetcher=fetch){
  const deepseekPromise=fetchLiveDeepSeekBalance(getDeepSeekKey(env),fetcher);
  const sources=openRouterSources(env);
  const management=env.OPENROUTER_MANAGEMENT_KEY||env.OPENROUTER_PROVISIONING_KEY;
  const accountPromise=metadataGet('https://openrouter.ai/api/v1/credits',management||sources[0]?.key,fetcher);
  const routerPromise=Promise.all(sources.map(async({source,key})=>{
    const result=await metadataGet('https://openrouter.ai/api/v1/key',key,fetcher);
    return {source,...(result.status==='ok'?parseOpenRouterKey(result.data):{status:result.status,httpStatus:result.httpStatus})};
  }));
  const [deepseek,account,keys]=await Promise.all([deepseekPromise,accountPromise,routerPromise]);
  const openrouter={status:sources.length||management?'configured':'not-configured',account:account.status==='ok'?parseOpenRouterCredits(account.data):{status:account.status,httpStatus:account.httpStatus,balance:null},keys};
  const known=[['OpenAI','OPENAI_API_KEY'],['Anthropic','ANTHROPIC_API_KEY'],['Anthropic','ANTHROPIC_AUTH_TOKEN'],['Google Gemini','GEMINI_API_KEY'],['Google Gemini','GOOGLE_API_KEY'],['Kimi / Moonshot','MOONSHOT_API_KEY'],['Kimi','KIMI_API_KEY'],['xAI','XAI_API_KEY']];
  const other=known.filter(([,source])=>env[source]&&!sources.some(x=>x.source===source)).map(([provider,source])=>({provider,source,status:'not-reported'}));
  return {deepseek,openrouter,other};
}
export function parseOpenCodeStats(raw){
  try{
    const d=JSON.parse(raw);
    if(!d||typeof d!=='object'||number(d.sessions)===null)return null;
    return {sessions:number(d.sessions),prompts:number(d.prompts),steps:number(d.steps),cost:number(d.cost),
      input:number(d.tokens?.input),output:number(d.tokens?.output),reasoning:number(d.tokens?.reasoning),
      cacheRead:number(d.tokens?.cache?.read),cacheWrite:number(d.tokens?.cache?.write)};
  }catch{return null;}
}
export async function fetchOpenCodeStats(run=query){
  const [today,week]=await Promise.all([run('opencode',['stats','--days','0','--json']),run('opencode',['stats','--days','7','--json'])]);
  const daily=parseOpenCodeStats(today),weekly=parseOpenCodeStats(week);
  return {status:daily||weekly?'ok':'unavailable',daily,weekly,sessions:weekly?weekly.sessions+' sessions / 7d':null,
    activity:weekly?weekly.prompts+' prompts / '+weekly.steps+' steps / 7d':null,reliability:null};
}
export async function fetchOpenCodeAuthIntegrations(run=query){
  try{
    const d=JSON.parse(await run('opencode',['auth','list','--format','json']));
    return (Array.isArray(d)?d:[d]).filter(x=>x&&typeof x.id==='string'&&/^[a-z0-9._-]{1,60}$/i.test(x.id)).map(x=>({provider:typeof x.name==='string'?x.name.slice(0,60):x.id,types:[...new Set((Array.isArray(x.connections)?x.connections:[]).map(c=>c.type).filter(v=>['env','api','oauth','key','token'].includes(v)))]}));
  }catch{return [];}
}

// Only allowlisted plan/method fields from Codex account/read are retained.
// No email, workspace name, account ID, token or account payload is saved.
const plans = new Set(['free','go','plus','pro','prolite','promax','team','business','self_serve_business_prolite','self_serve_business_usage_based','ent26','hc_consumption','law','finserv','enterprise_cbp_automation','enterprise_cbp_usage_based','enterprise','hc','education','edu','edu_plus','edu_pro','sci','sci_plus','unknown']);
const proPlans=new Set(['pro','prolite','promax']);
export const unknownCodexAccount=()=>({type:'unknown',plan:null});
export function parseCodexAccount(result){
 const a=result?.account;
 if(a?.type==='chatgpt')return {type:'chatgpt',plan:plans.has(a.planType)?a.planType:'unknown'};
 if(a?.type==='apiKey')return {type:'apiKey',plan:null};
 if(result&&Object.hasOwn(result,'account')&&a===null)return {type:'signed-out',plan:null};
 return unknownCodexAccount();
}
// Policy ceiling, not a server entitlement guarantee.
// https://help.openai.com/en/articles/20001354-choosing-a-model-in-chatgpt
// Plus/Go/Free do not offer Ultra; eligible managed seats vary by admin.
// Unknown plans/managed accounts fail closed for Ultra until verified.
// API-key access is billed separately and is never inferred from ChatGPT plans.
export function codexReasoningAccess(meta,account=unknownCodexAccount()){
 if(!meta?.levels)return null;
 if(!account||typeof account!=="object")account=unknownCodexAccount();
 const blocked={};
 const levels=meta.levels.filter(level=>{
   if(level!=='ultra')return true;
   if(account.type==='apiKey'||(account.type==='chatgpt'&&proPlans.has(account.plan)))return true;
   blocked.ultra=account.type==='chatgpt'&&['free','go','plus'].includes(account.plan)?'plan':'unverified';
   return false;
 });
 return {levels,default:levels.includes(meta.default)?meta.default:null,account,blocked,entitlementVerified:false};
}

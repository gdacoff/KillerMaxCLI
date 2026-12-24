import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAntigravityUsage,formatCountdown} from '../src/cli/usageModal.js';
import {fetchApiBalances,parseDeepSeekBalance,parseOpenCodeStats,parseOpenRouterKey,parseOpenRouterCredits,metadataGet} from '../src/cli/providerUsage.js';

test('AGY structured usage clearly parses four remaining quotas and reset dates, preserving unknown',()=>{
 const data={command:{data:{groups:[{name:'Gemini Models',buckets:[{id:'gemini-weekly',remaining_fraction:.504458,reset_time:'2026-12-29T15:22:57Z'},{id:'gemini-5h',remaining_fraction:.935278,reset_time:'2026-12-24T01:53:28Z'}]},{name:'Claude and GPT models',buckets:[{id:'3p-weekly',remaining_fraction:1},{id:'3p-5h',remaining_fraction:0}]}]}}};
 const q=parseAntigravityUsage(JSON.stringify(data));
 assert.equal(q.gemini.fiveHour,93.53);assert.equal(q.gemini.weekly,50.45);
 assert.equal(q.claudeGpt.weekly,100);assert.equal(q.claudeGpt.fiveHour,0);
 assert.equal(q.gemini.weeklyReset,'2026-12-29T15:22:57Z');
 assert.equal(formatCountdown('2026-12-29T15:22:57Z',Date.parse('2026-12-24T01:10:00Z')),'5d 14h 13m');
 assert.equal(formatCountdown('invalid'),'');
 assert.equal(parseAntigravityUsage('Gemini\tweekly\tunknown').gemini.weekly,null);
 assert.equal(parseAntigravityUsage(JSON.stringify({groups:[{name:'Gemini',buckets:[{id:'5h',remaining_fraction:-.1}]}]})).gemini.fiveHour,null);
});
test('DeepSeek zero and multiple currencies are genuine balances and not fabricated availability',()=>{
 const d=parseDeepSeekBalance({is_available:false,balance_infos:[{currency:'USD',total_balance:'-0.00',granted_balance:'0.00',topped_up_balance:'-0.00'},{currency:'CNY',total_balance:'2.20'}]});
 assert.equal(d.balance,'0.00');assert.equal(d.isAvailable,false);assert.equal(d.balances.length,2);assert.equal(d.balances[0].toppedUp,'0.00');
 assert.equal(parseDeepSeekBalance({balance_infos:[{currency:'USD',total_balance:null}]}).balance,null);
});
test('OpenRouter account funds and per-key cap are never conflated, unlimited is not zero',()=>{
 assert.deepEqual(parseOpenRouterCredits({data:{total_credits:25,total_usage:7.5}}),{status:'ok',balance:'17.50',currency:'USD',total:25,used:7.5});
 const key=parseOpenRouterKey({data:{limit:null,limit_remaining:null,usage:3.47,usage_daily:0}});
 assert.equal(key.limitSet,false);assert.equal(key.remaining,null);assert.equal(key.usageDaily,0);
 assert.equal(parseOpenRouterKey({data:{limit:3,limit_remaining:0}}).remaining,0);
});
test('only allowlisted HTTPS GET endpoints receive credentials, no secret enters browser result',async()=>{
 const calls=[];const fake=async(url,options)=>{calls.push({url,method:options.method,redirect:options.redirect,auth:options.headers.Authorization});return {ok:false,status:403}};
 const result=await fetchApiBalances({DEEPSEEK_API_KEY:'secret-ds',ANTHROPIC_AUTH_TOKEN:'secret-or',ANTHROPIC_BASE_URL:'https://openrouter.ai/api',OPENAI_API_KEY:'secret-oa'},fake);
 assert.equal(calls.length,3);assert.ok(calls.every(c=>c.method==='GET'&&c.redirect==='error'));
 assert.equal(result.deepseek.status,'forbidden');assert.equal(result.openrouter.keys[0].status,'forbidden');assert.equal(result.other[0].status,'not-reported');
 assert.doesNotMatch(JSON.stringify(result),/secret-/);
 calls.length=0;await fetchApiBalances({ANTHROPIC_AUTH_TOKEN:'secret-x',ANTHROPIC_BASE_URL:'https://openrouter.ai.evil.invalid/api'},fake);assert.equal(calls.length,0);
 assert.equal((await metadataGet('https://api.deepseek.com/user/balance',null,fake)).status,'not-configured');
});
test('OpenCode counts are real period stats, not fabricated remaining quota',()=>{
 const x=parseOpenCodeStats(JSON.stringify({sessions:6,prompts:19,steps:250,tokens:{input:718242,output:54718,cache:{read:7475072}},cost:0}));
 assert.equal(x.cost,0);assert.equal(x.input,718242);assert.equal(x.cacheRead,7475072);assert.equal(x.reasoning,null);assert.equal(parseOpenCodeStats('no data'),null);
});

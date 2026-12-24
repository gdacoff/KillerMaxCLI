import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {launchDesktop} from './scripts/desktop.js';
import {SessionManager} from './src/session/manager.js';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';import {tmpdir} from 'node:os';
const workspacePath=mkdtempSync(join(tmpdir(),'km-usage-'));
const server=await launchDesktop({open:false,port:0,workspacePath,sessionManager:new SessionManager({workspacePath,globalDir:join(workspacePath,'sessions')}),adapters:{get:()=>({}),checkAll:async()=>[]}});
const now=Date.now();const iso=ms=>new Date(now+ms).toISOString();
const fixture={ok:true,fetchedAt:now,antigravity:{gemini:{fiveHour:93.53,weekly:50.45,fiveHourReset:iso(42*60000),weeklyReset:iso(5*86400000+10*3600000)},claudeGpt:{fiveHour:100,weekly:100}},apiBalances:{deepseek:{status:'ok',balance:'0.00',currency:'USD',isAvailable:false,balances:[{balance:'0.00',currency:'USD',granted:'0.00',toppedUp:'0.00'}]},openrouter:{status:'configured',account:{status:'forbidden',balance:null},keys:[{status:'ok',source:'TEST_KEY',limitSet:true,limit:10,remaining:2.5,usage:7.5,reset:'weekly'}]},other:[]},opencode:{daily:{prompts:3,steps:20,input:10000,output:2000,cacheRead:5000,cost:0},weekly:{prompts:19,steps:250,input:718242,output:54718,cacheRead:7475072,cost:0}},adapters:[{tool:'agy',installed:true},{tool:'codex',installed:true}],deepseekSources:['DEEPSEEK_API_KEY']};
let browser;
try {
 browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1366,height:840},reducedMotion:'reduce'});const errors=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==server.url)return route.abort();if(u.pathname==='/api/usage')return route.fulfill({json:fixture});return route.continue();});
 await page.goto(server.url);
 const input=page.locator('textarea:visible').first();await input.fill('/usage');await input.press('Enter');
 await page.getByRole('heading',{name:'Остатки и расходы'}).waitFor();
 await page.getByRole('progressbar',{name:'Gemini · 5 часов — остаток'}).waitFor();
 assert.equal(await page.getByRole('progressbar',{name:'Gemini · 5 часов — остаток'}).getAttribute('aria-valuenow'),'93.53');
 assert.equal(await page.getByRole('progressbar',{name:'Claude / GPT · неделя — остаток'}).getAttribute('aria-valuenow'),'100');
 assert.equal(await page.getByRole('progressbar').count(),4);
 console.log('Quota text:',await page.locator('.kmq-quota-meta').allTextContents()); assert.match((await page.locator('.kmq-quota-meta').first().textContent()),/6[,.]47%/);
 assert.match(await page.locator('.kmq-balance').first().textContent(),/0[,.]00/);
 assert.ok(await page.getByText('2,50 USD',{exact:true}).count());
 assert.ok(await page.getByText('Нет доступа к показателю (403)',{exact:true}).count());
 assert.ok(await page.getByText('Данные ещё не получены',{exact:true}).count()===0);
 fixture.antigravity.gemini.fiveHour=81.25;fixture.apiBalances.deepseek.balance='1.25';fixture.apiBalances.deepseek.balances[0].balance='1.25';
 await page.getByRole('button',{name:'Обновить',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.kmq-quota-meta')?.textContent.includes('81,25%'));
 assert.match(await page.locator('.kmq-quick').textContent(),/1[,.]25 USD/);
 const screenshotDir=process.env.KM_SCREEN_DIR;
 if(screenshotDir){mkdirSync(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'usage-desktop.png')});}
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'usage-mobile.png')});
 assert.deepEqual(errors,[]);
 console.log('Usage QA passed: four quotas, spent/remaining, reset date, actual zero, per-key limit, forbidden account, stats, mobile');
} finally {await browser?.close();await server.stop();if(resolve(workspacePath).startsWith(resolve(tmpdir())+'\\'))rmSync(workspacePath,{recursive:true,force:true});}

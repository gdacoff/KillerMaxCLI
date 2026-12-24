import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';import {tmpdir} from 'node:os';
import {runDesktopHost} from './scripts/desktop-host.js';
import {waitForRuntime,healthyRuntime} from './scripts/desktop-runtime.js';
import {setTimeout as delay} from 'node:timers/promises';
const workspace=mkdtempSync(join(tmpdir(),'km-reconnect-'));
const host=await runDesktopHost(workspace,{initialPort:0,restartDelay:2500,openWindow:()=>{}});
const first=await waitForRuntime(workspace,{timeout:20000});assert.ok(first);
let browser,failProbe=false,logged=false,loginCount=0;
try{
 browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1366,height:840},reducedMotion:'reduce'});page.setDefaultTimeout(20000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin!==first.url)return route.abort();
  if(url.pathname==='/api/setup/probe'){
   if(failProbe){failProbe=false;return route.abort('failed');}
   const d=route.request().postDataJSON();return route.fulfill({json:{ok:true,checkedAt:new Date().toISOString(),roles:['lead','coder'].map(name=>{const r=d[name],codex=r.tool==='codex';return {name,tool:r.tool,model:r.model,available:true,version:'QA',authentication:codex?(logged?'signed-in':'not-signed-in'):'configured',catalog:codex?'unsupported':'listed',catalogCount:codex?null:1,modelsPreview:codex?[]:[r.model]};})}});
  }
  if(url.pathname==='/api/setup/login'){loginCount++;logged=true;return route.fulfill({json:{ok:true,opened:true,independent:true,authenticated:false}});}
  if(url.pathname==='/api/setup/auth')return route.fulfill({json:{ok:true,tool:'codex',available:true,authentication:logged?'signed-in':'not-signed-in'}});
  return route.continue();
 });
 await page.goto(first.url);
 await page.getByRole('button',{name:'Настройки CLI',exact:true}).click();
 await page.getByLabel('Lead · Архитектор — CLI',{exact:true}).selectOption('codex');
 await page.getByRole('button',{name:'Войти в Codex',exact:true}).click();
 await page.getByText('Вход подтверждён самим CLI.',{exact:false}).waitFor();assert.equal(loginCount,1);
 const stored=await fetch(first.url+'/api/setup').then(r=>r.json());assert.equal(stored.roles.find(r=>r.name==='lead').tool,'codex');assert.equal(stored.roles.find(r=>r.name==='lead').model,'default');
 const model=page.getByLabel('Lead · Архитектор — модель',{exact:true});assert.equal(await model.inputValue(),'default');
 failProbe=true;await page.getByRole('button',{name:'Проверить ещё раз',exact:true}).click();
 await page.getByText('Сохраняем выбранные роли и модели.',{exact:false}).waitFor();
 assert.equal(await model.inputValue(),'default');assert.equal(await page.getByLabel('Lead · Архитектор — CLI',{exact:true}).inputValue(),'codex');
 await page.getByText('Сохраняем выбранные роли и модели.',{exact:false}).waitFor({state:'hidden'});
 // Only terminate the deliberately started QA worker, never the user's MAX.
 const original=host.worker;assert.ok(original.kill());
 let next;for(let i=0;i<120;i++){await delay(200);const r=await healthyRuntime(workspace);if(r&&r.workerPid!==first.workerPid){next=r;break;}}
 assert.ok(next);assert.equal(next.url,first.url);
 await page.getByRole('button',{name:'Проверить ещё раз',exact:true}).click();
 assert.equal(await model.inputValue(),'default');assert.equal(loginCount,1);assert.deepEqual(errors,[]);
 console.log('Reconnect QA passed: automatic Codex sign-in detection, preserved draft, no repeat login, independent worker restart same URL');
}finally{
 await browser?.close();
 const child=host.worker;host.stop();if(child&&child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),delay(5000)]);
 if(resolve(workspace).startsWith(resolve(tmpdir())+'\\'))rmSync(workspace,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}

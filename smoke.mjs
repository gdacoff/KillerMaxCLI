import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchDesktop } from './scripts/desktop.js';
import { GitSandbox } from './src/git/sandbox.js';
import { SessionManager } from './src/session/manager.js';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const workspacePath = mkdtempSync(join(tmpdir(), 'kil-ui-'));
const sessionManager = new SessionManager({workspacePath, globalDir:join(workspacePath,'.killermax','sessions')});
let started;
const waitForTask = new Promise(resolve => {started=resolve;});
const adapters = {
  checkAll: async () => [],
  get: tool => ({
    listModels: async () => ['qa-model'],
    run: async ({ prompt, signal }) => {
      if (prompt.includes('wait-for-stop')) {
        started();
        await new Promise((_,reject) => signal.addEventListener('abort', () => reject(signal.reason), {once:true}));
      }
      return { output: tool === 'opencode' ? 'Проверка кодера прошла' : 'План архитектора' };
    }
  })
};
const gitSandbox = new GitSandbox({repoPath:workspacePath,storage:join(workspacePath,'.killermax','qa-storage')});
const api = await launchDesktop({open:false, port:0, workspacePath, sessionManager, adapters, gitSandbox});
api.skillRegistry.bridgePaths = [];
api.skillRegistry.globalPath = api.pluginManager.globalPath = join(workspacePath,'empty');
const url = api.url;
let browser;
try {
  browser = await chromium.launch({channel:process.platform === 'win32' ? 'msedge' : undefined, headless:true});
  const page = await browser.newPage({viewport:{width:1366,height:840}, reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  await page.route('**/*',route=>{
    const u = new URL(route.request().url());
    return u.origin === url && !/usage|quota|translate|balance/.test(u.pathname) ? route.continue() : route.abort();
  });
  page.setDefaultTimeout(14000);
  await page.goto(url);
  await page.getByText(workspacePath, {exact:true}).waitFor();
  const input = page.locator('textarea:visible').first();
  await input.waitFor();
  const capture = async name => {
    if (process.env.KM_SCREEN_DIR) await page.screenshot({path:join(process.env.KM_SCREEN_DIR,name+'.png')});
  };
  await page.locator('.km-scene').waitFor();
  await page.locator('.km-geass-backdrop').waitFor();
  await capture('home');
  const source = join(workspacePath,'проба.js');
  writeFileSync(source,'original');
  await page.getByTitle('Открыть точки восстановления').click();
  await page.getByLabel('Название снимка').fill('До правки');
  await page.getByRole('button',{name:'Создать точку'}).click();
  await page.getByText('До правки',{exact:true}).waitFor();
  writeFileSync(source,'changed');
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'Откатить сюда'}).click();
  await page.getByRole('dialog',{name:'Снимки проекта'}).waitFor({state:'hidden'});
  assert.equal(readFileSync(source,'utf8'),'original');
  assert.equal(gitSandbox.listSnapshots().length,2);
  await input.fill('Составь короткий план');
  await input.press('Enter');
  await page.getByText('Проверка кодера прошла', {exact:false}).first().waitFor();
  await capture('reply');
  await page.reload();
  await page.getByText('Проверка кодера прошла', {exact:false}).first().waitFor();
  await input.fill('wait-for-stop');
  await input.press('Enter');
  await Promise.race([waitForTask, page.waitForTimeout(6000).then(()=>{throw Error('task failed to start');})]);
  await page.getByRole('button',{name:'Стоп',exact:true}).click();
  await page.getByText('Задача остановлена.',{exact:false}).first().waitFor();
  assert.ok(!api.activeTask);
  await page.getByTitle('Сменить ведущую модель (/models)').click();
  await page.getByText('Qa Model',{exact:true}).first().click();
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  await page.getByText('Выбор моделей и движков (/models)').waitFor({state:'hidden'});
  assert.equal(api.config.getRole('lead').model,'qa-model');
  await input.fill('/roles');
  await input.press('Enter');
  await page.getByRole('button',{name:'Пул ансамбля',exact:false}).first().click();
  await capture('roles');
  await page.getByRole('button',{name:'Сохранить конфигурацию пула'}).click();
  await page.getByText('Настройка ролей и ансамбля CLI (/roles)').waitFor({state:'hidden'});
  assert.equal(api.config.getRole('lead').model,'qa-model');
  assert.equal(api.config.getEnsemble().members[0].model,'qa-model');
  await page.getByTitle('Проверка изменений (/court)').click();
  await page.getByText(/Нет добавленных строк|Добавленных строк проверено/).first().waitFor();
  await page.keyboard.press('Escape');
  await page.getByTitle('Режим DeepWork (/deepwork)').click();
  await page.getByRole('button',{name:'Запустить DeepWork'}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Оформление',exact:true}).click();
  await page.getByRole('button',{name:'Экспорт / Импорт'}).click();
  const theme = {format:'killermax-theme-v1',settings:{accentColor:'#cf122d',glassOpacity:0.71,customCss:'invalid'}};
  const savedTheme = page.waitForResponse(r => r.url().endsWith('/api/visual-config') && r.request().method()==='POST');
  await page.locator('[role="dialog"] input[type="file"]').last().setInputFiles({
    name:'example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(theme)),
  });
  const result = await (await savedTheme).json();
  assert.equal(result.config.accentColor,'#cf122d');
  assert.notEqual(result.config.customCss,'invalid');
  const downloading = page.waitForEvent('download');
  await page.getByText('Экспорт .json',{exact:true}).click();
  const download = await downloading;
  assert.ok(download.suggestedFilename().endsWith('.json'));
  await page.keyboard.press('Escape');
  await page.getByTitle('Универсальные скилы и плагины (/skills)').click();
  await page.getByRole('button',{name:'Новый скил проекта'}).click();
  const form = page.locator('.km-tool-form');
  await form.locator('[name=name]').fill('qa-helper');
  await form.locator('[name=triggers]').fill('qa-example');
  await form.locator('[name=instructions]').fill('QA instructions');
  await form.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.getByText('qa-helper',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Выключить',exact:true}).click();
  await page.getByRole('button',{name:'Включить',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:844});
  await capture('mobile');
  assert.equal(await page.locator('aside').isVisible(),false);
  await page.getByRole('button',{name:'Диалоги',exact:true}).click();
  await page.locator('aside').waitFor();
  await page.getByRole('button',{name:'Новый диалог',exact:true}).click();
  await page.locator('.km-scene').waitFor();
  await capture('narrow');
  assert.equal(await page.locator('aside').isVisible(),false);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.reload();
  await page.locator('.km-scene').waitFor(); // New empty session is now shared and persisted.
  await page.locator('textarea:visible').first().click({timeout:10000});
  assert.deepEqual(errors,[]);
  const {auditWebPage} = await import('./src/browser/auditor.js');
  writeFileSync(join(workspacePath,'index.html'),'<html><body><script type="module" src="/main.js"></script></body></html>');
  writeFileSync(join(workspacePath,'main.js'),'document.body.style.width="500px"');
  const audit = await auditWebPage(workspacePath);
  assert.equal(audit.consoleErrors.length,0);
  assert.equal(audit.layoutIssues.length,1);
  assert.match(audit.layoutIssues[0],/390/);
  console.log('Desktop QA passed');
} finally {
  await browser?.close();
  await api.stop();
  rmSync(workspacePath,{recursive:true,force:true});
}

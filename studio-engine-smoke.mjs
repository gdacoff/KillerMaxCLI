import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {launchDesktop} from './scripts/desktop.js';
import {GitSandbox} from './src/git/sandbox.js';
import {SessionManager} from './src/session/manager.js';
import {mkdtempSync, rmSync, mkdirSync, readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {layer,preset} from './desktop/src/studio/scene.js';
import {tmpdir} from 'node:os';
const root=process.env.KM_QA_DIR||join(tmpdir(),'killermax-qa');
mkdirSync(root,{recursive:true});
const workspacePath=mkdtempSync(join(root,'studio-engine-'));
const sessionManager=new SessionManager({workspacePath,globalDir:join(workspacePath,'.killermax','sessions')});
const adapters={checkAll:async()=>[],get:()=>({isAvailable:async()=>true,listModels:async()=>['qa-model'],run:async()=>{throw Error('Real task forbidden in studio engine QA')}})};
const gitSandbox=new GitSandbox({repoPath:workspacePath,storage:join(workspacePath,'.killermax','qa-storage')});
const api=await launchDesktop({open:false,port:0,workspacePath,sessionManager,adapters,gitSandbox});
api.skillRegistry.bridgePaths=[];
api.skillRegistry.globalPath=api.pluginManager.globalPath=join(workspacePath,'empty');
const kinds=['cube','sphere','cylinder','torus','prism','ribbon'];
const layers=Array.from({length:18},(_,i)=>layer(kinds[i%kinds.length],{x:10+(i%6)*16,y:20+Math.floor(i/6)*30,size:18,speed:0}));
layers.push(...Array.from({length:20},(_,i)=>layer('stars',{size:10,x:5+i*4.5,alpha:50,count:4})));
const doc={...preset(),layers,placement:'off',animate:false};
let browser;
try{
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1366,height:840},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    const canvases=new WeakSet();
    window.qaGpu={contexts:0,losses:0};
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      const ctx=original.call(this,type,...args);
      if(ctx && /^webgl/.test(type) && !canvases.has(this)){
        canvases.add(this);qaGpu.contexts++;
        this.addEventListener('webglcontextlost',()=>qaGpu.losses++);
      }
      return ctx;
    };
  });
  const url=api.url;
  await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===url&&!/usage|quota|translate|balance/.test(u.pathname)?route.continue():route.abort();});
  page.setDefaultTimeout(45000);
  await page.goto(url);
  const input=page.locator('textarea:visible').first();await input.waitFor();
  await input.fill('/studio');await input.press('Enter');
  const studio=page.locator('.ks-studio');await studio.waitFor();
  await studio.locator('.ks-solid canvas').first().waitFor();
  const baseline=await page.evaluate(()=>({...qaGpu}));
  const pack=Buffer.from(JSON.stringify({format:'killermax-scene',scene:doc,assets:{}}));
  await studio.locator('input[type=file]').last().setInputFiles({name:'stress.km-scene.json',mimeType:'application/json',buffer:pack});
  await page.waitForFunction(()=>document.querySelectorAll('.ks-studio .ks-solid canvas').length===18);
  await page.waitForFunction(()=>{
    const canvases=[...document.querySelectorAll('.ks-studio .ks-solid canvas')];
    return canvases.length===18 && canvases.every(c=>{
      const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      return d.some((v,i)=>i%4===3&&v>0);
    });
  },{},{timeout:90000});
  const after=await page.evaluate(()=>({...qaGpu}));
  assert.equal(after.contexts,baseline.contexts,'shared renderer must not create additional GPU contexts with 18 solids');
  assert.equal(after.losses,baseline.losses,'no lost contexts with 18 solids');
  assert.equal(await studio.locator('.ks-layer').count(),38);
  await studio.locator('.ks-canvas').screenshot({path:join(root,'studio-engine-stress.png')});
  const dl=page.waitForEvent('download');await studio.getByRole('button',{name:'Экспорт сцены',exact:true}).click();
  const d=await dl;const file=join(workspacePath,'export.km-scene.json');await d.saveAs(file);
  const exported=JSON.parse(readFileSync(file,'utf8')).scene;
  assert.deepEqual(exported.layers.map(l=>l.id),layers.map(l=>l.id));
  const saving=page.waitForResponse(r=>r.url().endsWith('/api/visual-config')&&r.request().method()==='POST');
  await studio.locator('.ks-apply').click();
  const saved=(await (await saving).json()).config.scene;
  assert.equal(saved.layers.length,38);
  await studio.waitFor({state:'hidden'});
  await page.waitForTimeout(1200);
  assert.ok((await page.evaluate(()=>qaGpu.losses))>after.losses,'idle renderer releases its GPU context');
  await page.reload();await input.waitFor();await input.fill('/studio');await input.press('Enter');
  await studio.waitFor();await page.waitForFunction(()=>document.querySelectorAll('.ks-studio .ks-layer').length===38);
  assert.deepEqual(errors,[]);
  console.log('Studio stress: 18 visible rendered 3D surfaces / 1 shared context, 38 preserved layers, export/save/reload, GPU cleanup passed');
}finally{
  await browser?.close();await api.stop();
  if(resolve(workspacePath).startsWith(resolve(root)+'\\'))rmSync(workspacePath,{recursive:true,force:true});
}

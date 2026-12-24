import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildBanner } from '../src/cli/banner.js';
import { cleanText, clipLine, displayWidth, dockWriter, inputViewport, layoutLog } from '../src/cli/terminalLayout.js';

const root = fileURLToPath(new URL('..',import.meta.url));
const cli = path.join(root,'src','cli','index.js');
const fakeEnv = dir=>({...process.env,HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,TEMP:dir,TMP:dir,NO_COLOR:'1',KILLERMAX_COLOR:'0',KILLERMAX_TRUST_PROJECT_PLUGINS:'0'});

test('terminal cell width is grapheme-aware and conservative for multi-glyph emoji',()=>{
  assert.equal(displayWidth('А漢e\u0301'),process.platform==='win32'?5:4);
  assert.equal(displayWidth('👩‍💻'),process.platform==='win32'?5:4);
  assert.equal(displayWidth('\x1b[31mred\x1b[0m'),3);
  assert.equal(clipLine('漢字e\u0301',4,{color:false}),'漢…');
  assert.equal(clipLine('hello',1,{color:false}),'…');
});

test('untrusted controls cannot move cursor or escape the log; color is optional',()=>{
  const text='a\x1b[2J\x1b]0;title\x07\x07b\x1b[31mc\x1b[0m';
  assert.equal(cleanText(text),'abc');
  assert.equal(cleanText(text,true),'ab\x1b[31mc\x1b[0m');
  assert.equal(clipLine('a\nb\tcd',8,{color:false}),'a b    …');
});

test('narrow banner fits without wrapping, retains brand and labels',()=>{
  for (const cols of [20,39,79,120]) {
    const banner=buildBanner({roles:{lead:{tool:'agy',model:'漢'.repeat(100)},coder:{tool:'opencode',model:'x'.repeat(100)}}},'C:/'+ 'long/'.repeat(40),{cols,color:true});
    assert.ok(banner.includes('\x1b[38;2;225;29;72m'));
    assert.match(banner,/KillerMax CLI/);
    for(const line of banner.split('\n')) assert.ok(displayWidth(line)<=cols, [cols,line]);
  }
});

test('long multiline and wide output tracks rows and columns across chunks',()=>{
  const first=layoutLog('abc漢',4,0,false);
  assert.deepEqual(first,{text:'abc\r\n漢',rows:1,column:2});
  const second=layoutLog('字x\nnext',4,first.column,false);
  assert.deepEqual(second,{text:'字\r\nx\r\nnext',rows:2,column:4});
});

test('long Unicode prompt keeps cursor visible without mutating draft',()=>{
  const draft='начало '+ '漢字👩‍💻e\u0301'.repeat(100) +' конец';
  for(const cursor of [0,6,40,draft.length-5,draft.length]) {
    const view=inputViewport('> ',draft,cursor,28);
    assert.ok(displayWidth(view.text)<=28);
    assert.ok(view.cursorCol>0 && view.cursorCol<=29);
    if(cursor===draft.length) assert.match(view.text,/конец$/);
  }
  assert.ok(draft.startsWith('начало'));
});

test('dock writes never wrap or address a row outside the screen',()=>{
  const writes=[];
  const stream={isTTY:false,write:value=>writes.push(value)};
  const write=dockWriter(6,12,stream);
  write('\x1b[4;1H\x1b[2K'+'漢'.repeat(20));
  write('\x1b[9;1H\x1b[2Kbad');
  assert.equal(writes.length,1);
  assert.ok(displayWidth(writes[0])<=12);
  assert.match(writes[0],/^\x1b\[4;1H/);
});

test('actual CLI entry point supports piped help, errors, and clear with no escapes',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kil-terminal-'));
  try {
    const result=spawnSync(process.execPath,[cli],{cwd:dir,env:fakeEnv(dir),input:'/help\n/unknown\n/clear\n/exit\n',encoding:'utf8',timeout:15000});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/\/checkpoint/);
    assert.match(result.stdout,/unknown command/);
    assert.ok(!result.stdout.includes('\x1b'));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('TTY resize preserves complete draft and restores prompt at the new viewport row',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kil-resize-'));
  const script=`
    const {startRepl}=await import(${JSON.stringify(new URL('../src/cli/repl.js',import.meta.url).href)});
    const {default:config}=await import(${JSON.stringify(new URL('../src/config.js',import.meta.url).href)});
    const {default:registry}=await import(${JSON.stringify(new URL('../src/adapters/registry.js',import.meta.url).href)});
    Object.defineProperties(process.stdout,{isTTY:{ value:true },columns:{ value:80,writable:true },rows:{value:24,writable:true}});
    const rl=startRepl({config,registry,workspacePath:process.cwd()});
    const draft='длинный '+ '漢字👩‍💻e\\u0301'.repeat(40);
    rl.line=draft; rl.cursor=draft.length; rl._refreshLine?.();
    process.stdout.write('@@RESIZE@@');
    process.stdout.columns=32; process.stdout.rows=10; process.stdout.emit('resize');
    setTimeout(()=>{
      process.stdout.write('@@RESULT@@'+JSON.stringify({preserved:rl.line===draft,cursor:rl.cursor===draft.length})+'\\n');
      rl.close();
    },180);
  `;
  try {
    const child=spawn(process.execPath,['--input-type=module','-e',script],{cwd:dir,env:fakeEnv(dir),stdio:['pipe','pipe','pipe']});
    let stdout='',stderr='';
    child.stdout.on('data',d=>stdout+=d);
    child.stderr.on('data',d=>stderr+=d);
    const status=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{child.kill();reject(new Error('TTY timeout'));},15000);child.on('error',reject);child.on('close',code=>{clearTimeout(timeout);resolve(code)});});
    assert.equal(status,0,stderr);
    const resized=stdout.split('@@RESIZE@@')[1];
    assert.match(resized,/@@RESULT@@\{"preserved":true,"cursor":true\}/);
    assert.match(resized,/\x1b\[8;1H\x1b\[2K/);
    const positions=[...resized.matchAll(/\x1b\[(\d+);(\d+)H/g)];
    assert.ok(positions.length>0);
    assert.ok(positions.every(([,row,col])=>+row>=1&&+row<=10&&+col>=1&&+col<=32));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});


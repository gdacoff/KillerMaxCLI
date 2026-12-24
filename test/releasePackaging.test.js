import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readBuildId} from '../scripts/desktop-runtime.js';

test('desktop runtime fingerprint detects backend-only, asset-only, and launcher changes, not private workspace state or excluded patcher',t=>{
 const root=fs.mkdtempSync(path.join(tmpdir(),'km-fingerprint-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const put=(name,data)=>{const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);};
 put('package.json','{}');put('desktop/dist/index.html','bundle');put('desktop/dist/assets/chunk.js','one');
 put('src/server/taskRunner.js','one');put('src/config.js','one');put('src/patcher/legacy.js','one');put('scripts/desktop-host.js','one');
 const a=readBuildId(root);
 put('.killermax/session.json','private');put('src/patcher/legacy.js','two');put('src/config.js.bak','ignore');assert.equal(readBuildId(root),a);
 put('src/server/taskRunner.js','two');const b=readBuildId(root);assert.notEqual(b,a);
 put('desktop/dist/assets/chunk.js','two');const c=readBuildId(root);assert.notEqual(c,b);
 put('scripts/desktop-host.js','two');assert.notEqual(readBuildId(root),c);
});
test('npm Desktop bin validates args and shows help/version without launching a server',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 assert.equal(pkg.bin['kil-desktop'],'scripts/desktop-cli.js');
 assert.equal(pkg.bin['killermax-desktop'],'scripts/desktop-cli.js');
 const command=path.join(root,pkg.bin['kil-desktop']);
 assert.match(fs.readFileSync(command,'utf8'),/^#!\/usr\/bin\/env node/);
 const run=(...argv)=>spawnSync(process.execPath,[command,...argv],{cwd:root,encoding:'utf8'});
 const help=run('--help');assert.equal(help.status,0);assert.match(help.stdout,/kil-desktop \[project-folder\]/);
 const version=run('--version');assert.equal(version.status,0);assert.equal(version.stdout.trim(),pkg.version);
 const invalid=run('--unknown');assert.equal(invalid.status,2);assert.match(invalid.stderr,/Usage:/);
});

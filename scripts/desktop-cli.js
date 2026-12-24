#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs';
import { startPersistentDesktop } from './desktop-launcher.js';

const argv=process.argv.slice(2);
const help='Usage: kil-desktop [project-folder]\n' +
  'Opens KillerMax Desktop for the current directory or the specified project.\n' +
  '  -h, --help      Show this help without opening Desktop.\n' +
  '  -v, --version   Show the installed version.';

if(argv.length===1&&['-h','--help'].includes(argv[0])){
  console.log(help);
}else if(argv.length===1&&['-v','--version'].includes(argv[0])){
  console.log(JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8')).version);
}else if(argv.length>1||argv.some(arg=>arg.startsWith('-'))){
  console.error(help);
  process.exitCode=2;
}else{
  try {
    const workspace=path.resolve(argv[0]||process.cwd());
    const info=await startPersistentDesktop(workspace);
    console.log('KillerMax Desktop: '+info.url);
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}

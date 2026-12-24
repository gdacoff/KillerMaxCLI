import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ApiServer } from '../src/server/apiServer.js';
import {readBuildId} from './desktop-runtime.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export function findBrowserPath() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : null,
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Register only the production bundle. Project files and Vite's development
// endpoints are never served from a Desktop window.
export function desktopFiles(root = path.join(ROOT_DIR, 'desktop', 'dist')) {
  const bundle = new Map();
  const add = (pathname, file, type) => {
    bundle.set(pathname, {file:path.join(root, file), type});
  };
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    throw new Error('Нет сборки Desktop. Выполни npm run build в папке KillerMaxCLI.');
  }
  add('/', 'index.html', 'text/html; charset=utf-8');
  const types = {'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2'};
  for (const item of fs.readdirSync(path.join(root, 'assets'), {withFileTypes:true})) {
    const type = types[path.extname(item.name)];
    if (item.isFile() && type) add('/assets/' + item.name, 'assets/' + item.name, type);
  }
  return bundle;
}

export async function launchDesktop({ workspacePath = process.cwd(), port = 1420, open = true, ...options } = {}) {
  const root = path.resolve(workspacePath);
  if (!fs.statSync(root).isDirectory()) throw new Error('Выбери папку проекта.');
  const server = new ApiServer({...options, workspacePath:root, port, desktop:desktopFiles(),buildId:readBuildId()});
  try { await server.start(); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    server.port = 0;
    await server.start();
  }
  process.stdout.write('KillerMax Desktop · ' + root + '\n' + server.url + '\nCtrl+C — остановить сервер\n');
  if(open)openDesktopWindow(server.url);
  return server;
}

export function openDesktopWindow(url){
  const browser=findBrowserPath();
  if(!browser)return false;
  const child=spawn(browser,['--app='+url,'--window-size=1440,900'],{detached:true,stdio:'ignore'});
  child.once('error',()=>process.stderr.write('Open in browser: '+url+'\n'));
  child.unref();return true;
}

if (process.argv[1] && __filename === path.resolve(process.argv[1])) {
  const managed=process.env.KM_DESKTOP_MANAGED==='1';
  const port=managed?Number(process.env.KM_DESKTOP_PORT||1420):1420;
  launchDesktop({workspacePath:process.argv[2] || ROOT_DIR,port,open:!managed}).then(server => {
    if(managed)server.restartWorker=()=>server.stop().finally(()=>{if(process.connected)process.disconnect();});
    if(managed&&process.send)process.send({type:'ready',url:server.url,port:server.port});
    const stop = () => server.stop().catch(error => { console.error(error.message); process.exitCode = 1; });
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    if(managed)process.once('disconnect',stop);
  }).catch(error => {
    process.stderr.write('Не удалось открыть Desktop. ' + error.message + '\n');
    process.exitCode = 1;
  });
}

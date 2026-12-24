import {api} from '../api.js';
import {inspectGLB,normalizeScene} from './scene.js';

const formats={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',glb:'model/gltf-binary'};
const limit=16*1024*1024;
export const MAX_PACK_ASSETS=96*1024*1024;
const maxPackBytes=132*1024*1024;
function asData(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
async function inspect(file,ext) {
  if(!Object.hasOwn(formats,ext)) throw Error('Выбери GLB, PNG, JPG, WebP или GIF.');
  if(!file.size || file.size>limit) throw Error('Размер файла должен быть до 16 МБ.');
  if(ext==='glb') {
    inspectGLB(await file.arrayBuffer());
  } else {
    const bitmap=await createImageBitmap(file);
    const pixels=bitmap.width*bitmap.height;
    bitmap.close();
    if(pixels>24000000) throw Error('Уменьши изображение до 24 мегапикселей.');
  }
}
async function store(file,ext) {
  const {url}=await api('assets/upload',{category:'scenes',filename:crypto.randomUUID()+'.'+ext,dataUrl:await asData(file)});
  return url;
}
export async function upload(file) {
  const ext=file.name.split('.').pop().toLowerCase();
  await inspect(file,ext);
  return {src:await store(file,ext),type:ext==='glb'?'model':'image',name:file.name.slice(0,42)};
}

export async function exportScene(value) {
  const scene=normalizeScene(value);
  let size=0;
  const assets={};
  for (const {src} of scene.layers) {
    if (!src || assets[src]) continue;
    const res=await fetch(src);
    if (!res.ok) throw Error('Не удалось прочитать файл слоя.');
    const blob=await res.blob();
    size+=blob.size;
    if(size>MAX_PACK_ASSETS) throw Error('Для переноса размер всех файлов должен быть до 96 МБ.');
    assets[src]=await asData(blob);
  }
  const link=document.createElement('a');
  const content=JSON.stringify({format:'killermax-scene',scene,assets});
  link.href=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  link.download=(scene.name.replace(/[^\wа-яё-]/ig,'_')||'scene')+'.km-scene.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}

export async function importScene(file) {
  if(file.size>maxPackBytes) throw Error('Файл сцены слишком большой.');
  const pack=JSON.parse(await file.text());
  if(pack.format!=='killermax-scene') throw Error('Нужен файл .km-scene.json.');
  const scene=normalizeScene(pack.scene);
  const items=new Map();
  let total=0;
  for(const {src} of scene.layers) {
    if(!src || items.has(src)) continue;
    const data=pack.assets?.[src],ext=src.split('.').pop().toLowerCase();
    const prefix='data:'+formats[ext]+';base64,';
    if(typeof data!=='string' || !data.startsWith(prefix)) throw Error('Повреждены данные слоя.');
    const binary=atob(data.slice(prefix.length));
    total+=binary.length;
    if(total>MAX_PACK_ASSETS) throw Error('Слишком много вложений.');
    const buf=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)buf[i]=binary.charCodeAt(i);
    const blob=new Blob([buf],{type:formats[ext]});
    await inspect(blob,ext);
    items.set(src,{blob,ext});
  }
  for(const item of items.values())item.url=await store(item.blob,item.ext);
  for(const l of scene.layers) if(l.src)l.src=items.get(l.src).url;
  return scene;
}


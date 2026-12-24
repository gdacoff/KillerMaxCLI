import { builtInName } from '../english.js';
export const types = {
  cube:'Куб', sphere:'Сфера', cylinder:'Цилиндр', torus:'Тор',
  ribbon:'Лента', orbit:'Орбиты', prism:'Кристалл', bloom:'Розетка', stars:'Искры',
  rings:'Волны', text:'Надпись', halo:'Свечение', model:'Модель GLB', image:'Изображение', sprite:'Спрайт',
};
export const solid = kind => ['ribbon','prism','model','cube','sphere','cylinder','torus'].includes(kind);
export const fileLayer = kind => ['model','image','sprite'].includes(kind);
export const cap = (v, min=0, max=100) => Math.min(max,Math.max(min,v));
const color = (v,fallback) => typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
const options = (v,choices) => choices.includes(v)?v:choices[0];
const value = (v,def,min,max) => Number.isFinite(v)?cap(v,min,max):def;
export const freshId = () => crypto.randomUUID();

export function layer(kind, custom={}) {
  if (!Object.hasOwn(types,kind)) throw new Error('Неизвестный вид слоя');
  const spec = {id:freshId(),kind,name:types[kind],visible:true,locked:false,
    x:50,y:50,size:80,stretchX:100,stretchY:100,angle:0,alpha:100,color:'#fb7659',light:'#ffddbb',metal:82,rough:22,
    pitch:18,yaw:-20,intensity:95,wire:false,speed:solid(kind)?12:0,motion:'spin',mix:'normal',clip:0,
    count:18,thickness:50,text:'KillerMax',weight:750,cols:1,rows:1,fps:8,original:kind==='model'};
  if (kind==='text') Object.assign(spec,{color:'#fff1df',size:64});
  if (kind==='stars') Object.assign(spec,{color:'#ffe5c1',count:35,size:95});
  if (kind==='halo') Object.assign(spec,{size:100,alpha:55});
  if (kind==='orbit') Object.assign(spec,{count:3,angle:-24,color:'#ebba96',size:96,speed:3});
  if (kind==='sprite') Object.assign(spec,{cols:4});
  return {...spec,...custom};
}

export const presets = [
  {name:'Гранат',bg:'#1d0a11',tint:'#ff675d',make:()=>[
    layer('halo',{color:'#aa183d',size:112,alpha:74}),
    layer('orbit',{angle:-32,alpha:74}),
    layer('ribbon',{name:'Алый шёлк',color:'#f6424f',light:'#ffd0a1',size:83,angle:-16,rough:18}),
    layer('stars',{count:25,alpha:85}),
  ]},
  {name:'Лёд',bg:'#081927',tint:'#70cafa',make:()=>[
    layer('halo',{color:'#2266b0',size:116}),
    layer('rings',{color:'#539ad2',angle:22,count:13,alpha:40}),
    layer('prism',{name:'Аквамарин',color:'#66d9ff',light:'#bd94ff',metal:69,rough:10,speed:14,angle:25}),
    layer('stars',{color:'#def9ff',count:33}),
  ]},
  {name:'Эфир',bg:'#1d1233',tint:'#cf91ff',make:()=>[
    layer('halo',{color:'#7638e7',alpha:75}),
    layer('bloom',{name:'Шелкография',color:'#e4caff',count:48,angle:15,speed:3}),
    layer('orbit',{alpha:72,color:'#ffa38c',count:2,speed:-9}),
    layer('stars',{count:19}),
  ]},
  {name:'Янтарь',bg:'#22130c',tint:'#e7ad52',make:()=>[
    layer('halo',{color:'#b9650c'}),
    layer('ribbon',{color:'#ffb34e',name:'Золото',pitch:65,angle:-28,thickness:75,metal:94,speed:-14}),
    layer('rings',{color:'#ffefaa',angle:70,count:7,size:108,alpha:40}),
  ]},
];
export function preset(i=0, lang="ru") {
  const p=presets[i];
  return {version:1,name:builtInName(p.name,lang),bg:p.bg,placement:'welcome',layers:p.make().map(l=>({...l,name:builtInName(l.name,lang)})),dim:34,animate:true};
}
export const MAX_SCENE_LAYERS=256;
export const sceneLimits = Object.freeze({x:[-500,600],y:[-500,600],size:[1,1000],stretchX:[10,500],stretchY:[10,500],angle:[-360,360],alpha:[0,100],pitch:[-180,180],
  yaw:[-360,360],intensity:[0,200],metal:[0,100],rough:[0,100],speed:[-360,360],count:[1,300],
  thickness:[1,100],weight:[100,900],cols:[1,64],rows:[1,64],fps:[1,60],clip:[0,1023]});
export function fits(layers) {
  return Array.isArray(layers) && layers.length<=MAX_SCENE_LAYERS;
}
export function localAsset(path) {
  return typeof path==='string' && /^\/api\/assets\/file\/scenes\/[a-z0-9_-]+\.(png|jpe?g|webp|gif|glb)$/i.test(path);
}
export function normalizeScene(input) {
  if (!input || input.version!==1 || !Array.isArray(input.layers) || !fits(input.layers)) {
    throw new Error('Нужна сцена KillerMax версии 1, не более '+MAX_SCENE_LAYERS+' слоёв в одном документе.');
  }
  const seen=new Set();
  const layers = input.layers.map(item=>{
    if (!item || typeof item!=='object') throw new Error('Некорректный слой');
    const clean = layer(item.kind);
    if (typeof item.id==='string' && /^[a-z0-9_-]{1,80}$/i.test(item.id) && !seen.has(item.id)) clean.id=item.id;
    seen.add(clean.id);
    for (const [k,[min,max]] of Object.entries(sceneLimits)) clean[k]=Math.round(value(item[k],clean[k],min,max));
    for (const k of ['visible','locked','wire','original']) if (typeof item[k]==='boolean') clean[k]=item[k];
    clean.name=String(item.name||clean.name).slice(0,42);
    clean.text=String(item.text??clean.text).slice(0,300);
    clean.color=color(item.color,clean.color);
    clean.light=color(item.light,clean.light);
    clean.mix=options(item.mix,['normal','screen','multiply','overlay','difference']);
    clean.motion=options(item.motion,['spin','float','pulse']);
    if (fileLayer(item.kind)) {
      if (!localAsset(item.src) || (item.kind==='model')!==/\.glb$/i.test(item.src)) throw new Error('Файл слоя не найден в библиотеке проекта');
      clean.src=item.src;
    }
    return clean;
  });
  return {version:1,name:String(input.name||'Моя сцена').slice(0,50),bg:color(input.bg,'#1d0a11'),
    placement:options(input.placement,['welcome','wall','corner','off']),layers,
    dim:value(input.dim,34,0,100),animate:input.animate!==false};
}

// This project supports self-contained glTF 2.0 models only. Inspect the JSON
// before passing bytes to Three so import cannot trigger network requests.
export function inspectGLB(buffer) {
  if (buffer.byteLength<24 || buffer.byteLength>16*1024*1024) throw Error('Размер GLB должен быть до 16 МБ.');
  const view=new DataView(buffer);
  const u32=n=>view.getUint32(n,true);
  if (u32(0)!==0x46546c67 || u32(4)!==2 || u32(8)!==buffer.byteLength ||
      u32(16)!==0x4e4f534a || u32(12)>buffer.byteLength-20) throw Error('Нужен корректный GLB версии 2.');
  const data=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,u32(12))));
  if ([...(data.buffers||[]), ...(data.images||[])].some(item=>item.uri!==undefined)) {
    throw Error('Включи текстуры и буферы в сам GLB. Внешние ссылки не загружаются.');
  }
  if (!data.meshes?.length || !data.scenes?.length) throw Error('В GLB нет модели для показа.');
  if (data.nodes?.length>2500 || data.accessors?.some(a=>a.count>2500000)) throw Error('Упрости модель для просмотра.');
  return data;
}


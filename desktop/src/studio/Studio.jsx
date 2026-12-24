import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Box,Blend,CircleDot,Orbit,Type,Image as ImageIcon,Grid2X2,BoxSelect,Sparkles,LoaderCircle,FileUp,Download,ChevronUp,ChevronDown,Copy,Trash2,Eye,EyeOff,Lock,LockOpen,Check,Plus,X,Play,Pause,Undo2,Redo2,Layers3,Focus,Compass,SunMedium,SlidersHorizontal,Shapes,SwatchBook,RotateCcw,Move,Diamond,Minus,Activity,Scan,ChevronLeft,MousePointer2,Hand,Rotate3D,Maximize2,HelpCircle,GripVertical,Save,Search,AlignCenter,AlignVerticalJustifyCenter,Circle,Cylinder,Donut} from 'lucide-react';
import {api} from '../api';
import { builtInName } from '../english.js';
import {layer,types,solid,fileLayer,cap,presets,preset,normalizeScene,fits,localAsset,freshId,sceneLimits,MAX_SCENE_LAYERS} from './scene';
import {exportScene,importScene,upload} from './assets';
import {Stage,useMotion} from './Stage';
import './studio.css';

const glyph={ribbon:Blend,prism:Diamond,model:Box,cube:Box,sphere:Circle,cylinder:Cylinder,torus:Donut,bloom:SwatchBook,orbit:Orbit,rings:CircleDot,stars:Sparkles,text:Type,image:ImageIcon,sprite:Grid2X2,halo:SunMedium};
const placements={welcome:'На главной',wall:'Фон чата',corner:'В углу',off:'Скрыть'};
const placementHelp={welcome:'Сцена на экране нового диалога.',wall:'Сцена за перепиской.',corner:'Сцена в углу окна.',off:'Сохранить, но не показывать.'};
const groups=[{title:'3D-объекты',items:[['cube','Куб'],['sphere','Шар'],['cylinder','Цилиндр'],['torus','Тор'],['prism','Кристалл'],['ribbon','Лента']]},{title:'2D-графика и эффекты',items:[['text','Текст'],['stars','Искры'],['orbit','Орбиты'],['rings','Кольца'],['bloom','Розетка'],['halo','Свечение']]}];
const modes=[['select','Выбор',MousePointer2,'Щёлкните по видимой фигуре и перетащите её. Ctrl — выбрать несколько.'],['move','Перемещение',Move,'Перетащите выделенные слои в любое место.'],['scale','Размер',Maximize2,'Потяните от центра объекта или за угол рамки.'],['rotate','Поворот',Rotate3D,'Перетаскивайте мышь для поворота 2D или вращения 3D.'],['pan','Рука',Hand,'Перемещайте холст, не меняя объекты. Колесо — масштаб.']];
const lim=(key,n)=>cap(Math.round(n),...(sceneLimits[key]||[0,100]));
const topEditable=doc=>[...doc.layers].reverse().find(p=>solid(p.kind)&&p.visible&&!p.locked)?.id||[...doc.layers].reverse().find(p=>p.visible&&!p.locked)?.id||doc.layers.at(-1)?.id;
function Icon({kind,...other}){const Glyph=glyph[kind]||Shapes;return <Glyph size={17} {...other}/>;}
function Tool({label,children,active=false,...other}){return <button type="button" className={'ks-tool'+(active?' active':'')} title={label} aria-label={label} {...other}>{children}</button>;}
function Radio({value,choices,set}){return <div className="ks-radio">{Object.entries(choices).map(([v,label])=><button type="button" aria-pressed={v===value} onClick={()=>set(v)} key={v}>{label}</button>)}</div>;}
function NumberBox({label,value,min,max,onChange,unit=''}){
 const [draft,setDraft]=useState(String(value));const editing=useRef(false);
 useEffect(()=>{if(!editing.current)setDraft(String(value));},[value]);
 const commit=()=>{editing.current=false;const n=draft.trim()===''?value:Number(draft);const next=Number.isFinite(n)?cap(Math.round(n),min,max):value;setDraft(String(next));if(next!==value)onChange(next);};
 return <span className="ks-number-wrap"><input type="number" aria-label={label} min={min} max={max} value={draft} onFocus={e=>{editing.current=true;e.target.select();}} onChange={e=>setDraft(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape'){editing.current=false;setDraft(String(value));e.stopPropagation();}}}/>{unit&&<span>{unit}</span>}</span>;
}
function Range({label,k,min,max,unit='',value,change,softMin,softMax}){
 const bounds=sceneLimits[k]||[0,100];min??=bounds[0];max??=bounds[1];
 const v=value[k]??0,lo=Math.min(v,softMin??min),hi=Math.max(v,softMax??max);
 return <div className="ks-range"><span>{label}</span><input type="range" min={lo} max={hi} value={v} aria-label={label} onChange={e=>change({[k]:lim(k,Number(e.target.value))},k)} style={{'--done':(v-lo)/Math.max(1,hi-lo)*100+'%'}}/><NumberBox label={label+' (число)'} value={v} min={min} max={max} unit={unit} onChange={n=>change({[k]:n},k)}/></div>;
}
function Color({label,value,onChange}){return <label className="ks-color"><span>{label}</span><code>{String(value).toUpperCase()}</code><input aria-label={label} type="color" value={value} onChange={e=>onChange(e.target.value)}/></label>;}
function Inspector({item:p,change,info,advanced,setAdvanced}){
 const mesh=solid(p.kind),model=p.kind==='model',file=fileLayer(p.kind);
 const slider=(k,label,unit='',range={})=><Range {...{k,label,unit,value:p,change,...range}}/>;
 const patch=(key,v)=>change({[key]:v},key);
 return <>
  <div className="ks-inspector-name"><span className="ks-tile" style={{color:p.color}}><Icon kind={p.kind}/></span><div><small>{mesh?'3D-объект':'2D-слой'} · {types[p.kind]}</small><input aria-label="Название слоя" value={p.name} maxLength={42} onChange={e=>patch('name',e.target.value)}/></div></div>
  {info?.error&&<p className="ks-warning" role="alert">{info.error}</p>}
  {p.locked&&<button type="button" className="ks-wide" onClick={()=>change({locked:false})}><LockOpen size={15}/>Разблокировать слой</button>}
  {!p.visible&&<button type="button" className="ks-wide" onClick={()=>change({visible:true})}><Eye size={15}/>Показать слой</button>}
  <Radio value={advanced?'all':'basic'} choices={{basic:'Основное',all:'Все параметры'}} set={mode=>setAdvanced(mode==='all')}/>
  <fieldset disabled={p.locked}>
   {p.kind==='text'&&<div className="ks-block"><label>Текст<textarea rows={3} maxLength={300} aria-label="Текст" value={p.text} onChange={e=>patch('text',e.target.value)}/></label>{slider('weight','Толщина букв')}</div>}
   {file&&!model&&<div className="ks-block"><Radio value={p.kind} choices={{image:'Картинка',sprite:'Спрайт-лист'}} set={kind=>change({kind})}/>{p.kind==='sprite'&&<>{slider('cols','Столбцы')}{slider('rows','Строки')}{slider('fps','Кадров/сек')}</>}</div>}
   <div className="ks-block"><h4><Move/>Положение и размер<button type="button" className="ks-sub" title="По центру" onClick={()=>change({x:50,y:50})}><Focus size={16}/>Центр</button></h4>
    <p>0% — край сцены, 50% — центр. Координаты могут выходить за края холста.</p>
    <div className="ks-coords">{['x','y'].map(k=><label key={k}>{k.toUpperCase()}<NumberBox label={'Координата '+k} value={p[k]} min={sceneLimits[k][0]} max={sceneLimits[k][1]} unit="%" onChange={v=>patch(k,v)}/></label>)}</div>
    {slider('size','Масштаб','%',{softMin:1,softMax:200})}{slider('angle','Поворот плоскости','°',{softMin:-180,softMax:180})}
    {mesh&&<>{slider('pitch','Наклон 3D','°')}{slider('yaw','Разворот 3D','°',{softMin:-180,softMax:180})}</>}
    {advanced&&<>{slider('stretchX','Ширина','%',{softMin:10,softMax:200})}{slider('stretchY','Высота','%',{softMin:10,softMax:200})}<button type="button" className="ks-wide" onClick={()=>change({stretchX:100,stretchY:100})}>Вернуть пропорции</button></>}
   </div>
   <div className="ks-block"><h4><SwatchBook/>{mesh?'Цвет и материал':'Цвет и прозрачность'}</h4>
    {model&&<Radio value={p.original?'file':'custom'} choices={{file:'Цвета модели',custom:'Свои цвета'}} set={v=>change({original:v==='file'})}/>}
    {(!file||(model&&!p.original))&&<Color label="Цвет" value={p.color} onChange={v=>patch('color',v)}/>}
    {mesh&&<><Color label="Цвет света" value={p.light} onChange={v=>patch('light',v)}/>{slider('intensity','Яркость','%')}{(!model||!p.original)&&<>{slider('metal','Металличность','%')}{slider('rough','Матовость','%')}{advanced&&<label className="ks-check">Каркас<input type="checkbox" checked={p.wire} onChange={e=>change({wire:e.target.checked})}/></label>}</>}</>}
    {['bloom','orbit','rings','stars'].includes(p.kind)&&slider('count','Количество','',{softMax:80})}
    {['ribbon','bloom','orbit','rings','stars'].includes(p.kind)&&slider('thickness','Толщина')}
    {slider('alpha','Непрозрачность','%')}
    {advanced&&<label className="ks-choice">Наложение<select value={p.mix} onChange={e=>change({mix:e.target.value})}><option value="normal">Обычное</option><option value="screen">Осветление</option><option value="multiply">Затемнение</option><option value="overlay">Перекрытие</option><option value="difference">Разница</option></select></label>}
   </div>
   <div className="ks-block"><h4><Activity/>Анимация</h4><p>Ноль — неподвижный слой, минус — обратное направление.</p>
    {info?.clips?.length>0&&<label className="ks-choice">Клип из модели<select value={p.clip} onChange={e=>change({clip:+e.target.value})}>{info.clips.map((clip,i)=><option value={i} key={i}>{clip}</option>)}</select></label>}
    <Radio choices={{spin:'Вращение',float:'Парение',pulse:'Пульсация'}} value={p.motion} set={motion=>change({motion})}/>{slider('speed','Скорость','',{softMin:-60,softMax:60})}
   </div>
  </fieldset>
 </>;
}
export default function Studio({initial,close,apply,save,lang="ru"}){
 const [doc,setDoc]=useState(()=>normalizeScene(initial||preset(0,lang)));
 const [selectedIds,setSelectedIds]=useState(()=>{const id=topEditable(doc);return id?[id]:[];});
 const selected=selectedIds.at(-1);
 const [tab,setTab]=useState('layers'),[mobile,mobileTab]=useState('layers'),[search,setSearch]=useState('');
 const [zoom,setZoom]=useState(100),[pan,setPan]=useState({x:0,y:0}),[grid,setGrid]=useState(false),[outline,setOutline]=useState(true),[snap,setSnap]=useState(false);
 const [mode,setMode]=useState('select'),[space,setSpace]=useState(false),[advanced,setAdvanced]=useState(false),[templates,setTemplates]=useState(false),[help,setHelp]=useState(false);
 const [info,updateInfo]=useState({}),[assets,setAssets]=useState([]),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [working,setWorking]=useState(false),[dropTarget,setDropTarget]=useState(''),[addStay,setAddStay]=useState(false);
 const motion=useMotion();const [playing,setPlaying]=useState(doc.animate&&motion);
 const past=useRef([]),future=useRef([]),last=useRef({}),input=useRef(),sceneInput=useRef(),panel=useRef(),canvas=useRef(),panDrag=useRef(null),current=useRef(doc),saved=useRef(doc);
 const dirty=doc!==saved.current;
 const index=doc.layers.findIndex(l=>l.id===selected),item=doc.layers[index],chosen=doc.layers.filter(l=>selectedIds.includes(l.id)),editableChosen=chosen.filter(l=>!l.locked);
 const selectedCount=chosen.length,solidCount=doc.layers.filter(l=>solid(l.kind)).length;
 function commit(next,key=''){
  if(!fits(next.layers)){setError('Слишком большой документ. Можно хранить до '+MAX_SCENE_LAYERS+' слоёв в одной сцене; отдельного лимита 3D нет.');return false;}
  if(next===current.current)return false;
  if(!key||key!==last.current.key||performance.now()-last.current.time>400){past.current.push(current.current);if(past.current.length>100)past.current.shift();}
  last.current={key,time:performance.now()};future.current=[];current.current=next;setDoc(next);setError('');return true;
 }
 function change(patch,key){return commit({...current.current,...patch},key);}
 function modify(id,patch,key,meta={}){
  const base=current.current.layers.find(l=>l.id===id);if(!base)return;
  const ids=meta.group&&selectedIds.includes(id)?selectedIds:[id];
  const layers=current.current.layers.map(l=>{
   if(l.id===id)return {...l,...patch};
   if(!ids.includes(l.id)||l.locked)return l;
   const next={};if('x' in patch)next.x=lim('x',l.x+patch.x-base.x);if('y'in patch)next.y=lim('y',l.y+patch.y-base.y);
   return {...l,...next};
  });
  change({layers},key?id+key:'');
 }
 function select(id,meta={}){
  if(!id){setSelectedIds([]);return;}
  if(meta.toggle)setSelectedIds(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);
  else if(meta.preserve)setSelectedIds(prev=>[...prev.filter(x=>x!==id),id]);
  else setSelectedIds([id]);
  setOutline(true);
 }
 function focus(id,meta={}){select(id,meta);if(id)mobileTab('inspect');}
 function travel(back){
  const source=back?past.current:future.current;if(!source.length)return;
  const dest=back?future.current:past.current;dest.push(current.current);
  const next=source.pop();const wasEmpty=!current.current.layers.length;last.current={};current.current=next;setDoc(next);if(!next.layers.length)setTab("add");else if(wasEmpty)setTab("layers");
  setSelectedIds(prev=>{const keep=prev.filter(id=>next.layers.some(l=>l.id===id));return keep.length?keep:topEditable(next)?[topEditable(next)]:[];});
 }
 function addMany(layers,{keep=addStay}={}){
  if(!layers.length)return;
  if(commit({...current.current,layers:[...current.current.layers,...layers]})){
   setSelectedIds(layers.map(l=>l.id));setOutline(true);setMode('select');if(!keep)setTab('layers');mobileTab('inspect');setNotice(layers.length>1?'Добавлено объектов: '+layers.length:'Добавлен объект «'+layers[0].name+'»');
  }
 }
 function addKind(kind,point){
  const existing=current.current.layers;
  const candidates=[{x:50,y:50}];for(const radius of [18,32,43])for(let i=0;i<8;i++){const t=i*Math.PI/4;candidates.push({x:Math.round(50+radius*Math.cos(t)),y:Math.round(50+radius*Math.sin(t))});}
  const distance=q=>existing.length?Math.min(...existing.filter(l=>l.visible).map(l=>Math.hypot(l.x-q.x,l.y-q.y))):Infinity;
  const placement=point||candidates.sort((a,b)=>distance(b)-distance(a))[0];
  const size=solid(kind)?34:kind==='text'?48:kind==='halo'||kind==='stars'?65:52;
  const l=layer(kind,{...placement,size,name:builtInName(types[kind],lang)}),names=new Set(existing.map(x=>x.name));let num=2;const base=l.name;while(names.has(l.name))l.name=base+' '+num++;
  addMany([l]);
 }
 function remove(){
  const ids=new Set(editableChosen.map(l=>l.id));if(!ids.size)return;
  const layers=current.current.layers.filter(l=>!ids.has(l.id));change({layers});const next=chosen.filter(l=>!ids.has(l.id)).map(l=>l.id);setSelectedIds(next.length?next:layers.length?[layers.at(-1).id]:[]);
 }
 function duplicate(){if(chosen.length)addMany(chosen.map(l=>({...l,id:freshId(),locked:false,name:l.name+(lang==='en'?' (copy)':' (копия)'),x:lim('x',l.x+5),y:lim('y',l.y+5)})));}
 function reorder(by){
  if(!item||item.locked||index+by<0||index+by>=doc.layers.length)return;
  const layers=current.current.layers.slice();layers.splice(index,1);layers.splice(index+by,0,item);change({layers});
 }
 function dropLayer(e,targetId){
  e.preventDefault();e.stopPropagation();const from=e.dataTransfer.getData('application/x-km-layer');setDropTarget('');
  if(!from||from===targetId)return;
  const shown=[...current.current.layers].reverse(), source=shown.find(l=>l.id===from);if(!source||source.locked)return;
  const rect=e.currentTarget.getBoundingClientRect(),before=e.clientY<rect.top+rect.height/2;
  const rest=shown.filter(l=>l.id!==from),at=rest.findIndex(l=>l.id===targetId)+(before?0:1);rest.splice(Math.max(0,at),0,source);change({layers:rest.reverse()});select(from);
 }
 function center(axis){
  if(!editableChosen.length)return;const ids=new Set(editableChosen.map(l=>l.id));
  change({layers:current.current.layers.map(l=>ids.has(l.id)?{...l,...(axis==='x'?{x:50}:axis==='y'?{y:50}:{x:50,y:50})}:l)});
 }
 async function run(action){if(working)return;setWorking(true);setError('');try{await action();}catch(e){setError(e.message||String(e));}finally{setWorking(false);}}
 function useDoc(next){if(commit(next)){const id=topEditable(next);setSelectedIds(id?[id]:[]);setOutline(true);setTab(next.layers.length?'layers':'add');setPlaying(next.animate&&motion);setZoom(100);setPan({x:0,y:0});setMode('select');setNotice(next.layers.length?'Шаблон применён. Можно отменить.':'Пустая сцена готова. Добавьте объекты.');}}
 async function persist(exitAfter){const next=normalizeScene(current.current);if(exitAfter||!save){await apply(next);return;}await save(next);saved.current=next;current.current=next;setDoc(next);setNotice('Сцена сохранена в MAX');}
 const exit=()=>{if(working)return;if(!dirty||window.confirm('Выйти из мастерской без сохранения изменений?'))close();};
 async function library(){const result=await api('assets');setAssets((result.assets?.scenes||[]).filter(f=>localAsset(f.url)));}
 async function importFiles(files,point){
  const accepted=[],failed=[];let offset=0;
  for(const file of files){try{const {type,name,src}=await upload(file);accepted.push(layer(type,{src,name,...(point?{x:lim('x',point.x+offset),y:lim('y',point.y+offset)}:{x:50+offset,y:50+offset})}));offset+=4;}catch(e){failed.push(file.name+': '+e.message);}}
  addMany(accepted);await library();if(failed.length)setError('Не добавлены: '+failed.join('; '));
 }
 function pointAt(e){const box=canvas.current?.querySelector('.ks-stage')?.getBoundingClientRect();return box?.width?{x:lim('x',(e.clientX-box.left)/box.width*100),y:lim('y',(e.clientY-box.top)/box.height*100)}:{x:50,y:50};}
 function handleCanvasDrop(e){e.preventDefault();e.stopPropagation();setDropTarget('');const point=pointAt(e),kind=e.dataTransfer.getData('application/x-km-kind');if(Object.hasOwn(types,kind)&&!fileLayer(kind)){addKind(kind,point);return;}const files=[...e.dataTransfer.files];if(files.length)run(()=>importFiles(files,point));}
 function startPan(e){if(!(space||mode==='pan'||e.button===1))return;e.preventDefault();e.stopPropagation();panDrag.current={x:e.clientX,y:e.clientY,base:pan,pointer:e.pointerId};canvas.current.setPointerCapture(e.pointerId);}
 function movePan(e){const d=panDrag.current;if(d&&d.pointer===e.pointerId)setPan({x:d.base.x+e.clientX-d.x,y:d.base.y+e.clientY-d.y});}
 function stopPan(e){if(panDrag.current?.pointer===e.pointerId)panDrag.current=null;}
 function zoomBy(n){setZoom(v=>cap(v+n,10,500));}
 function fit(){setZoom(100);setPan({x:0,y:0});}
 useEffect(()=>{const prev=document.activeElement;panel.current.focus();library().catch(e=>setError(e.message));return()=>prev?.focus?.();},[]);
 useEffect(()=>{if(!notice)return;const id=setTimeout(()=>setNotice(''),3500);return()=>clearTimeout(id);},[notice]);
 useEffect(()=>{const el=canvas.current;if(!el)return;const wheel=e=>{e.preventDefault();zoomBy(e.deltaY<0?10:-10);};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[]);
 useEffect(()=>{
  const onBlur=()=>setSpace(false);
  const keys=e=>{
   if(e.key==='Escape'){e.preventDefault();if(help)setHelp(false);else exit();return;}
   if(e.key==='Tab'){const targets=[...panel.current.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length);if(e.shiftKey&&(document.activeElement===targets[0]||document.activeElement===panel.current)){e.preventDefault();targets.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===targets.at(-1)){e.preventDefault();targets[0]?.focus();}return;}
   if(working||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)||e.target.isContentEditable)return;
   if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();setSpace(true);return;}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(!e.shiftKey);return;}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();travel(false);return;}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();return;}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();setSelectedIds(current.current.layers.filter(l=>!l.locked).map(l=>l.id));return;}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();run(()=>persist(false));return;}
   if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove();return;}
   if(['ArrowLeft','ArrowUp','ArrowDown','ArrowRight'].includes(e.key)&&editableChosen.length){
    e.preventDefault();const d=e.shiftKey?5:1,dx=d*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),dy=d*((e.key==='ArrowDown')-(e.key==='ArrowUp')),ids=new Set(editableChosen.map(l=>l.id));
    change({layers:current.current.layers.map(l=>ids.has(l.id)?{...l,x:lim('x',l.x+dx),y:lim('y',l.y+dy)}:l)},'nudge');
   }
  };
  const up=e=>{if(e.code==='Space')setSpace(false);};
  window.addEventListener('keydown',keys);window.addEventListener('keyup',up);window.addEventListener('blur',onBlur);return()=>{window.removeEventListener('keydown',keys);window.removeEventListener('keyup',up);window.removeEventListener('blur',onBlur);};
 });
 const sceneProps=<><label>Название сцены<input maxLength="50" value={doc.name} onChange={e=>change({name:e.target.value},'name')}/></label><Color label="Цвет фона" value={doc.bg} onChange={bg=>change({bg},'bg')}/>
 <label className="ks-check">Анимация в MAX<input type="checkbox" checked={doc.animate} onChange={e=>{change({animate:e.target.checked});setPlaying(e.target.checked);}}/></label>{doc.placement==='wall'&&<Range k="dim" label="Яркость фона" value={doc} unit="%" change={change}/>}</>;
 const selectLayer=(l,e)=>{
  if(e.shiftKey&&selected){const shown=[...doc.layers].reverse(),a=shown.findIndex(x=>x.id===selected),b=shown.findIndex(x=>x.id===l.id);if(a!==-1&&b!==-1){setSelectedIds(shown.slice(Math.min(a,b),Math.max(a,b)+1).map(x=>x.id));setOutline(true);return;}}
  select(l.id,{toggle:e.ctrlKey||e.metaKey});
 };
 return createPortal(<div role="dialog" aria-modal="true" aria-label="Мастерская сцены" tabIndex={-1} ref={panel} className={'ks-studio ks-mobile-'+mobile} aria-busy={working}>
  <header className="ks-head">
   <div className="ks-brand"><Tool label="Вернуться в чат" onClick={exit}><ChevronLeft/><span className="ks-tool-word">В чат</span></Tool><div><strong>Мастерская сцен</strong><small>{doc.name} · {dirty?'Не сохранено':'Готово'}</small></div></div>
   <div className="ks-history"><Tool label="Отменить" disabled={!past.current.length||working} onClick={()=>travel(true)}><Undo2/><span className="ks-tool-word">Отменить</span></Tool><Tool label="Повторить" disabled={!future.current.length||working} onClick={()=>travel(false)}><Redo2/><span className="ks-tool-word">Повторить</span></Tool></div>
   <div className="ks-head-actions">
    <Tool label="Новая сцена" onClick={()=>useDoc({...doc,name:builtInName('Новая сцена',lang),layers:[],animate:true})} disabled={working}><Plus/><span className="ks-tool-word">Новая сцена</span></Tool>
    <Tool label="Как пользоваться" active={help} onClick={()=>setHelp(v=>!v)}><HelpCircle/><span className="ks-tool-word">Помощь</span></Tool>
    <Tool label="Импорт сцены" disabled={working} onClick={()=>sceneInput.current.click()}><FileUp/><span className="ks-tool-word">Импорт</span></Tool>
    <Tool label="Экспорт сцены" disabled={working} onClick={()=>run(()=>exportScene(doc))}><Download/><span className="ks-tool-word">Экспорт</span></Tool>
    {save&&<Tool label="Сохранить без выхода" disabled={working} onClick={()=>run(()=>persist(false))}><Save/><span className="ks-tool-word">Сохранить</span></Tool>}
    <button className="ks-apply" aria-label="Применить" disabled={working} onClick={()=>run(()=>persist(true))}>{working?<LoaderCircle/>:<Check/>}<span>Применить <span className="ks-apply-long">и выйти</span></span></button>
   </div>
  </header>
  <div className="ks-left ks-panel">
   <div className="ks-workbench-label"><div><h3>Объекты <small>{doc.layers.length}</small></h3><small>{solidCount} в 3D</small></div><button className="ks-primary-button" aria-label="Добавить слой" onClick={()=>{setTab('add');mobileTab('layers');}}><Plus size={16}/> Добавить</button></div>
   <Radio value={tab} set={setTab} choices={{layers:'Слои',add:'Каталог объектов'}}/>
   {tab==='layers'?<>
    <p className="ks-panel-hint">Верхние слои рисуются поверх нижних. Ctrl — выбрать несколько, ручка слева — перетащить в списке.</p>
    <div className="ks-layer-list">{[...doc.layers].reverse().map(l=><div key={l.id} className={'ks-layer'+(selectedIds.includes(l.id)?' ks-current':'')+(l.id===dropTarget?' ks-drop-target':'')} onDragOver={e=>{if(e.dataTransfer.types.includes('application/x-km-layer')){e.preventDefault();setDropTarget(l.id);}}} onDragLeave={()=>setDropTarget(v=>v===l.id?'':v)} onDrop={e=>dropLayer(e,l.id)}>
     <span className="ks-layer-grip" title="Перетащить слой" draggable={!l.locked} onDragStart={e=>{e.dataTransfer.setData('application/x-km-layer',l.id);e.dataTransfer.effectAllowed='move';}} onDragEnd={()=>setDropTarget('')}><GripVertical size={14}/></span>
     <button className="ks-layer-main" aria-pressed={selectedIds.includes(l.id)} onClick={e=>selectLayer(l,e)}><span className="ks-tile" style={{color:l.color}}><Icon kind={l.kind}/></span><span>{l.name||types[l.kind]}<small>{solid(l.kind)?'3D':'2D'} · {types[l.kind]}{!l.visible?' · Скрыт':''}{l.locked?' · Закреплён':''}</small></span></button>
     <Tool label={(l.locked?'Разблокировать ':'Зафиксировать ')+l.name} active={l.locked} onClick={()=>modify(l.id,{locked:!l.locked})}>{l.locked?<Lock/>:<LockOpen/>}</Tool>
     <Tool label={(l.visible?'Скрыть ':'Показать ')+l.name} active={!l.visible} onClick={()=>modify(l.id,{visible:!l.visible})}>{l.visible?<Eye/>:<EyeOff/>}</Tool>
    </div>)}
    {!doc.layers.length&&<div className="ks-empty-layers"><Shapes size={25}/><strong>Сцена пока пуста</strong><p>Добавьте фигуру, текст или файл с компьютера.</p><button className="ks-primary-button" onClick={()=>setTab('add')}>Добавить первый объект</button></div>}
    </div>
    <div className="ks-layer-actions">
     <Tool label="На слой выше" disabled={!item||item.locked||index===doc.layers.length-1||selectedCount!==1} onClick={()=>reorder(1)}><ChevronUp/><span>Выше</span></Tool>
     <Tool label="На слой ниже" disabled={!item||item.locked||index===0||selectedCount!==1} onClick={()=>reorder(-1)}><ChevronDown/><span>Ниже</span></Tool>
     <Tool label="Дублировать слой" disabled={!selectedCount} onClick={duplicate}><Copy/><span>Копия</span></Tool>
     <Tool label="Удалить слой" disabled={!editableChosen.length} onClick={remove}><Trash2/><span>Удалить</span></Tool>
    </div>
    <div className="ks-block"><h4><Compass/>Параметры сцены</h4>{sceneProps}</div>
   </>:<>
    <div className="ks-palette-head"><label className="ks-search"><Search size={16}/><input aria-label="Поиск объектов" placeholder="Найти фигуру или эффект" value={search} onChange={e=>setSearch(e.target.value)}/></label><p>Нажмите карточку или перетащите объект на холст.</p><label className="ks-check">Оставлять каталог открытым<input type="checkbox" checked={addStay} onChange={e=>setAddStay(e.target.checked)}/></label></div>
    {groups.map(g=>{const items=g.items.filter(([kind,name])=>[kind,name,types[kind],builtInName(name,lang)].join(' ').toLowerCase().includes(search.toLowerCase()));return items.length>0&&<div className="ks-block" key={g.title}><h4><Shapes/>{g.title}</h4><div className="ks-palette">{items.map(([kind,name])=><button key={kind} aria-label={name} draggable onDragStart={e=>{e.dataTransfer.setData('application/x-km-kind',kind);e.dataTransfer.effectAllowed='copy';}} onClick={()=>addKind(kind)}><Icon kind={kind} size={24}/><span>{name}</span></button>)}</div></div>;})}
    <div className="ks-block"><h4><FileUp/>Свои файлы</h4><button className="ks-upload" disabled={working} onClick={()=>input.current.click()}><FileUp/>Загрузить объекты<small>GLB, PNG, JPG, WebP, GIF до 16 МиБ каждый</small></button><p>Можно сразу несколько файлов или перетащить их на холст. GLB должен содержать свои текстуры внутри файла.</p></div>
    {assets.length>0&&<div className="ks-block"><h4>Файлы проекта</h4><div className="ks-library">{assets.filter(f=>!search||f.name.toLowerCase().includes(search.toLowerCase())).map((f,i)=>{const model=f.name.endsWith('.glb');return <button key={f.url} title={f.name} onClick={()=>addMany([layer(model?'model':'image',{src:f.url,name:(model?'Модель ':'Картинка ')+(i+1)})])}>{model?<><Box/>GLB {i+1}</>:<img src={f.url} loading="lazy" alt={'Картинка '+(i+1)}/>}</button>;})}</div></div>}
   </>}
  </div>
  <section className="ks-preview" style={{'--scene':doc.bg}}>
   <div className="ks-viewbar"><div className="ks-placement-control"><label htmlFor="ks-placement">Где в MAX</label><select id="ks-placement" aria-label="Размещение сцены" value={doc.placement} onChange={e=>change({placement:e.target.value})}>{Object.entries(placements).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></div>
    <div className="ks-view-controls"><Tool label="Сетка" active={grid} onClick={()=>setGrid(!grid)}><Grid2X2/><span>Сетка</span></Tool><Tool label="Привязка к сетке" active={snap} onClick={()=>{setSnap(!snap);if(!snap)setGrid(true);}}><Focus/><span>Привязка</span></Tool><Tool label="Рамка слоя" active={outline} onClick={()=>setOutline(!outline)}><BoxSelect/><span>Рамка</span></Tool><Tool label={playing?'Пауза':'Воспроизвести'} onClick={()=>setPlaying(!playing)}>{playing?<Pause/>:<Play/>}<span>{playing?'Пауза':'Играть'}</span></Tool></div>
   </div>
   <div className="ks-modebar" role="toolbar" aria-label="Инструменты холста">{modes.map(([id,label,Glyph,hint])=><button type="button" key={id} title={hint} aria-label={label} aria-pressed={(space?'pan':mode)===id} onClick={()=>setMode(id)}><Glyph size={17}/><span>{label}</span></button>)}</div>
   <div className={'ks-canvas'+((space||mode==='pan')?' ks-panning':'')+(dropTarget==='canvas'?' ks-canvas-drop':'')} ref={canvas} onPointerDownCapture={startPan} onPointerMove={movePan} onPointerUp={stopPan} onPointerCancel={stopPan} onDragOver={e=>{e.preventDefault();setDropTarget('canvas');}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDropTarget('');}} onDrop={handleCanvasDrop}>
    <div className="ks-canvas-size" style={{'--zoom':zoom/100,transform:'translate('+pan.x+'px,'+pan.y+'px)'}}>
     <Stage scene={doc} playing={playing} selected={selected} selectedIds={selectedIds} onSelect={focus} onChange={modify} grid={grid} outline={outline} mode={space?'pan':mode} snap={snap} onGestureEnd={()=>{last.current={};}} onInfo={(id,data)=>updateInfo(prev=>({...prev,[id]:data}))}/>
    </div>
    {help&&<aside className="ks-guide"><header><strong>Как собрать сцену</strong><button aria-label="Закрыть помощь" onClick={()=>setHelp(false)}><X size={18}/></button></header><ol><li>Добавьте объект из каталога или загрузите свой файл.</li><li>Нажмите на видимую фигуру. Ctrl + щелчок — выбрать несколько.</li><li>Перетащите фигуру, потяните угол рамки или используйте инструменты сверху.</li><li>Справа введите координаты, размеры, цвет и анимацию.</li><li>Нажмите «Сохранить», чтобы продолжить, или «Применить и выйти» для чата.</li></ol><small>Колесо мыши — масштаб; пробел + перетаскивание — перемещение холста; Delete — удалить; Ctrl+D — копия; Ctrl+Z — отмена; Ctrl+S — сохранить.</small></aside>}
   </div>
   <div className="ks-view-bottom"><div className="ks-view-help"><strong>{item?item.name:'Холст'}</strong><span>{modes.find(x=>x[0]===(space?'pan':mode))?.[3]}</span><small>{placementHelp[doc.placement]}</small></div><div className="ks-zoom"><Tool label="Уменьшить" onClick={()=>zoomBy(-10)}><Minus/></Tool><button className="ks-percent" title="Сброс масштаба" onClick={fit}>{zoom}%</button><Tool label="Увеличить" onClick={()=>zoomBy(10)}><Plus/></Tool><Tool label="Вписать холст" onClick={fit}><Scan/><span>Вписать</span></Tool></div></div>
   <div className="ks-template-bar"><button type="button" aria-expanded={templates} onClick={()=>setTemplates(v=>!v)}><Sparkles size={16}/> Готовые сцены {templates?'▴':'▾'}</button><small>{templates?'Шаблон заменит текущую сцену; можно отменить.':'Начните с шаблона или создайте пустую сцену.'}</small><span>{doc.layers.length} слоёв · {solidCount} 3D</span></div>
   {templates&&<div className="ks-presets"><h4>Сцены</h4>{presets.map((p,i)=><button key={p.name} onClick={()=>useDoc(preset(i,lang))} className={builtInName(p.name,lang)===doc.name?'ks-picked':''}><span style={{color:p.tint,background:p.bg}}><Icon kind={['ribbon','prism','bloom','rings'][i]} size={23}/></span>{p.name}</button>)}</div>}
  </section>
  <div className="ks-right ks-panel"><div className="ks-panel-h"><h3>Свойства</h3>{item&&selectedCount===1&&<Tool label="Сбросить параметры слоя" onClick={()=>modify(item.id,layer(item.kind,{id:item.id,src:item.src,name:item.name}))} disabled={item.locked}><RotateCcw/></Tool>}</div>
   {selectedCount>1?<><div className="ks-multi"><h4>Выбрано объектов: {selectedCount}</h4><p>Перемещайте вместе. Закреплённые слои останутся на месте.</p><div className="ks-batch"><button onClick={()=>center('x')}><AlignCenter size={16}/> По X в центр</button><button onClick={()=>center('y')}><AlignVerticalJustifyCenter size={16}/> По Y в центр</button><button onClick={()=>center()}><Focus size={16}/> В центр</button><button onClick={duplicate}><Copy size={16}/> Копировать</button><button disabled={!editableChosen.length} onClick={remove}><Trash2 size={16}/> Удалить</button></div><button className="ks-wide" onClick={()=>select(item?.id)}>Оставить один выбранный слой</button></div></>:item?<Inspector item={item} change={(patch,key)=>modify(item.id,patch,key)} info={info[item.id]} advanced={advanced} setAdvanced={setAdvanced}/>:<div className="ks-block"><h4><Compass/>Сцена</h4><p>Выберите объект в списке или на холсте, чтобы изменить его параметры.</p>{sceneProps}</div>}
  </div>
  <nav className="ks-mobile-bar"><button aria-pressed={mobile==='layers'} onClick={()=>mobileTab('layers')}><Layers3/>Слои</button><button aria-pressed={mobile==='view'} onClick={()=>mobileTab('view')}><Scan/>Холст</button><button aria-pressed={mobile==='inspect'} onClick={()=>mobileTab('inspect')}><SlidersHorizontal/>Свойства</button></nav>
  {notice&&!error&&<div className="ks-toast" role="status">{notice}</div>}
  {error&&<button className="ks-error" role="alert" onClick={()=>setError('')}>{error}<X size={16}/></button>}
  {working&&<div className="ks-working" role="status"><LoaderCircle size={20}/> Обрабатываем сцену…</div>}
  <input hidden ref={input} type="file" multiple accept=".glb,.png,.jpg,.jpeg,.gif,.webp" onChange={e=>{const files=[...e.target.files];e.target.value='';if(files.length)run(()=>importFiles(files));}}/>
  <input hidden ref={sceneInput} type="file" accept=".json" onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)run(async()=>{useDoc(await importScene(file));await library();});}}/>
 </div>,document.body);
}

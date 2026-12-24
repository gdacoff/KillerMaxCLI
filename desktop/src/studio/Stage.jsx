import React,{Suspense,lazy,useRef,useEffect,useState} from 'react';
import {cap,solid,sceneLimits} from './scene.js';
import './stage.css';

const Solid=lazy(()=>import('./Solid.jsx'));
export function useMotion(){
  const [reduce,set]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{
    const mq=matchMedia('(prefers-reduced-motion: reduce)'), handle=()=>set(mq.matches);
    mq.addEventListener('change',handle);
    return ()=>mq.removeEventListener('change',handle);
  },[]);
  return !reduce;
}
const frac=i=>Math.abs(Math.sin(i*21.125+34.5)*44358.54)%1;
export function Vector({item:p}) {
  const count=p.count;
  const elements=Array.from({length:count},(_,i)=>i);
  if(p.kind==='halo') return <div className="ks-halo" style={{background:'radial-gradient(closest-side,'+p.color+',transparent)'}}/>;
  const sw=.25+p.thickness*.024;
  const lines=String(p.text||"").split("\n").flatMap(line=>{const words=line.split(/\s+/);const out=[];let current="";for(const word of words){if(current&&current.length+word.length>27){out.push(current);current=word;}else current+=(current?" ":"")+word;}out.push(current);return out;});
  const longest=Math.max(1,...lines.map(x=>x.length));const fontSize=Math.min(116,605/longest,320/Math.max(1,lines.length));
  return <svg viewBox="0 0 400 400" preserveAspectRatio="none" fill="none" stroke={p.color} strokeWidth={sw} aria-hidden="true">
    {p.kind==='orbit' && elements.map(i=><g key={i} transform={'rotate('+(i-(count-1)/2)*10+' 200 200)'}>
      <ellipse cx="200" cy="200" rx={191-i*.45} ry={45+i*1.1} strokeWidth={sw*.43} opacity={i===0?1:.6}/>
      <circle cx={391-i*.45} cy="200" r={i===0?3.2:1.75} fill={p.color} stroke="none"/>
    </g>)}
    {p.kind==='stars' && elements.map(i=>{
      const a=i*2.399, r=126+frac(i)*68, size=frac(i+5)*.8+.28;
      return <path key={i} fill={p.color} stroke="none" opacity={frac(i+18)*.45+.55}
        transform={'translate('+(200+Math.cos(a)*r)+' '+(200+Math.sin(a)*r)+') scale('+size*sw*.68+')'}
        d={i%4?'M-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0':'M0 -7 Q0 0 6 0 Q0 0 0 7 Q0 0 -6 0Q0 0 0 -7'}/>;
    })}
    {p.kind==='rings' && elements.map(i=><path key={i} transform={'rotate('+(i*4.4)+' 200 200)'}
      opacity={(1-i/count)*.78+.18} d="M22 201 C22 5 205 177 249 60 S480 305 298 285 S181 463 93 316 Q22 270 22 201Z"/>)}
    {p.kind==='bloom' && elements.map(i=><ellipse key={i} cx="200" cy={147+Math.sin(i/count*6.28*5)*20}
      rx="63" ry="113" transform={'rotate('+(i*360/count)+' 200 200)'} opacity=".84" strokeWidth={sw*.78}/>)}
    {p.kind==='text' && <text x="200" y="200" textAnchor="middle" dominantBaseline="central"
      fontSize={fontSize} fontFamily="Onest Variable, system-ui" fontWeight={p.weight} fill={p.color} stroke="none">{lines.map((line,i)=><tspan key={i} x="200" y={200+(i-(lines.length-1)/2)*fontSize*1.12}>{line||' '}</tspan>)}</text>}
  </svg>;
}
function Sheet({item,playing}){
  const node=useRef(null);
  const [ratio,setRatio]=useState(1);
  useEffect(()=>{
    let id=0, frame=0,previous=0;
    function tick(time){
      if(playing) id=requestAnimationFrame(tick);
      if(time-previous<1000/item.fps && time!==0)return;
      previous=time;
      const col=frame%item.cols, row=Math.floor(frame/item.cols);
      node.current.style.transform='translate('+(-100*col/item.cols)+'%,'+(-100*row/item.rows)+'%)';
      frame=(frame+1)%(item.cols*item.rows);
    }
    tick(0);
    return ()=>cancelAnimationFrame(id);
  },[playing,item.cols,item.rows,item.fps]);
  const aspect=ratio*item.rows/item.cols;
  return <div className="ks-sheet" style={{width:aspect>=1?'100%':'auto',height:aspect>=1?'auto':'100%',aspectRatio:aspect}}>
    <img ref={node} alt="" draggable={false} src={item.src} onLoad={e=>setRatio(e.target.naturalWidth/e.target.naturalHeight)}
      style={{width:item.cols*100+'%',height:item.rows*100+'%'}}/>
  </div>;
}

function LayerArt({item,playing,onInfo}) {
  const solidLayer=solid(item.kind);
  const animating=item.speed!==0 && !(solidLayer && item.motion==='spin');
  const duration=(item.motion==='spin'?360:72)/Math.max(1,Math.abs(item.speed));
  const style={animation:animating?'ks-'+item.motion+' '+duration+'s '+(item.motion==='spin'?'linear':'ease-in-out')+' infinite '+(item.speed<0?'reverse':'normal'):'none',
    animationPlayState:playing?'running':'paused'};
  const fallback=<Vector item={{...item,kind:'bloom',count:33}}/>;
  return <div className="ks-art" style={style}>
    {solidLayer ? <Suspense fallback={fallback}><Solid item={item} playing={playing} onInfo={onInfo} fallback={fallback}/></Suspense>
      : item.kind==='sprite'?<Sheet item={item} playing={playing}/>
      : item.kind==='image'?<img src={item.src} alt="" draggable={false}/>
      : <Vector item={item}/>}
  </div>;
}

export function Stage({scene,playing,selected,selectedIds,onSelect,onChange,onGestureEnd,onInfo,grid=false,outline=true,mode='select',snap=false}){
  const root=useRef(null), drag=useRef(null);
  const editable=Boolean(onChange);
  const selectedSet=new Set(selectedIds||[selected]);
  const limit=(key,v)=>cap(Math.round(v),...(sceneLimits[key]||[-500,600]));
  const gridValue=(v)=>snap?Math.round(v/5)*5:Math.round(v);
  function paintedAt(canvas,x,y,item){
    // Shared 3D renderer paints into 2D canvases. Ignore fully transparent pixels
    // so a foreground object cannot hijack selection over an invisible rectangle.
    try{
      const ctx=canvas.getContext('2d');
      if(!ctx)return true;
      const rect=canvas.getBoundingClientRect();
      if(!rect.width||!rect.height)return false;
      const dx=x-(rect.left+rect.width/2),dy=y-(rect.top+rect.height/2),a=-(item.angle||0)*Math.PI/180;
      const ux=dx*Math.cos(a)-dy*Math.sin(a),uy=dx*Math.sin(a)+dy*Math.cos(a);
      const px=Math.floor((ux/Math.max(1,canvas.clientWidth)+.5)*canvas.width),py=Math.floor((uy/Math.max(1,canvas.clientHeight)+.5)*canvas.height);
      if(px<0||py<0||px>=canvas.width||py>=canvas.height)return false;
      return ctx.getImageData(px,py,1,1).data[3]>8;
    }catch{return true;}
  }
  function pick(e){
    const stack=document.elementsFromPoint(e.clientX,e.clientY),seen=new Set();
    for(const node of stack){
      const obj=node.closest?.('[data-ks-layer]');
      if(!obj||!root.current.contains(obj)||seen.has(obj))continue;
      seen.add(obj);
      const item=scene.layers.find(l=>l.id===obj.dataset.ksLayer);
      if(!item?.visible||item.locked||item.alpha===0)continue;
      const canvas=obj.querySelector('.ks-solid canvas');
      if(canvas&&!paintedAt(canvas,e.clientX,e.clientY,item))continue;
      return item;
    }
  }
  function begin(e,item,action='move'){
    e.preventDefault();e.stopPropagation();
    if(item.locked)return;
    const rect=root.current.getBoundingClientRect(),cx=rect.left+rect.width*item.x/100,cy=rect.top+rect.height*item.y/100;
    drag.current={id:item.id,x:e.clientX,y:e.clientY,rect,item,action,pointer:e.pointerId,
      cx,cy,radius:Math.max(10,Math.hypot(e.clientX-cx,e.clientY-cy)),startAngle:Math.atan2(e.clientY-cy,e.clientX-cx)};
    root.current.setPointerCapture(e.pointerId);
  }
  function pointerDown(e){
    if(!editable||e.button!==0||mode==='pan')return;
    const handle=e.target.closest('[data-ks-handle]');
    const primary=scene.layers.find(l=>l.id===selected&&!l.locked&&l.visible);
    if(handle&&primary){begin(e,primary,handle.dataset.ksHandle);return;}
    const picked=pick(e);
    if(e.ctrlKey||e.metaKey){
      if(picked){e.preventDefault();onSelect(picked.id,{toggle:true});}return;
    }
    const forced=['move','scale','rotate'].includes(mode);
    const item=forced&&primary?primary:picked;
    if(!item){if(mode==='select')onSelect(null);return;}
    if(!selectedSet.has(item.id)||item.id!==selected)onSelect(item.id,{preserve:selectedSet.has(item.id)});
    const action=mode==='scale'?'scale':mode==='rotate'?(solid(item.kind)?'orbit3d':'rotate'):e.shiftKey&&solid(item.kind)?'orbit3d':'move';
    begin(e,item,action);
  }
  function move(e) {
    const d=drag.current;
    if(!d||d.pointer!==e.pointerId)return;
    const dx=(e.clientX-d.x)/d.rect.width*100,dy=(e.clientY-d.y)/d.rect.height*100;
    let patch;
    if(d.action==='scale'){
      const ratio=Math.max(.02,Math.hypot(e.clientX-d.cx,e.clientY-d.cy)/d.radius);
      patch={size:limit('size',d.item.size*ratio)};
    }else if(d.action==='rotate'){
      const now=Math.atan2(e.clientY-d.cy,e.clientX-d.cx);
      let delta=(now-d.startAngle)*180/Math.PI;
      if(delta>180)delta-=360;if(delta<-180)delta+=360;
      patch={angle:limit('angle',d.item.angle+delta)};
    }else if(d.action==='orbit3d'){
      patch={yaw:limit('yaw',d.item.yaw+dx*4),pitch:limit('pitch',d.item.pitch-dy*4)};
    }else patch={x:limit('x',gridValue(d.item.x+dx)),y:limit('y',gridValue(d.item.y+dy))};
    onChange(d.id,patch,'drag',{group:d.action==='move'});
  }
  function end(e){
    if(drag.current?.pointer===e.pointerId){
      drag.current=null;onGestureEnd?.();
      if(root.current?.hasPointerCapture(e.pointerId))root.current.releasePointerCapture(e.pointerId);
    }
  }
  return <div className={'ks-stage'+(editable?' ks-editable ks-mode-'+mode:'')+(grid?' ks-grid':'')} ref={root}
    onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={()=>{if(drag.current){drag.current=null;onGestureEnd?.();}}}
    onPointerDown={pointerDown}>
    {scene.layers.map(item=>{
      if(!item.visible)return null;
      const active=outline&&selectedSet.has(item.id), primary=item.id===selected;
      const sx=item.stretchX||100,sy=item.stretchY||100;
      return <div key={item.id} className={'ks-object'+(active?' ks-selected':'')+(item.locked?' ks-locked':'')+(primary?' ks-primary':'')}
        style={{left:item.x+'%',top:item.y+'%',width:item.size*sx/100+'%',aspectRatio:sx/sy,mixBlendMode:item.mix}}
        data-kind={item.kind} data-ks-layer={item.id} data-stretched={sx!==sy}>
        <div className="ks-inner" style={{opacity:item.alpha/100,transform:'rotate('+item.angle+'deg)'}}>
          <LayerArt item={item} playing={playing} onInfo={info=>onInfo?.(item.id,info)}/>
        </div>
        {active&&primary&&!item.locked&&<><span className="ks-layer-tag">{item.name}</span>
          {['nw','ne','sw','se'].map(c=><span key={c} className={'ks-handle ks-'+c} data-ks-handle="scale" title="Изменить размер"/>)}
          <span className="ks-rotate-handle" data-ks-handle="rotate" title="Повернуть плоскость"/>
        </>}
      </div>;
    })}
    {editable&&scene.layers.length===0&&<div className="ks-empty-canvas">Пустая сцена. Нажмите «Добавить объект» слева.</div>}
  </div>;
}

export function LiveArt({scene,placement}) {
  const motion=useMotion();
  if (scene.placement!==placement) return null;
  return <div aria-hidden="true" className={'ks-live ks-'+placement+(placement==='welcome'?' km-scene':'')}
    style={{'--stage-bg':scene.bg,opacity:placement==='wall'?scene.dim/100:1}}>
    <Stage scene={scene} playing={scene.animate && motion}/>
  </div>;
}


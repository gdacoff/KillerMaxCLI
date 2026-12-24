import React, {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {inspectGLB} from './scene.js';

function metalRibbon(width) {
  // A trefoil with a twisted, elliptical cross section. Parallel transport
  // keeps the highlight continuous where the two ends of the strip meet.
  const path=[];
  const turns=288;
  for (let i=0;i<turns;i++) {
    const t=i*Math.PI*2/turns;
    const r=1.36+0.52*Math.cos(3*t);
    path.push(new T.Vector3(r*Math.cos(2*t),r*Math.sin(2*t),0.72*Math.sin(3*t)));
  }
  const curve=new T.CatmullRomCurve3(path,true);
  const frames=curve.computeFrenetFrames(turns,true);
  const geometry=new T.TubeGeometry(curve,turns,1,32,true);
  const pos=geometry.attributes.position;
  for(let i=0;i<=turns;i++) {
    const t=i*Math.PI*2/turns;
    const center=curve.getPointAt(i/turns);
    const n=frames.normals[i], b=frames.binormals[i];
    const twist=t*2+Math.sin(3*t)*0.46;
    const w=0.28+width*0.0065+0.085*Math.cos(3*t);
    for(let j=0;j<=32;j++) {
      const a=j*Math.PI/16;
      const x=Math.cos(a)*w, y=Math.sin(a)*(0.12+width*0.0015);
      const p=center.clone().addScaledVector(n,x*Math.cos(twist)-y*Math.sin(twist))
        .addScaledVector(b,x*Math.sin(twist)+y*Math.cos(twist));
      pos.setXYZ(i*33+j,p.x,p.y,p.z);
    }
  }
  geometry.computeVertexNormals();
  // Smooth the duplicated tube seams.
  const normals=geometry.attributes.normal;
  const join=(a,b)=>{
    const v=new T.Vector3().fromBufferAttribute(normals,a).add(new T.Vector3().fromBufferAttribute(normals,b)).normalize();
    for(const i of [a,b]) normals.setXYZ(i,v.x,v.y,v.z);
  };
  for(let i=0;i<=turns;i++) join(i*33,i*33+32);
  for(let j=0;j<=32;j++) join(j,turns*33+j);
  return geometry;
}

function reflectionMap() {
  const w=256,h=128, pixels=new Float32Array(w*h*4);
  const panels=[[.18,.4,.022,.23,7],[.52,.23,.19,.018,6],[.8,.7,.14,.05,4],[.63,.66,.012,.22,9],[.35,.8,.2,.04,5]];
  for(let j=0;j<h;j++) for(let i=0;i<w;i++){
    const u=i/w,v=j/h;
    let light=.028+.09*Math.sin(v*Math.PI);
    for(const [x,y,a,b,power] of panels) {
      light+=power*Math.exp(-(Math.pow((x-u)/a,4)+Math.pow((y-v)/b,4)));
    }
    const p=(j*w+i)*4;
    pixels[p]=light; pixels[p+1]=light*(.8+v*.2); pixels[p+2]=light*(.72+u*.36); pixels[p+3]=1;
  }
  const map=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.FloatType);
  map.mapping=T.EquirectangularReflectionMapping;
  map.needsUpdate=true;
  return map;
}

function release(obj) {
  const resources=new Set();
  obj.traverse(o=>{
    if(o.geometry) resources.add(o.geometry);
    if(o.skeleton) resources.add(o.skeleton);
    for(const m of [o.material].flat().filter(Boolean)) {
      resources.add(m);
      for(const field of Object.values(m)) if(field?.isTexture) resources.add(field);
    }
  });
  for (const resource of resources) {
    if(resource.isTexture) resource.image?.close?.();
    resource.dispose();
  }
}

// All Studio/LiveArt solids share one GPU context. One composited 2D
// canvas per solid preserves the existing DOM layer order and blend modes.
const surfaces=new Set();
let gpu,sharedEnv,frame=0,cursor=0,disposeTimer=0,contextLost=false;
function wake(){
  if(!frame && surfaces.size && !document.hidden && !contextLost) frame=requestAnimationFrame(tick);
}
function tick(now){
  frame=0;
  if(document.hidden || contextLost || !surfaces.size) return;
  const list=[...surfaces], start=performance.now();
  const interval=1000/(list.length<=4?32:list.length<=12?24:15);
  let visits=0;
  while(visits<list.length){
    const c=list[cursor%list.length];cursor++;visits++;
    if(c.ready() && (c.dirty || (c.animates() && now-c.last>=interval))){
      c.dirty=false;c.last=now;
      try{c.draw(now);}catch(e){c.fail(e);}
      if(performance.now()-start>10) break;
    }
  }
  if(list.some(c=>c.ready() && (c.dirty || c.animates())))wake();
}
function invalidateAll(){
  for(const s of surfaces)s.dirty=true;
  wake();
}
function visibility(){
  if(document.hidden){cancelAnimationFrame(frame);frame=0;}
  else invalidateAll();
}
function onLost(e){
  e.preventDefault();contextLost=true;cancelAnimationFrame(frame);frame=0;
  for(const s of surfaces)s.lost();
}
function onRestored(){
  contextLost=false;for(const s of surfaces)s.restored();invalidateAll();
}
function attachSurface(client){
  clearTimeout(disposeTimer);
  if(!gpu){
    gpu=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
    gpu.setPixelRatio(1);
    gpu.setClearColor(0,0);
    gpu.toneMapping=T.ACESFilmicToneMapping;
    sharedEnv=reflectionMap();
    gpu.domElement.addEventListener('webglcontextlost',onLost);
    gpu.domElement.addEventListener('webglcontextrestored',onRestored);
    document.addEventListener('visibilitychange',visibility);
  }
  surfaces.add(client);
  if(contextLost)client.lost();
  invalidateAll();
  return sharedEnv;
}
function detachSurface(client){
  surfaces.delete(client);
  invalidateAll();
  if(!surfaces.size){
    cancelAnimationFrame(frame);frame=0;
    // Allow a preset swap or rapid navigation to reuse the existing context.
    disposeTimer=setTimeout(()=>{
      if(surfaces.size || !gpu)return;
      document.removeEventListener('visibilitychange',visibility);
      gpu.domElement.removeEventListener('webglcontextlost',onLost);
      gpu.domElement.removeEventListener('webglcontextrestored',onRestored);
      sharedEnv.dispose();gpu.dispose();gpu.forceContextLoss();gpu=sharedEnv=null;contextLost=false;
    },750);
  }
}
function composite(world,camera,canvas,size,exposure){
  // Allocate progressively less backing-store memory per layer as a scene
  // grows. No layer is removed; round-robin gives each a rendering turn.
  const ceiling=surfaces.size<=4?1536:Math.max(128,Math.floor(Math.sqrt(6e6/surfaces.size)));
  const px=Math.max(1,Math.min(ceiling,Math.round(size*Math.min(devicePixelRatio||1,1.7))));
  if(canvas.width!==px || canvas.height!==px){canvas.width=canvas.height=px;}
  if(gpu.domElement.width!==px || gpu.domElement.height!==px)gpu.setSize(px,px,false);
  gpu.toneMappingExposure=exposure;
  gpu.render(world,camera);
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,px,px);ctx.drawImage(gpu.domElement,0,0);
}
function primitive(kind,width){
  switch(kind){
    case 'ribbon': return metalRibbon(width);
    case 'cube': return new T.BoxGeometry(2.5,2.5,2.5);
    case 'sphere': return new T.SphereGeometry(1.7,48,32);
    case 'cylinder': return new T.CylinderGeometry(1.25,1.25,3,48);
    case 'torus': return new T.TorusGeometry(1.35,.35,24,64);
    default: return new T.OctahedronGeometry(1.7,1);
  }
}

export default function Solid({item,playing,onInfo,fallback}) {
  const mount=useRef(null), refresh=useRef(null), props=useRef();
  const [problem,setProblem]=useState('');
  props.current={item,playing,onInfo};
  useEffect(()=>{
    const root=mount.current;
    let client, env;
    const canvas=document.createElement('canvas');
    canvas.style.width=canvas.style.height='100%';
    canvas.style.display='block';
    setProblem('');
    let failed=false;
    function fail(error){
      failed=true;canvas.style.display='none';
      const label=error?.message || '3D недоступно';
      setProblem(label);
      props.current.onInfo?.({error:label});
    }
    const world=new T.Scene(), camera=new T.PerspectiveCamera(32,1,.05,60);
    const pivot=new T.Group();
    camera.position.z=8.2;
    const key=new T.DirectionalLight(0xffeee6,3.8);
    key.position.set(-2.2,3.1,3.7);
    const rim=new T.DirectionalLight(0xffca88,5.6);
    rim.position.set(1,1,-1.7);
    const fill=new T.HemisphereLight(0xffece9,0x765276,.8);
    world.add(pivot,key,rim,fill);
    const controller=new AbortController();
    const material=new T.MeshPhysicalMaterial({side:T.DoubleSide,clearcoat:0.35,clearcoatRoughness:.16});
    const originals=new Map();
    let model, mixer, animations=[], selectedClip=-1, disposed=false, last=0, spin=0, width;
    function center(object) {
      const box=new T.Box3().setFromObject(object);
      if (box.isEmpty()) throw Error('В файле нет видимой геометрии.');
      const size=box.getSize(new T.Vector3());
      const center=box.getCenter(new T.Vector3());
      const span=Math.max(size.x,size.y,size.z);
      if(!Number.isFinite(span) || span<=0)throw Error('В 3D-объекте нет геометрии ненулевого размера.');
      const unit=4.05/span;
      // Framing by the longest extent alone clips diagonal corners when
      // rotating cubes and elongated models. Fit a rotation-invariant sphere,
      // but retain the tighter geometry sphere of the ribbon and curved stock
      // primitives instead of unnecessarily shrinking them to the AABB diagonal.
      let radius=box.getBoundingSphere(new T.Sphere()).radius;
      if(object.isMesh && !object.isSkinnedMesh && !object.isInstancedMesh && object.geometry){
        object.geometry.computeBoundingSphere();
        const sphere=object.geometry.boundingSphere.clone().applyMatrix4(object.matrixWorld);
        const precise=sphere.radius+sphere.center.distanceTo(center);
        if(Number.isFinite(precise) && precise>0)radius=Math.min(radius,precise);
      }
      camera.position.z=Math.max(8.2,radius*unit/(Math.sin(T.MathUtils.degToRad(camera.fov/2))*.96));
      pivot.scale.setScalar(unit);
      object.position.sub(center);
    }
    function draw(now=performance.now()){
      if(disposed || !model || document.hidden) return;
      const {item:p,playing:active}=props.current;
      const dt=active && last?Math.min(.25,(now-last)/1000):0;
      last=now;
      if(p.kind==='ribbon' && width!==p.thickness) {
        width=p.thickness;
        model.geometry.dispose();
        model.geometry=metalRibbon(width);
        pivot.remove(model);
        model.position.set(0,0,0);
        center(model);
        pivot.add(model);
      }
      material.color.set(p.color);
      material.metalness=p.metal/100;
      material.roughness=p.rough/100;
      material.wireframe=p.wire;
      for(const [obj,original] of originals) obj.material=p.original?original:material;
      key.color.set(p.light);
      key.intensity=4.2*p.intensity/100;
      rim.color.set(p.light);
      world.environmentIntensity=.22+.008*p.intensity;

      if(p.motion==='spin') spin+=dt*p.speed*Math.PI/180;
      pivot.rotation.set(p.pitch*Math.PI/180,p.yaw*Math.PI/180+spin,0);
      if(mixer){
        if(selectedClip!==p.clip){
          selectedClip=p.clip;
          mixer.stopAllAction();
          mixer.clipAction(animations[p.clip]||animations[0]).play();
        }
        mixer.update(dt);
      }
      composite(world,camera,canvas,root.clientWidth*Math.max(p.stretchX||100,p.stretchY||100)/100,.72+.004*p.intensity);
    }
    function configure(object){
      model=object;
      if(item.kind==='model') {
        model.traverse(o=>{ if(o.isMesh) originals.set(o,o.material); });
        if(animations.length) mixer=new T.AnimationMixer(object);
      }
      center(model);
      pivot.add(model);
      const clips=animations.map((c,i)=>c.name || 'Движение '+(i+1));
      props.current.onInfo?.({clips});
      client.dirty=true;wake();
    }
    async function load() {
      if(item.kind==='model'){
        const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
        const res=await fetch(item.src,{signal:controller.signal});
        if(!res.ok) throw Error('GLB не найден в библиотеке.');
        const bytes=await res.arrayBuffer();
        inspectGLB(bytes);
        const manager=new T.LoadingManager();
        manager.setURLModifier(url=>{if(!url.startsWith('blob:')) throw Error('Запрещена внешняя ссылка GLB');return url;});
        const data=await new GLTFLoader(manager).parseAsync(bytes,'');
        if(disposed){release(data.scene);return;}
        animations=data.animations;
        configure(data.scene);
      } else {
        width=item.thickness;
        const geo=primitive(item.kind,width);
        if(item.kind==='prism') {
          geo.scale(.78,1.1,.78);
          material.flatShading=true;
        }
        configure(new T.Mesh(geo,material));
      }
    }
    client={
      lost:()=>{if(!failed){const label='Графический контекст временно потерян. Ожидается восстановление GPU.';setProblem(label);canvas.style.display='none';props.current.onInfo?.({error:label});}},
      restored:()=>{if(!failed){setProblem('');canvas.style.display='block';props.current.onInfo?.({error:null});}},
      dirty:true,last:0,draw,fail,ready:()=>!disposed&&!failed&&!!model&&root.clientWidth>0,
      animates:()=>props.current.playing && (props.current.item.motion==='spin' && props.current.item.speed!==0 || !!mixer)
    };
    try{
      env=attachSurface(client);world.environment=env;
    }catch{
      material.dispose();fail(new Error('WebGL недоступен. Включено 2D-превью.'));return;
    }
    root.appendChild(canvas);
    refresh.current=()=>{client.dirty=true;last=0;wake();};
    const observer=new ResizeObserver(()=>{client.dirty=true;wake();});
    observer.observe(root);
    load().catch(e=>{if(!disposed)fail(e);});
    return ()=>{
      disposed=true; refresh.current=null; controller.abort();
      observer.disconnect(); detachSurface(client);
      mixer?.stopAllAction();
      for(const [obj,original] of originals) obj.material=original;
      if(mixer && model)mixer.uncacheRoot(model);
      if(model && !model.parent)release(model);
      release(world); material.dispose();
      canvas.remove();
    };
  },[item.kind,item.src]);
  useEffect(()=>refresh.current?.(),[item,playing]);
  return <div ref={mount} className="ks-solid">{problem && <div title={problem} className="ks-fallback">{fallback}</div>}</div>;
}


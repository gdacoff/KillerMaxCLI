import React,{useEffect,useRef} from 'react';
import * as THREE from 'three';
import {createGeassGeometry,createGeassMaterials,geassEnvironment,geassRim,lightGeass,makeGeassOrbit,geassSvgPath} from './geass.js';

const color=(value,fallback)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
const seed=(n)=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a);};

function BackgroundFallback({accent}){
  return <svg className="km-geass-backdrop-fallback" aria-hidden="true" viewBox="-4.2 -3.2 8.4 6.4">
    <g fill="none" stroke={accent} strokeWidth=".014" opacity=".8">
      <ellipse cx="0" cy="0" rx="3.36" ry="1.85" transform="rotate(-23)"/>
      <ellipse cx="0" cy="0" rx="3.68" ry="2.16" transform="rotate(18)"/>
    </g>
    <path d={geassSvgPath()} fill={accent} fillOpacity=".42" stroke="#e37c91" strokeOpacity=".25" strokeWidth=".017"/>
    <g fill={accent} fillOpacity=".12" stroke={accent} strokeOpacity=".5" strokeWidth=".016">
      <path d="M-3.1,-1.7L-3.5,-1.08L-2.8,-1.13L-3.1,-1.7Z"/><path d="M2.8,1.08L3.23,.64L3.48,1.39L2.8,1.08Z"/><path d="M-2.92,1.25L-3.36,1.76L-2.68,1.92Z"/>
    </g>
  </svg>;
}

export default function SceneBackground({accentColor='#e11231',bgColor='#0e0408'}){
  const mountRef=useRef(null);
  const accent=color(accentColor,'#e11231');
  const backdrop=color(bgColor,'#0e0408');
  useEffect(()=>{
    const container=mountRef.current;if(!container)return;
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse=window.matchMedia('(pointer:coarse)').matches;
    const fallback=container.parentElement.querySelector('.km-geass-backdrop-fallback');
    let renderer;
    try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});}
    catch{return;}
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.35));
    renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.02;
    container.appendChild(renderer.domElement);
    const canvas=renderer.domElement;
    const showCanvas=()=>{canvas.style.visibility='visible';if(fallback)fallback.style.visibility='hidden';};
    const showFallback=()=>{canvas.style.visibility='hidden';if(fallback)fallback.style.visibility='visible';};
    canvas.addEventListener('webglcontextlost',showFallback);
    canvas.addEventListener('webglcontextrestored',showCanvas);

    const scene=new THREE.Scene();
    const camera=new THREE.OrthographicCamera(-12,12,6,-6,.1,80);
    camera.position.set(0,0,20);
    const accent3=new THREE.Color(accent);
    lightGeass(scene);
    const disposeEnvironment=geassEnvironment(renderer,scene);
    const ambient=new THREE.DirectionalLight(0x9a5dc2,1.1);ambient.position.set(-7,1,2);scene.add(ambient);

    const seal=new THREE.Group();
    seal.scale.setScalar(1.40);
    seal.rotation.set(-0.2,0.48,-0.15);
    scene.add(seal);
    const crest=new THREE.Mesh(createGeassGeometry(0.37,36),createGeassMaterials({subtle:true}));
    for(const material of crest.material){
      material.opacity*=.64;
      material.depthWrite=false;
      material.color.lerp(accent3,.2);
    }
    crest.add(geassRim(.37,{color:0xf78193,opacity:.22}));
    crest.position.z=.30;seal.add(crest);
    const orbitA=makeGeassOrbit(3.43,1.08,.22,-.44,{color:0xa27b94,opacity:.34,count:2});
    const orbitB=makeGeassOrbit(3.78,-.83,0.14,.55,{color:0xb83c64,opacity:.28,count:2});
    orbitA.ring.position.z=-1.04;orbitB.ring.position.z=-1.66;
    for(const pivot of [orbitA.pivot,orbitB.pivot]) for(const gem of pivot.children){
      gem.material.transparent=true;gem.material.opacity=.26;gem.scale.setScalar(1.3);
    }
    seal.add(orbitA.ring,orbitB.ring);

    // Low-light geometric crystal field. All placements are seeded so the
    // backdrop never happens to render an empty/plain region on launch.
    const fragments=[];
    const darkMat=new THREE.MeshPhysicalMaterial({
      color:0x1d0a19,emissive:0x3c0d23,emissiveIntensity:.23,
      metalness:.77,roughness:.24,clearcoat:.75,envMapIntensity:1.55,
      transparent:true,opacity:.66,
    });
    const rimMats=[
      new THREE.LineBasicMaterial({color:accent3.clone().lerp(new THREE.Color(0xfaa3be),.30),transparent:true,opacity:.45}),
      new THREE.LineBasicMaterial({color:0x9d79bd,transparent:true,opacity:.32}),
      new THREE.LineBasicMaterial({color:0xf4a4a8,transparent:true,opacity:.25}),
    ];
    const total=coarse?15:30;
    for(let i=0;i<total;i++){
      const u=seed(i+2),v=seed(i+151),size=.28+seed(i+42)*.62;
      const shape=i%2===0?new THREE.IcosahedronGeometry(size,0):new THREE.OctahedronGeometry(size,0);
      const m=new THREE.Mesh(shape,darkMat);
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(shape),rimMats[i%3]));
      m.userData={u,v,z:-3.2-seed(i+160)*6,seed:i*.61,rx:seed(i+31)*6,ry:seed(i+46)*6,rz:seed(i+66)*6};
      m.rotation.set(m.userData.rx,m.userData.ry,m.userData.rz);
      scene.add(m);fragments.push(m);
    }

    const num=coarse?230:580;
    const emberGeo=new THREE.BufferGeometry(),positions=new Float32Array(num*3),colors=new Float32Array(num*3);
    const embersData=[];
    const emberPalette=[accent3.clone().lerp(new THREE.Color(0xff8fa4),.35),new THREE.Color(0xc189af),new THREE.Color(0xe9a269)];
    for(let i=0;i<num;i++){
      const c=emberPalette[i%3];colors.set([c.r,c.g,c.b],i*3);
      embersData.push({u:seed(i+2918),v:seed(i+5343),speed:.06+seed(i+19948)*.17,z:-6-seed(i+19343)*8});
    }
    emberGeo.setAttribute('position',new THREE.BufferAttribute(positions,3));
    emberGeo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    const embers=new THREE.Points(emberGeo,new THREE.PointsMaterial({size:0.038,vertexColors:true,
      transparent:true,opacity:.57,depthWrite:false,blending:THREE.AdditiveBlending}));
    scene.add(embers);
    let halfW=12,elapsed=0;
    function positionField(time){
      for(const m of fragments){
        const d=m.userData;
        m.position.set((d.u-.5)*halfW*2.08,(d.v-.5)*12.6+Math.sin(time*.6+d.seed)*.19,d.z);
        m.rotation.set(d.rx+time*.063,d.ry-time*.077,d.rz+time*.043);
      }
      for(let i=0;i<num;i++){
        const d=embersData[i];
        positions[i*3]=(d.u-.5)*halfW*2.08;
        positions[i*3+1]=((d.v+time*d.speed/12)%1-.5)*12.8;
        positions[i*3+2]=d.z;
      }
      emberGeo.attributes.position.needsUpdate=true;
    }
    let x=0,y=0,aimX=0,aimY=0,raf=0,t0=performance.now(),last=0;
    function move(e){aimX=(e.clientX/window.innerWidth-.5)*2;aimY=(e.clientY/window.innerHeight-.5)*2;}
    function resize(){
      const w=container.clientWidth,h=container.clientHeight;
      if(!w||!h)return;
      halfW=6*w/h;camera.left=-halfW;camera.right=halfW;camera.updateProjectionMatrix();renderer.setSize(w,h);
      const mobile=w<680;
      seal.scale.setScalar(mobile ? .94 : 1.43);
      seal.position.set(mobile?0.35:halfW*.38,mobile?-1.35:-1.22,-1.1);
      positionField(elapsed);renderer.render(scene,camera);
    }
    const observer=new ResizeObserver(resize);observer.observe(container);resize();showCanvas();
    function animate(now){
      raf=requestAnimationFrame(animate);
      if(now-last<33)return;last=now;
      elapsed=(now-t0)/1000;x+=(aimX-x)*.045;y+=(aimY-y)*.045;
      seal.rotation.y=.30+Math.sin(elapsed*.25)*.33+x*.10;
      seal.rotation.x=-.14+Math.sin(elapsed*.36)*.10-y*.07;
      orbitA.ring.rotation.z=elapsed*.13-.44;orbitB.ring.rotation.z=-elapsed*.11+.55;
      orbitA.pivot.rotation.z=elapsed*.22+.8;orbitB.pivot.rotation.z=-elapsed*.18;
      positionField(elapsed);renderer.render(scene,camera);
    }
    if(!reduce){window.addEventListener('pointermove',move,{passive:true});raf=requestAnimationFrame(animate);}
    return()=>{
      cancelAnimationFrame(raf);observer.disconnect();window.removeEventListener('pointermove',move);
      canvas.removeEventListener('webglcontextlost',showFallback);canvas.removeEventListener('webglcontextrestored',showCanvas);
      if(container.contains(canvas))container.removeChild(canvas);if(fallback)fallback.style.visibility='visible';
      disposeEnvironment();
      const geometries=new Set(),materials=new Set();
      scene.traverse(obj=>{if(obj.geometry)geometries.add(obj.geometry);for(const mat of Array.isArray(obj.material)?obj.material:[obj.material])if(mat)materials.add(mat);});
      for(const g of geometries)g.dispose();for(const m of materials)m.dispose();renderer.dispose();
    };
  },[accent]);

  return <div className="km-geass-backdrop" aria-hidden="true" style={{'--geass-accent':accent,'--geass-bg':backdrop}}>
    <BackgroundFallback accent={accent}/>
    <div className="km-geass-backdrop-canvas" ref={mountRef}/>
    <div className="km-geass-backdrop-shade"/>
  </div>;
}

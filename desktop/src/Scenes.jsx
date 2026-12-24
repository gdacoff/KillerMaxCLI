import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";

/* Shared 3D wing geometry for the background and sidebar icon */
import { createGeassGeometry, createGeassMaterials, lightGeass, geassSvgPath, geassEnvironment, geassRim, makeGeassOrbit } from './geass.js';

export { default as SceneBackground } from "./SceneBackground.jsx";

function makeRenderer(options) {
  try { return new THREE.WebGLRenderer(options); }
  catch { return null; }
}

function GeassFallback({mini=false}) {
  const id=React.useId();
  return <svg className="km-geass-fallback" viewBox={mini?'-3.6 -3.6 7.2 7.2':'-3.7 -2.45 7.4 4.9'}
    width="100%" height="100%" aria-hidden="true" style={{position:'absolute',inset:0,pointerEvents:'none'}}>
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="100%"><stop stopColor="#ff637a"/><stop offset=".48" stopColor="#e92449"/><stop offset="1" stopColor="#aa062a"/></linearGradient></defs>
    {!mini && <ellipse cx="0" cy="0" rx="3.13" ry="1.98" fill="none" stroke="#92334b" opacity=".56" strokeWidth=".025"/>}
    <path d={geassSvgPath()} fill={`url(#${id})`}/>
  </svg>;
}

function mountGeassCanvas(container,renderer) {
  const canvas=renderer.domElement;
  const fallback=container.querySelector('.km-geass-fallback');
  const useCanvas=()=>{canvas.style.visibility='visible';if(fallback)fallback.style.visibility='hidden';};
  const useFallback=()=>{canvas.style.visibility='hidden';if(fallback)fallback.style.visibility='visible';};
  canvas.addEventListener('webglcontextlost',useFallback);
  canvas.addEventListener('webglcontextrestored',useCanvas);
  container.appendChild(canvas);
  useCanvas();
}

function releaseScene(scene, renderer) {
  scene.traverse(obj => {
    obj.geometry?.dispose();
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    materials.forEach(m => m?.dispose());
  });
  renderer.dispose();
}

// The default hero restores the orbital fragments, charged satellites and
// atmospheric embers of the original project, now with real reflected metal.
export function Scene3D() {
  const mountRef = useRef(null);
  useEffect(() => {
    const container=mountRef.current;
    if(!container)return;
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse=window.matchMedia('(pointer:coarse)').matches;
    const renderer=makeRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
    if(!renderer)return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
    renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.13;
    mountGeassCanvas(container,renderer);
    const scene=new THREE.Scene();
    const camera=new THREE.PerspectiveCamera(38,1,0.1,100);
    lightGeass(scene);
    const disposeEnvironment=geassEnvironment(renderer,scene);

    const root=new THREE.Group();
    scene.add(root);
    const crest=new THREE.Mesh(createGeassGeometry(),createGeassMaterials());
    crest.position.z=0.46;
    crest.add(geassRim());
    root.add(crest);

    const first=makeGeassOrbit(3.19,1.18,0.20,-0.18,{color:0xe9cdd5,opacity:0.68,count:2});
    const second=makeGeassOrbit(3.55,-0.86,0.07,0.44,{color:0xbd5068,opacity:0.52,count:1});
    first.ring.position.z=-0.83;
    second.ring.position.z=-1.52;
    root.add(first.ring,second.ring);

    const shards=[];
    const shardMat=new THREE.MeshPhysicalMaterial({
      color:0x160711,metalness:0.82,roughness:0.19,clearcoat:0.9,
      envMapIntensity:1.75,emissive:0x460818,emissiveIntensity:0.26,
    });
    const edgeMats=[
      new THREE.LineBasicMaterial({color:0xc24265,transparent:true,opacity:0.62}),
      new THREE.LineBasicMaterial({color:0xc9a0b7,transparent:true,opacity:0.42}),
    ];
    const probes=[
      [-3.02,1.60,-1.45,.38], [2.77,1.62,-1.12,.44],
      [-3.13,-1.01,-1.40,.26],[2.65,-0.87,-0.90,.32],
      [-1.65,-1.84,-1.5,.20],[1.24,2.1,-2.0,.22],
      [3.18,.7,-2.2,.25],[-2.08,.32,-1.9,.16],
      [1.65,-1.86,-1.9,.23],[-.71,2.1,-2.5,.16],
    ];
    for(const [i,p] of probes.entries()){
      const [x,y,z,size]=p;
      const geo=i%2===0?new THREE.IcosahedronGeometry(size,0):new THREE.OctahedronGeometry(size,0);
      const mesh=new THREE.Mesh(geo,shardMat);
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),edgeMats[i%2]));
      mesh.position.set(x,y,z);mesh.rotation.set(i*.65,i*.82,i*.41);
      mesh.userData={y,angle:i*.9};root.add(mesh);shards.push(mesh);
    }

    const count=coarse?65:120, positions=new Float32Array(count*3), colors=new Float32Array(count*3);
    const palette=[new THREE.Color(0xe74465),new THREE.Color(0xff9d91),new THREE.Color(0x9b729d)];
    for(let i=0;i<count;i++){
      const angle=i*2.39996323,r=2.1+(i%13)*.15;
      positions[i*3]=r*Math.cos(angle);positions[i*3+1]=r*.59*Math.sin(angle);positions[i*3+2]=-1.3-(i%6)*.22;
      const c=palette[i%3];colors.set([c.r,c.g,c.b],i*3);
    }
    const particleGeo=new THREE.BufferGeometry();
    particleGeo.setAttribute('position',new THREE.BufferAttribute(positions,3));
    particleGeo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    const particles=new THREE.Points(particleGeo,new THREE.PointsMaterial({size:0.043,vertexColors:true,
      transparent:true,opacity:.65,depthWrite:false,blending:THREE.AdditiveBlending}));
    root.add(particles);

    root.rotation.set(-0.09,0.19,-0.015);
    let raf=0,t0=performance.now();
    function resize(){
      const w=container.clientWidth,h=container.clientHeight;
      if(!w||!h)return;
      const aspect=w/h,visible=Math.max(4.75,7.7/aspect);
      camera.aspect=aspect;
      camera.position.set(0,0,visible/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov)/2)));
      camera.updateProjectionMatrix();renderer.setSize(w,h);
      renderer.render(scene,camera);
    }
    const observer=new ResizeObserver(resize);observer.observe(container);resize();
    function animate(now){
      const t=(now-t0)/1000;
      root.rotation.y=0.18+Math.sin(t*0.55)*0.245;
      root.rotation.x=-0.07+Math.sin(t*0.48)*0.125;
      root.position.y=Math.sin(t*0.77)*0.055;
      first.ring.rotation.z=t*.29-.18;
      second.ring.rotation.z=-t*.17+.44;
      first.pivot.rotation.z=t*.55+.9;second.pivot.rotation.z=-t*.42;
      particles.rotation.z=t*.034;
      for(const [i,m] of shards.entries()){
        m.rotation.set(i*.65+t*.14,i*.82-t*.17,i*.41+t*.09);
        m.position.y=m.userData.y+Math.sin(t*.8+m.userData.angle)*.08;
      }
      renderer.render(scene,camera);
      raf=requestAnimationFrame(animate);
    }
    if(!reduce)raf=requestAnimationFrame(animate);
    return()=>{
      cancelAnimationFrame(raf);observer.disconnect();
      if(container.contains(renderer.domElement))container.removeChild(renderer.domElement);
      disposeEnvironment();releaseScene(scene,renderer);
    };
  },[]);

  return <div className="km-scene" aria-hidden="true"><div ref={mountRef} style={{position:'relative',width:'100%',height:'100%'}}><GeassFallback /></div></div>;
}

// A recognisable crest even in the compact navigation slot (no orbit wire
// competing with the symbol, stable face-on composition at every frame).
export function MiniGeass3D() {
  const mountRef=useRef(null);
  useEffect(()=>{
    const el=mountRef.current;if(!el)return;
    const renderer=makeRenderer({alpha:true,antialias:true});
    if(!renderer)return;
    const scene=new THREE.Scene();
    const camera=new THREE.OrthographicCamera(-3.55,3.55,3.55,-3.55,0.1,50);
    camera.position.set(0,0,10);
    renderer.setSize(48,48);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
    renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.1;
    const dom=renderer.domElement;
    Object.assign(dom.style,{position:'absolute',left:'50%',top:'50%',transform:'translate(-50%, -50%)',pointerEvents:'none'});
    mountGeassCanvas(el,renderer);
    lightGeass(scene);
    const disposeEnvironment=geassEnvironment(renderer,scene);
    const crest=new THREE.Mesh(createGeassGeometry(0.19,32),createGeassMaterials());
    crest.rotation.y=0.16;
    crest.add(geassRim(0.19,{opacity:.78}));
    scene.add(crest);
    renderer.render(scene,camera);
    return()=>{if(el.contains(dom))el.removeChild(dom);disposeEnvironment();releaseScene(scene,renderer);};
  },[]);
  return <div ref={mountRef} aria-hidden="true" style={{position:'relative',width:'40px',height:'40px',flexShrink:0,overflow:'visible',filter:'drop-shadow(0 0 5px rgba(225,18,49,.33))'}}><GeassFallback mini /></div>;
}

export function BootSequence3D({ onComplete, bootText = "KILLERMAXCLI EXTERM", customMediaUrl }) {
  const mountRef = useRef(null);
  const [fadeOut, setFadeOut] = useState(false);
  const completeRef=useRef(onComplete);
  completeRef.current=onComplete;

  useEffect(() => {
    const finishTimer = setTimeout(() => setFadeOut(true), 2300);
    const doneTimer = setTimeout(() => completeRef.current(), 2750);
    return () => {
      clearTimeout(finishTimer);
      clearTimeout(doneTimer);
    };
  }, []);

  useEffect(() => {
    if (customMediaUrl) return;
    const container = mountRef.current;
    if (!container) return;

    let rafId;
    const w = window.innerWidth;
    const h = window.innerHeight;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0e0408, 0.04);

    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 200);
    camera.position.set(0, 0, 18);

    const renderer = makeRenderer({ antialias: true, alpha: false });
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x0e0408, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.3;
    mountGeassCanvas(container,renderer);

    scene.add(new THREE.AmbientLight(0x331018, 0.9));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(-4, 6, 8);
    scene.add(keyLight);

    const coreLight = new THREE.PointLight(0xff1e42, 0, 25, 2);
    coreLight.position.set(0, 0, 2.5);
    scene.add(coreLight);

    const centerGroup = new THREE.Group();
    scene.add(centerGroup);

    lightGeass(scene);
    const disposeEnvironment=geassEnvironment(renderer,scene);
    const bladeMesh = new THREE.Mesh(createGeassGeometry(0.31,48),createGeassMaterials());
    bladeMesh.add(geassRim());
    bladeMesh.scale.setScalar(0.001);
    bladeMesh.position.z=0.35;
    centerGroup.add(bladeMesh);

    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xeceff6, metalness: 0.95, roughness: 0.12 });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.022, 8, 160), chromeMat);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.016, 8, 160), chromeMat);
    ringA.scale.setScalar(4);
    ringB.scale.setScalar(5);
    centerGroup.add(ringA, ringB);

    const shards = [];
    const shardMat = new THREE.MeshPhysicalMaterial({ color: 0x14050b, metalness: 0.9, roughness: 0.15, clearcoat: 1 });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xe11231, transparent: true, opacity: 0.75 });

    for (let i = 0; i < 28; i++) {
      const geo = i % 2 === 0 ? new THREE.IcosahedronGeometry(0.42, 0) : new THREE.OctahedronGeometry(0.48, 0);
      const m = new THREE.Mesh(geo, shardMat);
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
      const angle = (i / 28) * Math.PI * 2;
      m.userData = {
        angle,
        startRadius: 14 + Math.random() * 12,
        startZ: 10 + Math.random() * 14,
        targetRadius: 4.5 + Math.random() * 8,
        targetZ: (Math.random() - 0.5) * 10 - 2,
        targetY: (Math.random() - 0.5) * 9,
      };
      scene.add(m);
      shards.push(m);
    }

    const t0 = performance.now();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - t0) / 1000;
      const p = Math.min(1, elapsed / 1.8);
      const easeOut = 1 - Math.pow(1 - p, 3);

      camera.position.z = 18 - easeOut * 9;
      centerGroup.position.x = easeOut * (w >= 1024 ? 1.4 : 0);

      const sealScale = Math.min(1, Math.max(0.001, (elapsed - 0.25) * 1.4));
      const sealEase = 1 - Math.pow(1 - sealScale, 3);
      bladeMesh.scale.setScalar(sealEase * 0.95);
      bladeMesh.rotation.y = (1 - sealEase) * Math.PI * 2 + Math.sin(elapsed) * 0.10;

      ringA.scale.setScalar(4 - easeOut * 3);
      ringA.rotation.set(0.85, 0.04, elapsed * 1.2); ringA.position.z=-3.3;
      ringB.scale.setScalar(5 - easeOut * 4);
      ringB.rotation.set(-0.62, 0.0, -elapsed * 1.0); ringB.position.z=-3.5;

      coreLight.intensity = Math.sin(p * Math.PI) * 12 + easeOut * 4;

      shards.forEach((s) => {
        const d = s.userData;
        const spinAngle = d.angle + (1 - easeOut) * 4.5;
        const r = d.startRadius + (d.targetRadius - d.startRadius) * easeOut;
        s.position.x = Math.cos(spinAngle) * r;
        s.position.y = Math.sin(spinAngle) * (r * 0.6) * (1 - easeOut * 0.4) + d.targetY * easeOut;
        s.position.z = d.startZ + (d.targetZ - d.startZ) * easeOut;
        s.rotation.x += 0.04;
        s.rotation.y += 0.05;
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      disposeEnvironment();releaseScene(scene, renderer);
    };
  }, [customMediaUrl]);

  return (
    <div
      onClick={onComplete}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 250,
        background: "#0e0408",
        opacity: fadeOut ? 0 : 1,
        pointerEvents: fadeOut ? "none" : "auto",
        transition: "opacity 0.45s ease",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
      }}
    >
      {customMediaUrl ? (
        customMediaUrl.startsWith("data:video") || /\.mp4|\.webm/i.test(customMediaUrl) ? (
          <video src={customMediaUrl} autoPlay muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <img src={customMediaUrl} alt="Boot" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        )
      ) : (
        <div ref={mountRef} style={{ position: "absolute", inset: 0 }}><GeassFallback /></div>
      )}

      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          marginTop: "38vh",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            font: "800 clamp(1.8rem, 4vw, 3.2rem)/1 var(--display)",
            letterSpacing: "0.1em",
            color: "var(--bone)",
            textShadow: "0 8px 32px rgba(0,0,0,0.9)",
          }}
        >
          {bootText}
        </div>
        <span className="state-badge" style={{ "--c": "var(--blood)", marginTop: "10px" }}>
          Сборка мульти-CLI ядра...
        </span>
      </div>
    </div>
  );
}


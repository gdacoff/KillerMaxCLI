import * as THREE from 'three';

// A mirrored, continuous Geass crest. Long swept wings and the open,
// downward centre keep the familiar bird-like silhouette readable at icon size.
export function geassShape() {
  const sh = new THREE.Shape();
  sh.moveTo(0, -1.65);
  sh.bezierCurveTo(0.02, -1.65, 0.045, -1.625, 0.075, -1.594);
  sh.lineTo(0.75, -0.91);
  sh.bezierCurveTo(0.875, -0.784, 0.905, -0.64, 0.861, -0.474);
  sh.lineTo(0.704, 0.048);
  sh.bezierCurveTo(0.676, 0.15, 0.706, 0.214, 0.836, 0.269);
  sh.bezierCurveTo(1.70, 0.617, 2.43, 1.05, 2.93, 1.625);
  sh.quadraticCurveTo(2.955, 1.654, 2.97, 1.622);
  sh.bezierCurveTo(2.39, 1.0, 1.49, 0.786, 0.449, 0.465);
  sh.bezierCurveTo(0.252, 0.404, 0.278, 0.267, 0.326, 0.106);
  sh.lineTo(0.488, -0.49);
  sh.bezierCurveTo(0.52, -0.611, 0.484, -0.673, 0.392, -0.763);
  sh.lineTo(0, -1.14);
  sh.lineTo(-0.392, -0.763);
  sh.bezierCurveTo(-0.484, -0.673, -0.52, -0.611, -0.488, -0.49);
  sh.lineTo(-0.326, 0.106);
  sh.bezierCurveTo(-0.278, 0.267, -0.252, 0.404, -0.449, 0.465);
  sh.bezierCurveTo(-1.49, 0.786, -2.39, 1.0, -2.97, 1.622);
  sh.quadraticCurveTo(-2.955, 1.654, -2.93, 1.625);
  sh.bezierCurveTo(-2.43, 1.05, -1.70, 0.617, -0.836, 0.269);
  sh.bezierCurveTo(-0.706, 0.214, -0.676, 0.15, -0.704, 0.048);
  sh.lineTo(-0.861, -0.474);
  sh.bezierCurveTo(-0.905, -0.64, -0.875, -0.784, -0.75, -0.91);
  sh.lineTo(-0.075, -1.594);
  sh.bezierCurveTo(-0.045, -1.625, -0.02, -1.65, 0, -1.65);
  sh.closePath();
  return sh;
}

export function createGeassGeometry(depth=0.31, curveSegments=44) {
  const geometry = new THREE.ExtrudeGeometry(geassShape(), {
    depth, bevelEnabled:true, bevelThickness:0.052, bevelSize:0.025,
    bevelSegments:5, curveSegments,
  });
  geometry.center();

  // Enamel colour is baked into the surface, so it remains vivid even without
  // a reflection environment. The dark edge faces and fine bevel give real depth.
  const positions=geometry.attributes.position;
  const colors=[];
  const base=new THREE.Color(0x560419);
  const mid=new THREE.Color(0xa30927);
  const upper=new THREE.Color(0xd5213d);
  const color=new THREE.Color();
  for(let i=0;i<positions.count;i++){
    const y=positions.getY(i);
    const t=THREE.MathUtils.clamp((y+1.65)/3.3,0,1);
    if(t<0.55)color.copy(base).lerp(mid,t/0.55);
    else color.copy(mid).lerp(upper,(t-0.55)/0.45);
    colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geometry;
}

export function createGeassMaterials({subtle=false}={}){
  const front=new THREE.MeshPhysicalMaterial({
    color:0xffffff, vertexColors:true, emissive:0x770013,
    emissiveIntensity:0.21, metalness:0.68, roughness:0.20,
    clearcoat:1, clearcoatRoughness:0.10, envMapIntensity:1.75,
    transparent:subtle, opacity:subtle?0.48:1,
  });
  const bevel=new THREE.MeshPhysicalMaterial({
    color:0xb91634, emissive:0x650015, emissiveIntensity:0.16,
    metalness:0.84, roughness:0.18, clearcoat:0.85,
    envMapIntensity:1.9, transparent:subtle, opacity:subtle?0.53:1,
  });
  return [front,bevel];
}

// Procedural photographer's studio: actual reflected soft-boxes on the
// clearcoat and metal. No remote HDR asset (works completely offline).
export function geassEnvironment(renderer,scene) {
  const environment=new THREE.Scene();
  environment.background=new THREE.Color(0x210611);
  const cards=[];
  const card=(color,w,h,position)=>{
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide}));
    mesh.position.set(...position);mesh.lookAt(0,0,0);environment.add(mesh);cards.push(mesh);
  };
  card(0xffd0c8,6,2.1,[-3.4,4.2,6]);
  card(0xec5373,1.15,7,[4,1.5,4.2]);
  card(0xffa4ac,7,0.65,[0,-3.6,4.8]);
  card(0xaa3853,3,7,[-5,0.5,-1]);
  const generator=new THREE.PMREMGenerator(renderer);
  const target=generator.fromScene(environment,0.045,0.1,30);
  scene.environment=target.texture;
  for(const mesh of cards){mesh.geometry.dispose();mesh.material.dispose();}
  generator.dispose();
  return ()=>{scene.environment=null;target.dispose();};
}

export function lightGeass(scene){
  scene.add(new THREE.HemisphereLight(0xffdad9,0x27000e,0.8));
  const key=new THREE.DirectionalLight(0xffdac7,3.8);
  key.position.set(-4,6,9);scene.add(key);
  const rim=new THREE.DirectionalLight(0xff3055,2.0);
  rim.position.set(6,0.5,4);scene.add(rim);
  const side=new THREE.PointLight(0xff536c,13,16,2);
  side.position.set(-3.4,-1.0,2.8);scene.add(side);
}

// A fine front-boundary reflection, not an EdgesGeometry wireframe across
// the face. The illuminated bevel is actual extruded metal behind this rim.
export function geassRim(depth=0.31,{opacity=0.63,color=0xff7185}={}) {
  const points=geassShape().getPoints(16).map(p=>new THREE.Vector3(p.x,p.y,depth/2+0.053));
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false,blending:THREE.AdditiveBlending}));
}

export function makeGeassOrbit(radius,rx,ry,rz,{color=0xc9a3a9,opacity=0.72,count=1}={}){
  const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,0.018,10,160),
    new THREE.MeshPhysicalMaterial({color,metalness:0.65,roughness:0.22,clearcoat:0.7,
      emissive:0x3e1424,emissiveIntensity:0.7,transparent:true,opacity}));
  ring.rotation.set(rx,ry,rz);
  const pivot=new THREE.Group();
  ring.add(pivot);
  for(let i=0;i<count;i++){
    const angle=i*Math.PI*2/count;
    const gem=new THREE.Mesh(new THREE.SphereGeometry(0.065,12,10),
      new THREE.MeshBasicMaterial({color:i%2?0xf9b6ad:0xff546f}));
    gem.position.set(radius*Math.cos(angle),radius*Math.sin(angle),0);
    pivot.add(gem);
  }
  return {ring,pivot};
}

// Same curve data powers the non-WebGL icon, so the two cannot drift apart.
export function geassSvgPath() {
  const shape=geassShape();
  const point=({x,y})=>x+' '+(-y);
  const first=shape.curves[0].getPoint(0);
  return 'M '+point(first)+' '+shape.curves.map(c=>{
    if(c.isCubicBezierCurve || c.type==='CubicBezierCurve')return 'C '+point(c.v1)+' '+point(c.v2)+' '+point(c.v3);
    if(c.isQuadraticBezierCurve || c.type==='QuadraticBezierCurve')return 'Q '+point(c.v1)+' '+point(c.v2);
    return 'L '+point(c.getPoint(1));
  }).join(' ')+' Z';
}

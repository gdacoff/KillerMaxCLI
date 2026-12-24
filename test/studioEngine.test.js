import test from 'node:test';
import assert from 'node:assert/strict';
import {layer, solid, preset, normalizeScene, fits, MAX_SCENE_LAYERS, sceneLimits, inspectGLB} from '../desktop/src/studio/scene.js';

test('large scene retains every layer including many solids',()=>{
  const kinds=['ribbon','prism','cube','sphere','cylinder','torus'];
  const layers=Array.from({length:MAX_SCENE_LAYERS},(_,i)=>layer(kinds[i%kinds.length],{x:-200,y:300,size:500,stretchX:250,stretchY:50}));
  assert.ok(layers.every(l=>solid(l.kind)));
  assert.ok(fits(layers));
  const result=normalizeScene({...preset(),layers});
  assert.deepEqual(result.layers,layers);
  assert.throws(()=>normalizeScene({...preset(),layers:[...layers,layer('stars')]}));
});
test('transform defaults, bounds, multiline text and unique persistent IDs',()=>{
  const doc=preset();
  doc.layers=[layer('text',{id:'same',x:9999,y:-9999,size:9000,stretchX:0,stretchY:1000,text:'line one\nline two\n'.repeat(12)}),layer('cube',{id:'same'})];
  const clean=normalizeScene(doc);
  assert.equal(clean.layers[0].id,'same');
  assert.notEqual(clean.layers[1].id,'same');
  assert.equal(clean.layers[0].x,sceneLimits.x[1]);
  assert.equal(clean.layers[0].y,sceneLimits.y[0]);
  assert.equal(clean.layers[0].size,sceneLimits.size[1]);
  assert.equal(clean.layers[0].stretchX,sceneLimits.stretchX[0]);
  assert.equal(clean.layers[0].stretchY,sceneLimits.stretchY[1]);
  assert.equal(clean.layers[0].text,doc.layers[0].text);
  assert.equal(clean.layers[1].stretchX,100);
  assert.deepEqual(normalizeScene(clean),clean);
});
test('invalid file layers remain rejected; external GLB URI remains rejected',()=>{
  assert.throws(()=>normalizeScene({...preset(),layers:[layer('model',{src:'https://example.com/remote.glb'})]}));
  const data=JSON.stringify({buffers:[{uri:'https://example.com/model.bin'}],meshes:[{}],scenes:[{}]});
  const binary=new Uint8Array(20+data.length);
  const view=new DataView(binary.buffer);
  for(const [offset,n] of [[0,0x46546c67],[4,2],[8,binary.length],[12,data.length],[16,0x4e4f534a]])view.setUint32(offset,n,true);
  binary.set(new TextEncoder().encode(data),20);
  assert.throws(()=>inspectGLB(binary.buffer));
});

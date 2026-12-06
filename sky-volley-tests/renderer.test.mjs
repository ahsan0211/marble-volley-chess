import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../docs/sky-volley/vendor/three.module.js';

// The browser import map resolves `three`; use that same vendored module here.
const source=(await readFile(new URL('../docs/sky-volley/software-renderer.js',import.meta.url),'utf8')).replace("'three'",JSON.stringify(new URL('../docs/sky-volley/vendor/three.module.js',import.meta.url).href));
const {SoftwareRenderer}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
function canvasStub(){
 const calls={paths:0,uploads:0,composites:0,radial:0};
 const gradient={addColorStop(){}};
 const ctx={setTransform(){},fillRect(){},save(){},restore(){},translate(){},scale(){},createLinearGradient(){return gradient;},createRadialGradient(){calls.radial++;return gradient;},createImageData(w,h){return{width:w,height:h,data:new Uint8ClampedArray(w*h*4)};},putImageData(){calls.uploads++;},drawImage(){calls.composites++;},beginPath(){calls.paths++;}};
 return{width:0,height:0,calls,getContext(){return ctx;},ownerDocument:{createElement(){return canvasStub();}}};
}
function setup(){const canvas=canvasStub(),renderer=new SoftwareRenderer({canvas});renderer.setSize(64,64);const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);camera.position.z=5;camera.lookAt(0,0,0);return{renderer,scene,camera,canvas};}
function triangle(color='red',z=0,side=THREE.FrontSide,opacity=1){
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([-.8,-.8,z,.8,-.8,z,0,.8,z],3));
 return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,side,opacity,transparent:opacity<1}));
}
function pixel(r,x=0,y=0){const px=Math.floor((x*.5+.5)*r.rw),py=Math.floor((-y*.5+.5)*r.rh),k=(py*r.rw+px)*4;return Array.from(r.image.data.subarray(k,k+4));}

test('opaque depth is per pixel, including intersecting triangles and draw order',()=>{
 const {renderer:r,scene:s,camera:c}=setup(),red=triangle('red');red.geometry.attributes.position.setZ(0,-1);red.geometry.attributes.position.setZ(1,-1);red.geometry.attributes.position.setZ(2,1);
 s.add(red,triangle('blue'));r.render(s,c);assert.deepEqual(pixel(r,0,.4),[255,0,0,255]);assert.deepEqual(pixel(r,0,-.5),[0,0,255,255]);
 s.children.reverse();r.render(s,c);assert.deepEqual(pixel(r,0,.4),[255,0,0,255]);assert.deepEqual(pixel(r,0,-.5),[0,0,255,255]);
});
test('transparent faces blend over opaque depth and are hidden behind it',()=>{
 const {renderer:r,scene:s,camera:c}=setup();s.add(triangle('red',1,THREE.FrontSide,.5),triangle('lime',-1,THREE.FrontSide,.8),triangle('blue'));
 r.render(s,c);assert.deepEqual(pixel(r),[128,0,128,255]);
 s.remove(s.children[2]);r.render(s,c);const p=pixel(r);assert.ok(p[0]>100&&p[1]>50&&p[3]>200&&p[3]<255);
});
test('shared transparent triangle edges do not produce a dark or doubled seam',()=>{
 const {renderer:r,scene:s,camera:c}=setup();s.add(new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),new THREE.MeshBasicMaterial({color:'red',transparent:true,opacity:.5})));
 r.render(s,c);for(let i=-.5;i<.6;i+=.1)assert.equal(pixel(r,i,i)[3],128);
});
test('ring holes and transparent trail spheres retain their geometry and alpha',()=>{
 const {renderer:r,scene:s,camera:c}=setup(),ring=new THREE.Mesh(new THREE.RingGeometry(.3,.5,40),new THREE.MeshBasicMaterial({color:'#16a58c',transparent:true,opacity:.8,side:THREE.DoubleSide}));s.add(ring);
 r.render(s,c);assert.equal(pixel(r)[3],0);assert.equal(pixel(r,.4,0)[3],204);assert.equal(r.stats.triangles,80);
 const trail=new THREE.Mesh(new THREE.SphereGeometry(.15,8,6),new THREE.MeshBasicMaterial({color:'#ffd966',transparent:true,opacity:.3}));s.add(trail);r.render(s,c);assert.ok(pixel(r)[3]>0&&pixel(r)[3]<100);assert.equal(r.stats.triangles,160);
});
test('front, back, and double sided materials honor winding',()=>{
 const {renderer:r,scene:s,camera:c}=setup(),m=triangle();s.add(m);r.render(s,c);assert.equal(pixel(r)[3],255);
 m.material.side=THREE.BackSide;r.render(s,c);assert.equal(pixel(r)[3],0);
 m.material.side=THREE.DoubleSide;r.render(s,c);assert.equal(pixel(r)[3],255);
 const p=m.geometry.attributes.position;for(let k=0;k<3;k++){const a=p.array[k];p.array[k]=p.array[k+3];p.array[k+3]=a;}p.needsUpdate=true;
 m.material.side=THREE.FrontSide;r.render(s,c);assert.equal(pixel(r)[3],0);m.material.side=THREE.BackSide;r.render(s,c);assert.equal(pixel(r)[3],255);
});
test('resize and pixel ratio allocate the matching antialias surface and invalidate projection',()=>{
 const {renderer:r,scene:s,camera:c,canvas}=setup();s.add(triangle());r.render(s,c);r.render(s,c);assert.equal(r.stats.projectedVertices,0);
 r.setPixelRatio(2);r.setSize(80,40);r.render(s,c);assert.equal(canvas.width,100);assert.equal(canvas.height,50);assert.equal(r.rw,200);assert.equal(r.rh,100);assert.equal(r.image.data.length,80000);assert.equal(r.stats.projectedVertices,3);assert.deepEqual(pixel(r),[255,0,0,255]);
 assert.equal(canvas.calls.paths,0);assert.equal(canvas.calls.composites,3);assert.equal(r.surface.calls.uploads,3);
});
test('normal, material, position, and index changes invalidate only their cached data',()=>{
 const {renderer:r,scene:s,camera:c}=setup(),m=triangle('white');m.material=new THREE.MeshStandardMaterial({color:'white'});m.geometry.setAttribute('normal',new THREE.Float32BufferAttribute([0,1,0,0,1,0,0,1,0],3));s.add(m);
 r.render(s,c);const lit=pixel(r)[0];r.render(s,c);assert.equal(r.stats.projectedVertices,0);
 const n=m.geometry.attributes.normal;for(let i=0;i<3;i++)n.setY(i,-1);n.needsUpdate=true;r.render(s,c);assert.ok(pixel(r)[0]<lit-40);
 m.material.color.set('blue');r.render(s,c);assert.equal(pixel(r)[0],0);assert.ok(pixel(r)[2]>0);
 const p=m.geometry.attributes.position;for(let i=0;i<3;i++)p.setX(i,p.getX(i)+3);p.needsUpdate=true;r.render(s,c);assert.equal(pixel(r)[3],0);assert.equal(r.stats.projectedVertices,3);
 for(let i=0;i<3;i++)p.setX(i,p.getX(i)-3);p.needsUpdate=true;m.geometry.setIndex([0,1,2]);r.render(s,c);assert.equal(pixel(r)[3],255);
 m.geometry.index.setX(0,1);m.geometry.index.setX(1,0);m.geometry.index.needsUpdate=true;r.render(s,c);assert.equal(pixel(r)[3],0);
});
test('near-plane crossing triangles are clipped rather than discarded',()=>{
 const {renderer:r,scene:s}=setup(),c=new THREE.PerspectiveCamera(60,1,1,10),m=triangle();c.position.set(0,0,0);c.lookAt(0,0,-1);
 m.geometry.attributes.position.setXYZ(0,-.8,-.8,-2);m.geometry.attributes.position.setXYZ(1,.8,-.8,-2);m.geometry.attributes.position.setXYZ(2,0,.2,-.5);s.add(m);r.render(s,c);
 assert.ok(r.image.data.some((v,i)=>i%4===3&&v===255));assert.equal(r.stats.triangles,1);
 m.geometry.attributes.position.setZ(2,0);m.geometry.attributes.position.needsUpdate=true;r.render(s,c);assert.ok(r.image.data.some((v,i)=>i%4===3&&v===255));
});
test('soft shadows retain a fading ellipse and respect foreground depth',()=>{
 const {renderer:r,scene:s,camera:c}=setup();c.position.set(0,5,0);c.up.set(0,0,-1);c.lookAt(0,0,0);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({color:'white'}));floor.rotation.x=-Math.PI/2;s.add(floor);
 const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({opacity:.8,transparent:true}));shadow.userData.softShadow=.65;shadow.position.y=.03;s.add(shadow);r.render(s,c);
 const center=pixel(r)[0],edge=pixel(r,.55,0)[0];assert.ok(center<edge&&edge<255);assert.equal(pixel(r,.9,0)[0],255);
 const cover=new THREE.Mesh(new THREE.PlaneGeometry(.3,.3),new THREE.MeshBasicMaterial({color:'red'}));cover.rotation.x=-Math.PI/2;cover.position.y=.2;s.add(cover);r.render(s,c);assert.deepEqual(pixel(r),[255,0,0,255]);
});
test('cloud gradients remain visible independently of skipped cloud geometry',()=>{
 const {renderer:r,scene:s,camera:c,canvas}=setup(),cloud=new THREE.Group();cloud.userData.cloud=true;cloud.userData.skipCPU=true;cloud.add(new THREE.Mesh(new THREE.SphereGeometry(.3),new THREE.MeshBasicMaterial()));s.add(cloud);
 r.render(s,c);assert.equal(canvas.calls.radial,1);assert.equal(r.stats.triangles,0);assert.equal(canvas.calls.composites,1);
});

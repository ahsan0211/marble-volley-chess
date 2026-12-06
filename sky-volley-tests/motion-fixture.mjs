import {readFileSync} from 'node:fs';
import * as T from '../docs/sky-volley/vendor/three.module.js';
import {preparePlayer,animatePlayer} from '../docs/sky-volley/presentation.js';
import {createMatch,MOVEMENT} from '../docs/sky-volley/physics.js';
const bytes=readFileSync(new URL('../docs/sky-volley/assets/sky-volley.glb',import.meta.url));
const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
export function exportedRig(index=0){
 const build=n=>{const a=gltf.nodes[n],o=a.mesh===undefined?new T.Group():new T.Mesh();o.name=a.name||'';if(a.translation)o.position.fromArray(a.translation);if(a.rotation)o.quaternion.fromArray(a.rotation);if(a.scale)o.scale.fromArray(a.scale);for(const c of a.children||[])o.add(build(c));return o;};
 const name=['PLAYER_MINT','PLAYER_MINT_ALT','PLAYER_CORAL','PLAYER_CORAL_ALT'][index],m=build(gltf.nodes.findIndex(n=>n.name===name));
 m.scale.setScalar(index%2?.96:1);preparePlayer(m,index);return m;
}
// Controlled motion probes, not a replacement physics simulation. Real rally
// coverage lives in movement.test.mjs and the existing physics/control suites.
export function motionFrames(kind,index=0,rate=60){
 const model=exportedRig(index),fall=kind.startsWith('fall-'),direction=kind.slice(5),team=index<2?0:1,face=team===0?Math.PI:0;
 const local=direction==='left'?[-1,0]:direction==='right'?[1,0]:direction==='backward'?[0,-1]:[0,1];
 const dx=local[0]*Math.cos(face)+local[1]*Math.sin(face),dz=-local[0]*Math.sin(face)+local[1]*Math.cos(face);
 const begin=fall?0:-.25,hit=fall?.15:0,result=[],baseZ=team===0?5:-5;
 for(let frame=0;frame<=Math.ceil((1.12-begin)*rate);frame++){
  const age=begin+frame/rate,s=createMatch('local'),p=s.players[index],contactAge=age-hit;
  Object.assign(p,{x:fall?dx*MOVEMENT.dive*Math.min(.28,age):0,z:baseZ+(fall?dz*MOVEMENT.dive*Math.min(.28,age):0),y:kind==='spike'?Math.max(0,.85+1.2*age-8.5*age*age):0,dx:fall&&age<.28?dx:0,dz:fall&&age<.28?dz:0,pose:contactAge>=0?Math.max(0,.55-contactAge*2):0,poseKind:fall?'bump':kind,lobBuffer:kind==='set'&&age<0?.3:0,dive:fall?Math.max(0,.28-age):0,diveCooldown:fall?Math.max(0,1.1-age):0});
  p.motion={};if(fall)p.motion.dive={t:2,dx,dz,direction,facing:face};
  const point=fall?{x:dx*(MOVEMENT.dive*hit+1.55),y:.9,z:baseZ+dz*(MOVEMENT.dive*hit+1.55)}:{x:.18,y:kind==='spike'?3.4:kind==='bump'?2.45:2.6,z:baseZ+Math.cos(face)*.6};
  const stroke={id:1,kind:fall?'bump':kind,player:index,t:2+hit,...point,vx:0,vy:10,vz:Math.cos(face)*7,incoming:{vx:0,vy:-5,vz:0}};
  if(contactAge>=-1e-8)p.motion.stroke=stroke;
  Object.assign(s,{t:2+age,phase:'rally',last:contactAge>=0?index:(team===0?2:0),contact:contactAge>=0?stroke:null,
   ball:{...point,x:point.x,y:contactAge<0?point.y-5*contactAge:point.y+10*contactAge-6.5*contactAge*contactAge,z:point.z+(contactAge>0?stroke.vz*contactAge:0),vx:0,vy:contactAge<0?-5:10-13*contactAge,vz:contactAge<0?0:stroke.vz}});
  animatePlayer(model,p,s,1/rate,index);model.updateMatrixWorld(true);
  const saved=model.userData;model.userData={};const snapshot=model.clone(true);model.userData=saved;const rotation=snapshot.quaternion.clone();preparePlayer(snapshot,index);snapshot.quaternion.copy(rotation);snapshot.userData.action={...saved.action};snapshot.updateMatrixWorld(true);
  result.push({t:age,phase:saved.action.phase,state:s,model:snapshot});
 }
 return result;
}
export function surfaceDistance(model,name,point){return model.userData.rig[name].getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(point.x,point.y,point.z));}
export function soleHeights(model){const r=model.userData.rig;return ['L','R'].flatMap(side=>[-.15,.15].flatMap(x=>[-.12,.29].map(z=>r['Shin'+side].localToWorld(new T.Vector3(x,-.555,z)).y)));}

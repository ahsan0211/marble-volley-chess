import {writeFileSync} from 'node:fs';
import * as T from '../docs/sky-volley/vendor/three.module.js';
import {motionFrames,soleHeights,surfaceDistance,exportedRig} from './motion-fixture.mjs';
import {createMatch,step} from '../docs/sky-volley/physics.js';
import {animatePlayer} from '../docs/sky-volley/presentation.js';
const round=x=>Math.round(x*10000)/10000;
const result={method:'Actual exported Blender joint transforms, sampled by runtime animatePlayer at 120 Hz. Controlled probes plus real input-driven physics saves. Court units, seconds and degrees; not athlete motion capture.',clips:[],realSaves:[]};
for(const kind of ['fall-left','fall-right','fall-forward','fall-backward','set','bump','spike'])for(let i=0;i<4;i++){
 const frames=motionFrames(kind,i,120),fall=kind.startsWith('fall-'),hit=frames.reduce((a,b)=>Math.abs(a.t-(fall?.15:0))<Math.abs(b.t-(fall?.15:0))?a:b);
 let maxRootDelta=0,maxTiltRate=0,minHead=Infinity,elbowRange=[180,0],kneeRange=[180,0];
 for(let j=0;j<frames.length;j++){
  const f=frames[j];minHead=Math.min(minHead,f.model.userData.rig.Head.getWorldPosition(new T.Vector3()).y-.49);
  const r=f.model.userData.rig;
  for(const side of ['L','R']){
   const bend=(a,b,c)=>b.clone().sub(a).angleTo(c.clone().sub(b))*180/Math.PI;
   const elbow=bend(r['Arm'+side].getWorldPosition(new T.Vector3()),r['Forearm'+side].getWorldPosition(new T.Vector3()),r['Hand'+side].getWorldPosition(new T.Vector3()));
   const knee=bend(r['Leg'+side].getWorldPosition(new T.Vector3()),r['Shin'+side].getWorldPosition(new T.Vector3()),r['Shin'+side].localToWorld(new T.Vector3(0,-.562,.08)));
   elbowRange=[Math.min(elbowRange[0],elbow),Math.max(elbowRange[1],elbow)];kneeRange=[Math.min(kneeRange[0],knee),Math.max(kneeRange[1],knee)];
  }
  if(!j)continue;const prev=frames[j-1],p=f.state.players[i],q=prev.state.players[i];
  const delta=f.model.position.clone().sub(prev.model.position).sub(new T.Vector3(p.x-q.x,p.y-q.y,p.z-q.z));
  maxRootDelta=Math.max(maxRootDelta,delta.length());
  maxTiltRate=Math.max(maxTiltRate,Math.hypot(f.model.rotation.x-prev.model.rotation.x,f.model.rotation.z-prev.model.rotation.z)/(f.t-prev.t)*180/Math.PI);
 }
 const socket=kind==='bump'?'BumpContact':'PalmContact',sides=fall?[kind==='fall-left'?'L':'R']:kind==='spike'?['R']:['L','R'];
 result.clips.push({kind,player:i,phases:[...new Set(frames.map(f=>f.phase))],
  contactSurfaceError:round(Math.max(...sides.map(side=>Math.abs(surfaceDistance(hit.model,socket+side,hit.state.contact)-.335)))),
  minSoleHeight:round(Math.min(...frames.flatMap(f=>soleHeights(f.model)))),minHeadClearance:round(minHead),
  maxVisualRootStep120Hz:round(maxRootDelta),maxBodyTiltDegreesPerSecond:round(maxTiltRate),
  elbowFlexDegrees:elbowRange.map(round),kneeFlexDegrees:kneeRange.map(round),
  endTiltDegrees:round(Math.hypot(frames.at(-1).model.rotation.x,frames.at(-1).model.rotation.z)*180/Math.PI)});
}
for(const index of [0,2])for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
 const s=createMatch('local'),p=s.players[index],model=exportedRig(index);Object.assign(p,{x:0,z:index===0?(dz>0?3:7):(dz<0?-3:-7)});
 s.phase='rally';s.rally=2;s.last=index===0?2:0;s.side=1-p.team;s.ball={x:p.x+dx*3.2,y:1.5,z:p.z+dz*3.2,vx:0,vy:-3,vz:0};
 let recorded=false;
 for(let n=0;n<160;n++){
  s.players.forEach((q,j)=>{if(j!==index)q.cool=5;});step(s,1/120,{[index]:{x:n<34?dx:0,z:n<34?dz:0,dive:n===0}});animatePlayer(model,p,s,1/120,index);
  if(!recorded&&s.contact?.player===index){recorded=true;const d=p.motion.dive.direction;result.realSaves.push({player:index,direction:d,contactAge:round(s.t-p.motion.dive.t),ballHeight:round(s.contact.y),surfaceError:round(Math.abs(surfaceDistance(model,'PalmContact'+(d==='left'?'L':'R'),s.contact)-.335))});}
 }
}
result.summary={clipCount:result.clips.length,realSaves:result.realSaves.length,maxContactSurfaceError:Math.max(...result.clips.map(r=>r.contactSurfaceError),...result.realSaves.map(r=>r.surfaceError)),minFallSoleHeight:Math.min(...result.clips.filter(c=>c.kind.startsWith('fall-')).map(c=>c.minSoleHeight)),maxVisualRootStep120Hz:Math.max(...result.clips.map(c=>c.maxVisualRootStep120Hz))};
if(process.argv.includes('--write'))writeFileSync(new URL('../art/motion-measurements.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));

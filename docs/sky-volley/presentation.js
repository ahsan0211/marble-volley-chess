import * as THREE from './vendor/three.module.js';
import { clamp } from './physics.js';
import { contactPlan } from './contact-motion.js';
import { ACTIONS, movementPlan, ease } from './movement.js';
const damp=(a,b,dt,speed=16)=>THREE.MathUtils.lerp(a,b,1-Math.exp(-speed*dt));
const angle=(a,b,dt)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*(1-Math.exp(-12*dt));
export function preparePlayer(model,index){
 const names=['Torso','Head','ArmL','ArmR','ForearmL','ForearmR','LegL','LegR','ShinL','ShinR','EyeL','EyeR','HandL','HandR','FingersL','FingersR','PalmContactL','PalmContactR','BumpContactL','BumpContactR'];
 const rig={};model.traverse(o=>{if(!o.isMesh)for(const name of names)if(new RegExp('^'+name+'(?:[_.]?\\d+)?$').test(o.name))rig[name]=o;});
 model.rotation.order='YXZ';model.userData.rig=rig;model.userData.wasY=0;model.userData.land=0;model.userData.run=0;model.userData.index=index;
 model.userData.stroke=null;model.userData.time=-1;model.userData.reach=new THREE.Vector3();
 model.userData.renderTime=-1;
 model.rotation.y=index<2?Math.PI:0;
}

// Analytic two-bone IK: fixed limb lengths, a stable anatomical bend plane, no scaling.
// The endpoint is a real Blender surface socket, not the wrist pivot or ball centre.
function reachLimb(upper,lower,endpoint,target,pole,weight){
 upper.updateWorldMatrix(true,true);
 const origin=upper.getWorldPosition(new THREE.Vector3()),joint=lower.getWorldPosition(new THREE.Vector3());
 const end=lower.localToWorld(endpoint.clone()),a=origin.distanceTo(joint),b=joint.distanceTo(end);
 if(a<1e-6||b<1e-6)return;
 const direction=target.clone().sub(origin),distance=direction.length();if(distance<1e-6)return;
 direction.multiplyScalar(1/distance);
 const d=clamp(distance,Math.abs(a-b)+.0001,a+b-.0001);
 const along=(a*a-b*b+d*d)/(2*d),height=Math.sqrt(Math.max(0,a*a-along*along));
 let bend=pole.clone().addScaledVector(direction,-pole.dot(direction));
 if(bend.lengthSq()<1e-6)bend=new THREE.Vector3(1,0,0).addScaledVector(direction,-direction.x);
 bend.normalize();
 const elbow=origin.clone().addScaledVector(direction,along).addScaledVector(bend,height);
 const inverse=upper.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
 const desired=elbow.clone().sub(origin).applyQuaternion(inverse).normalize();
 const upperQ=new THREE.Quaternion().setFromUnitVectors(lower.position.clone().normalize(),desired);
 const previousUpper=upper.quaternion.clone(),previousLower=lower.quaternion.clone();
 upper.quaternion.copy(upperQ);upper.updateWorldMatrix(true,true);
 const localTarget=upper.worldToLocal(target.clone()).sub(lower.position).normalize();
 const lowerQ=new THREE.Quaternion().setFromUnitVectors(endpoint.clone().normalize(),localTarget);
 upper.quaternion.copy(previousUpper).slerp(upperQ,weight);
 lower.quaternion.copy(previousLower).slerp(lowerQ,weight);
 upper.updateWorldMatrix(true,true);
}

function contactPose(m,p,plan,fall){
 const r=m.userData.rig,w=plan.weight,kind=plan.kind,diving=p.dive>0||!!fall,overhead=kind==='set'||kind==='lob',single=kind==='spike'||kind==='roll'||kind==='serve';
 const right=new THREE.Vector3(Math.cos(m.rotation.y),0,-Math.sin(m.rotation.y));
 const forward=new THREE.Vector3(Math.sin(m.rotation.y),0,Math.cos(m.rotation.y));
 const center=new THREE.Vector3(plan.point.x,plan.point.y,plan.point.z);
 for(const side of ['L','R']){
  const sign=side==='L'?-1:1,arm=r['Arm'+side],forearm=r['Forearm'+side],hand=r['Hand'+side],fingers=r['Fingers'+side];
  if(!hand)continue;
  if(single&&side==='L'||fall&&fall.direction!=='forward'&&side!==fall.lead)continue;
  hand.rotation.set(overhead?-.35:single?-.12:.12,overhead?sign*.24:0,overhead?-sign*.16:0);
  fingers.rotation.x=overhead?-.32+.32*(plan.extension||0):single?-.08:.38;
  fingers.rotation.z=overhead?sign*.08:0;
  const socket=r[(single||overhead||diving?'PalmContact':'BumpContact')+side];
  const target=center.clone();
  if(diving)target.addScaledVector(right,sign*.14).addScaledVector(forward,-.26).add(new THREE.Vector3(0,-.15,0));
  else if(overhead)target.addScaledVector(right,sign*.21).addScaledVector(forward,-.19).add(new THREE.Vector3(0,-.16,0));
  else if(single)target.addScaledVector(forward,-.32);
  else target.addScaledVector(right,sign*.16).addScaledVector(forward,-.10).add(new THREE.Vector3(0,-.27,0));
  m.updateWorldMatrix(true,true);
  const endpoint=forearm.worldToLocal(socket.getWorldPosition(new THREE.Vector3()));
  const pole=right.clone().multiplyScalar(sign*(overhead?.85:.38)).addScaledVector(forward,single?-.45:.15).add(new THREE.Vector3(0,-.65,0));
  reachLimb(arm,forearm,endpoint,target,pole,w);
  if(single||overhead||diving){
   // Keep the palm (local +Z) toward the ball and fingers upward. Re-solve the
   // elbow after wrist rotation because the surface socket is offset from it.
   const normal=center.clone().sub(target).normalize();
   const y=new THREE.Vector3(0,-1,0).addScaledVector(normal,normal.y).normalize();
   const x=new THREE.Vector3().crossVectors(y,normal).normalize();y.crossVectors(normal,x);
   const worldQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,normal));
   for(let n=0;n<4;n++){
    hand.quaternion.copy(forearm.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(worldQ));
    m.updateWorldMatrix(true,true);
    const surface=forearm.worldToLocal(socket.getWorldPosition(new THREE.Vector3()));
    reachLimb(arm,forearm,surface,target,pole,w);
   }
  }
 }
 // A receiving stance has bent knees and planted shoes, including deep low saves.
 if(p.y<.08&&!fall){
  for(const side of ['L','R']){
   const diving=p.dive>0,sign=side==='L'?-1:1,target=new THREE.Vector3(m.position.x,diving?.12:.015,m.position.z).addScaledVector(right,sign*(.29+(plan.lunge?.10:0))).addScaledVector(forward,diving?-.1:sign*.12+.08);
   const pole=diving?new THREE.Vector3(0,1,0).addScaledVector(forward,-.3):forward.clone();
   reachLimb(r['Leg'+side],r['Shin'+side],new THREE.Vector3(0,-.562,.08),target,pole,w);
  }
 }
}

// Floor support is solved on the same Blender rig as the contact IK. During a
// fall the spare palm braces; legs tuck, then shoes replant for the push to stand.
function floorSupport(m,p,fall,plan){
 const r=m.userData.rig;
 m.updateWorldMatrix(true,true);
 let min=Math.min(r.Head.getWorldPosition(new THREE.Vector3()).y-.49,
  r.Torso.localToWorld(new THREE.Vector3(0,.30,0)).y-.34);
 for(const side of ['L','R']){
  const shin=r['Shin'+side];
  for(const x of [-.15,.15])for(const z of [-.12,.29])min=Math.min(min,shin.localToWorld(new THREE.Vector3(x,-.555,z)).y);
 }
 if(min<.012)m.position.y+=.012-min;
 if(!fall)return;
 const right=new THREE.Vector3(Math.cos(fall.facing),0,-Math.sin(fall.facing)),forward=new THREE.Vector3(Math.sin(fall.facing),0,Math.cos(fall.facing));
 const recovery=ease((fall.age-.45)/.34);
 if(recovery>0)for(const side of ['L','R']){
  const sign=side==='L'?-1:1,target=new THREE.Vector3(m.position.x,.02,m.position.z).addScaledVector(right,sign*.30).addScaledVector(forward,sign*.16);
  reachLimb(r['Leg'+side],r['Shin'+side],new THREE.Vector3(0,-.562,.08),target,forward,recovery);
 }
 // The shoe has width and depth; checking only its central socket lets a tilted
 // toe clip during the rise. Recheck all four sole corners after leg IK.
 m.updateWorldMatrix(true,true);let sole=Infinity;
 for(const side of ['L','R'])for(const x of [-.15,.15])for(const z of [-.12,.29])sole=Math.min(sole,r['Shin'+side].localToWorld(new THREE.Vector3(x,-.555,z)).y);
 if(sole<.012)m.position.y+=.012-sole;
 m.updateWorldMatrix(true,true);
 if(fall.brace>0){
  const side=fall.lead==='L'?'R':'L',sign=side==='L'?-1:1,forearm=r['Forearm'+side],socket=r['PalmContact'+side];
  // Follow the shoulder projection, not the pelvis: a supporting hand belongs
  // below the upper body, including during a backward side roll.
  const shoulder=r['Arm'+side].getWorldPosition(new THREE.Vector3()),target=shoulder.clone();
  target.y=.09;target.addScaledVector(right,sign*.18).addScaledVector(forward,.12);
  const endpoint=forearm.worldToLocal(socket.getWorldPosition(new THREE.Vector3()));
  const weight=fall.brace*(plan&&fall.direction==='forward'?1-plan.weight:1);
  reachLimb(r['Arm'+side],forearm,endpoint,target,right.clone().multiplyScalar(sign).add(new THREE.Vector3(0,.5,0)),weight);
  const hand=r['Hand'+side],worldQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,forward,new THREE.Vector3(0,-1,0)));
  for(let n=0;n<3;n++){
   hand.quaternion.slerp(forearm.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(worldQ),weight);
   m.updateWorldMatrix(true,true);
   reachLimb(r['Arm'+side],forearm,forearm.worldToLocal(socket.getWorldPosition(new THREE.Vector3())),target,right.clone().multiplyScalar(sign).add(new THREE.Vector3(0,.5,0)),weight);
  }
 }
}

function clearSoles(m){
 const r=m.userData.rig,forward=new THREE.Vector3(Math.sin(m.rotation.y),0,Math.cos(m.rotation.y));
 for(const side of ['L','R'])for(let n=0;n<3;n++){
  m.updateWorldMatrix(true,true);const shin=r['Shin'+side];let low=Infinity;
  for(const x of [-.15,.15])for(const z of [-.12,.29])low=Math.min(low,shin.localToWorld(new THREE.Vector3(x,-.555,z)).y);
  if(low>=.005)break;
  const target=shin.localToWorld(new THREE.Vector3(0,-.562,.08));target.y+=.012-low;
  reachLimb(r['Leg'+side],shin,new THREE.Vector3(0,-.562,.08),target,forward,1);
 }
}

export function animatePlayer(m,p,s,dt,i){
 const r=m.userData.rig;if(!r?.Torso)return;
 if(dt<=0)return;
 if(s.t<m.userData.time){m.userData.stroke=null;m.userData.reach.set(0,0,0);m.userData.renderTime=s.t;}
 // Guest snapshots arrive at 20 Hz. Advance the pose clock between snapshots
 // by at most one packet interval; never extrapolate the authoritative state.
 const renderTime=s.t>m.userData.time?Math.max(s.t,m.userData.renderTime):Math.min(s.t+.05,m.userData.renderTime+dt);
 m.userData.renderTime=renderTime;const view=renderTime===s.t?s:{...s,t:renderTime};
 const c=p.motion?.stroke||s.contact;
 if(c?.player===i&&c.t<=s.t&&s.t-c.t<(ACTIONS[c.action||c.kind]?.duration||.58)&&c.t!==m.userData.stroke?.t)m.userData.stroke={...c};
 if(m.userData.stroke&&s.t-m.userData.stroke.t>=(ACTIONS[m.userData.stroke.action||m.userData.stroke.kind]?.duration||.58))m.userData.stroke=null;
 m.userData.time=s.t;
 const plan=contactPlan(view,p,i,m.userData.stroke),action=plan?.weight||0,fall=movementPlan(view,p);
 if(plan?.kind==='bump'&&!fall&&!p.dive){const lateral=(plan.center.x-p.x)*(p.team===0?-1:1);if(Math.abs(lateral)>.65)plan.lunge=lateral<0?'left':'right';}
 m.userData.action=fall||{kind:plan?.lunge?'lunge-'+plan.lunge:plan?.kind||'ready',phase:plan?.phase||'ready',age:plan?.age||0};
 const speed=Math.hypot(p.dx,p.dz),moving=speed>.08,ball=s.ball,near=Math.hypot(ball.x-p.x,ball.z-p.z)<3.5&&s.phase==='rally';
 const pose=p.pose||0,kind=p.poseKind||'bump',air=p.y>.08,dive=p.dive>0;
 let facing=p.team===0?Math.PI:0;
 if(moving)facing=Math.atan2(p.dx,p.dz);
 if(plan&&Math.hypot(plan.center.x-p.x,plan.center.z-p.z)>.08)facing=Math.atan2(plan.center.x-p.x,plan.center.z-p.z);
 else if(near&&!moving)facing=Math.atan2(ball.x-p.x,ball.z-p.z);
 if(fall)facing=fall.facing;
 m.rotation.y=!fall&&plan?.hit&&plan.age<.075?facing:angle(m.rotation.y,facing,dt);
 if(m.userData.wasY>.05&&p.y===0)m.userData.land=1;
 m.userData.wasY=p.y;m.userData.land=Math.max(0,m.userData.land-dt*6);
 m.userData.run+=dt*(moving?15.5:0);const stride=Math.sin(m.userData.run+i*.7)*speed;
 const landAge=s.t-(p.motion?.land?.t??-100),landWeight=landAge>=0&&landAge<.28?Math.sin(landAge/.28*Math.PI):0;
 const overhead=plan&&(plan.kind==='set'||plan.kind==='lob');
 const load=overhead&&!air?(plan.hit?.11*(1-ease(plan.age/.20)):.14*action):0;
 const lunge=plan?.lunge&&!air?.06*action*clamp((2.4-plan.center.y+p.y)/.5,0,1):0;
 const crouch=(near&&!air&&!pose?.045:0)+Math.max(m.userData.land*.08,landWeight*.13)+load+lunge;
 const offset=new THREE.Vector3(),scale=m.scale.x||1;
 if(plan){
  const x=plan.center.x-p.x,z=plan.center.z-p.z,n=Math.hypot(x,z),height=(plan.center.y-p.y)/scale;
  const front=fall?1.7*Math.max(Math.abs(Math.sin(fall.pitch)),Math.abs(Math.sin(fall.roll)))+.72:dive?2.05:['spike','roll','serve'].includes(plan.kind)?.82:plan.kind==='set'||plan.kind==='lob'?.80:.76;
  const dx=n>.06?x/n:Math.sin(facing),dz=n>.06?z/n:Math.cos(facing),reach=Math.min(1.2,Math.max(-.9,n-front));
  offset.set(dx*reach,-(!air&&!fall?(dive?clamp(1.4-height,.2,.5):clamp(2.03-height,0,.94)):0),dz*reach).multiplyScalar(action);
 }
 const v=m.userData.reach;
 // Anticipation supplies the lead-in; exact contact must not lag behind the ball.
 if(fall){const delta=offset.clone().sub(v).multiplyScalar(1-Math.exp(-dt*24));delta.clampLength(0,dt*6);v.add(delta);}
 else if(plan?.hit&&plan.age<.075)v.copy(offset);else v.lerp(offset,1-Math.exp(-dt*24));
 m.position.set(p.x+v.x,p.y+v.y+(fall?fall.height:moving&&!air&&!action?Math.abs(stride)*.025:0)-(!fall?load+lunge:0),p.z+v.z);
 m.rotation.x=fall?fall.pitch:plan?.hit&&dive?.65:damp(m.rotation.x,dive?.65:0,dt);
 m.rotation.z=fall?fall.roll:damp(m.rotation.z,0,dt);
 const lift=plan?clamp((plan.center.y-p.y)/scale-2.22,0,.18)*action:0;
 r.Torso.position.y=plan?.hit?1.22-crouch:damp(r.Torso.position.y,1.22-crouch+Math.sin(s.t*2.5+i)*.008,dt);
 r.Torso.rotation.x=plan?.hit?0:damp(r.Torso.rotation.x,action>0?0:moving?.07:near?.10:0,dt);
 r.Torso.rotation.z=damp(r.Torso.rotation.z,moving?stride*.035:0,dt);
 let arms=[stride*.55,-stride*.55],elbows=[-.22,-.22],spread=[.06,-.06];
 let legs=[stride*.62,-stride*.62],knees=[Math.max(0,-stride)*.83,Math.max(0,stride)*.83];
 if(air){arms=[-2.35,-2.35];elbows=[-.45,-.45];legs=[.18,-.30];knees=[.2,.6];}
 if(pose>0){
  if(kind==='spike'){
   const follow=clamp((1.1-pose)/1.1,0,1);arms=[-1.15,-2.95+follow*2.5];elbows=[-.8,-.85+follow*.65];spread=[.35,-.23];r.Torso.rotation.y=damp(r.Torso.rotation.y,.20-follow*.4,dt);
  }else if(kind==='roll'){
   const follow=clamp((.55-pose)/.55,0,1);arms=[-1.1,-2.7+follow*.95];elbows=[-.7,-.65+follow*.35];spread=[.28,-.16];r.Torso.rotation.y=damp(r.Torso.rotation.y,.12-follow*.18,dt);
  }else if(kind==='lob'||kind==='set'){
   arms=[-2.42,-2.42];elbows=[-.54,-.54];spread=[-.18,.18];
  }else{
   const contactY=s.contact?.player===i?s.contact.y-p.y:1.9;
   const lift=-Math.acos(clamp((1.89-contactY)/.85,-.82,.95));arms=[lift,lift];elbows=[-.08,-.08];spread=[.32,-.32];
  }
 }else r.Torso.rotation.y=damp(r.Torso.rotation.y,0,dt);
 if(dive){arms=[-2.7,-2.7];elbows=[-.08,-.08];legs=[.20,-.05];knees=[.5,.65];spread=[-.16,.16];}
 if(fall){
  const side=fall.direction==='left'?-1:fall.direction==='right'?1:0,w=fall.weight;
  arms=[-1.7*w,-1.7*w];elbows=[-.22,-.22];spread=[.15,-.15];
  legs=[(.24+side*.22+fall.tuck*.6)*w,(.24-side*.22+fall.tuck*.8)*w];
  knees=[(.70+side*.28+fall.tuck*.7)*w,(.70-side*.28+fall.tuck*.5)*w];
  if(fall.direction==='backward'){legs=[-.95*fall.tuck*w,-1.15*fall.tuck*w];knees=[1.45*fall.tuck*w,1.65*fall.tuck*w];}
  r.Torso.rotation.x=fall.direction==='backward'?.18*fall.tuck:0;
  r.Torso.rotation.z=0;r.Torso.rotation.y=0;
 }
 for(let j=0;j<2;j++){
  const side=j?'R':'L';r['Arm'+side].rotation.x=damp(r['Arm'+side].rotation.x,arms[j],dt);r['Arm'+side].rotation.z=damp(r['Arm'+side].rotation.z,spread[j],dt);
  r['Arm'+side].position.y=plan?.hit?.67+lift:damp(r['Arm'+side].position.y,.67+lift,dt);
  r['Forearm'+side].rotation.x=damp(r['Forearm'+side].rotation.x,elbows[j],dt);
  r['Arm'+side].rotation.y=damp(r['Arm'+side].rotation.y,0,dt);r['Forearm'+side].rotation.y=damp(r['Forearm'+side].rotation.y,0,dt);r['Forearm'+side].rotation.z=damp(r['Forearm'+side].rotation.z,0,dt);
  r['Leg'+side].rotation.x=damp(r['Leg'+side].rotation.x,legs[j]-crouch*3,dt);
  r['Shin'+side].rotation.x=damp(r['Shin'+side].rotation.x,knees[j]+crouch*5,dt);
  for(const joint of [r['Leg'+side],r['Shin'+side]]){joint.rotation.y=damp(joint.rotation.y,0,dt);joint.rotation.z=damp(joint.rotation.z,0,dt);}
 }
 if(fall||s.t-(p.motion?.dive?.t??-100)<1.2)floorSupport(m,p,fall,plan);
 if(plan)contactPose(m,p,plan,fall);
 else for(const side of ['L','R'])if(r['Hand'+side]){const h=r['Hand'+side],f=r['Fingers'+side];h.rotation.x=damp(h.rotation.x,0,dt);h.rotation.y=damp(h.rotation.y,0,dt);h.rotation.z=damp(h.rotation.z,0,dt);f.rotation.x=damp(f.rotation.x,.12,dt);f.rotation.z=damp(f.rotation.z,0,dt);}
 if(!fall&&p.y<.08)clearSoles(m);
 const targetYaw=Math.atan2(ball.x-p.x,ball.z-p.z)-m.rotation.y;
 r.Head.rotation.y=damp(r.Head.rotation.y,clamp(Math.atan2(Math.sin(targetYaw),Math.cos(targetYaw)),-.55,.55),dt,9);
 r.Head.rotation.x=damp(r.Head.rotation.x,fall?(fall.direction==='backward'?.42:-.25):near?-clamp((ball.y-p.y-2.5)*.12,-.14,.32):0,dt,9);
 const blink=(s.t+i*.91)%4.3,eyeScale=blink<.12?.18:1;r.EyeL.scale.y=r.EyeR.scale.y=eyeScale;
}

export class CourtEffects{
 constructor(scene){
  this.scene=scene;this.netParts=[];this.lastId=-1;this.lastNet=-1;this.impacts=[];
  const ring=new THREE.RingGeometry(.32,.38,32);
  for(let i=0;i<6;i++){const m=new THREE.Mesh(ring,new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,side:THREE.DoubleSide,depthWrite:false}));m.visible=false;scene.add(m);this.impacts.push({m,t:-100,kind:'hit'});}
 }
 setNet(net){
  if(!net)return;net.updateWorldMatrix(true,true);this.netParts=[];
  net.traverse(o=>{if(!o.isMesh)return;o.geometry=o.geometry.clone();const p=o.geometry.attributes.position,inv=o.matrixWorld.clone().invert(),base=[],world=[];
   for(let i=0;i<p.count;i++){const v=new THREE.Vector3().fromBufferAttribute(p,i);base.push(v);world.push(v.clone().applyMatrix4(o.matrixWorld));}
   this.netParts.push({o,p,base,world,inv});
  });
 }
 reset(){this.lastId=-1;this.lastNet=-1;this.netHit=null;for(const p of this.impacts){p.m.visible=false;p.t=-100;}this.restoreNet();}
 restoreNet(){for(const {p,base} of this.netParts){base.forEach((v,i)=>p.setXYZ(i,v.x,v.y,v.z));p.needsUpdate=true;}}
 update(s,ballModel,dt,camera){
  const c=s.contact,age=c?s.t-c.t:99;
  if(c&&c.id!==this.lastId){
   this.lastId=c.id;
   if(c.kind!=='fault'){
    const fx=this.impacts.reduce((a,b)=>a.t<b.t?a:b);fx.t=c.t;fx.kind=c.kind;fx.boost=c.clean?1.8:c.feedback==='combo'?1.5:c.feedback==='save'?1.3:1;fx.m.visible=true;fx.m.position.set(c.x,c.kind==='floor'?.078:c.y,c.z);
    fx.m.material.color.set(c.clean?'#16d9b2':c.feedback==='combo'?'#edffb5':c.feedback==='save'?'#b1f6dc':c.kind==='spike'?'#ffdd7a':c.kind==='net'||c.kind==='tape'?'#f8eed5':'#ffffff');
    if(c.kind==='floor')fx.m.rotation.set(-Math.PI/2,0,0);else fx.m.quaternion.copy(camera.quaternion);
   }
  }
  const nc=s.netContact;
  if(nc&&nc.id!==this.lastNet){this.lastNet=nc.id;this.netHit=nc;}
  if(this.netHit){
   const h=this.netHit,t=s.t-h.t;
   if(t<1.5){
    const strength=clamp(Math.abs(h.vz)/12,.25,1),wave=Math.sin(t*23)*Math.exp(-t*4.4)*strength*.36*Math.sign(h.vz);
    for(const {p,world,inv} of this.netParts){
     for(let i=0;i<p.count;i++){const v=world[i].clone(),weight=Math.exp(-(((v.x-h.x)/2.1)**2))*Math.sin(Math.PI*clamp((v.x+7.45)/14.9,0,1));
      v.z+=wave*weight*(.55+.45*Math.exp(-Math.abs(v.y-h.y)));v.applyMatrix4(inv);p.setXYZ(i,v.x,v.y,v.z);}
     p.needsUpdate=true;
    }
   }else{this.restoreNet();this.netHit=null;}
  }
  for(const fx of this.impacts){const t=s.t-fx.t,boost=fx.boost||1,life=fx.kind==='floor'?.65:.3*boost;fx.m.visible=t>=0&&t<life;fx.m.scale.setScalar((1+t*(fx.kind==='floor'?4:3))*boost);fx.m.material.opacity=Math.max(0,(1-t/life)*.75);}
  const b=s.ball;let x=b.x,y=b.y,z=b.z,squash=0;
  if(c?.kind==='floor'&&(s.phase==='point'||s.phase==='over')&&age>=0&&age<1.52){
   // Presentation-only rebound; the score has already been awarded exactly once.
   const travel=(1-Math.exp(-age*2))*.35;x=clamp(c.x+c.vx*travel,-9.1,9.1);z=clamp(c.z+c.vz*travel,-11.2,11.2);
   const bounce=age<.65?Math.sin(age/.65*Math.PI)*.72:age<1.03?Math.sin((age-.65)/.38*Math.PI)*.25:0;y=.335+bounce;
   squash=Math.max(0,1-age/.08)*.16;
  }else if(c&&age<.10&&c.kind!=='fault')squash=Math.sin(Math.max(0,age)/.10*Math.PI)*.07;
  ballModel.position.set(x,y,z);ballModel.scale.set(1+squash*.5,1-squash,1+squash*.5);
  if(s.phase==='rally'||c?.kind==='floor'&&age<1.5){ballModel.rotation.x+=dt*(b.vz||c?.vz||0)*1.1;ballModel.rotation.z-=dt*(b.vx||c?.vx||0)*1.1;ballModel.rotation.y+=dt*(s.shotKind==='spike'?5:1.5);}
  return ballModel.position;
 }
}

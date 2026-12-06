// Deterministic game-feel decisions shared with the HUD. No renderer or state writes.
import {movementPlan,diveContactAllowed} from './movement.js';
import {MOVEMENT} from './court-speed.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function humanPlacement(p,x=0,z=0,spike=false,lob=false){
 const toward=clamp((Number(z)||0)*(p.team===0?-1:1),-1,1);
 return {x:clamp(p.x*.35+clamp(Number(x)||0,-1,1)*4.8,-6.1,6.1),
  depth:lob?7.7:spike?(toward>.35?3:toward<-.35?8:5.4):clamp(7-toward*1.7,5.3,8.3),
  roll:spike&&toward>.35};
}
export function jumpContactGrace(s,p){
 // A jump out of a fall is a rescue: keep its immediate contact available.
 if(s.ball.y-p.y<.9||p.jumpFromRecovery||!Number.isFinite(p.jumpAt)||s.t-p.jumpAt>.1||p.y>.45||p.vy<=0||p.dive>0)return false;
 const disc=p.vy*p.vy-34*(.46-p.y);if(disc<0)return false;
 const t=(p.vy-Math.sqrt(disc))/17;if(t<0||t>.1)return false;
 const b=s.ball,g=b.gravity||13,x=b.x+b.vx*t,z=b.z+b.vz*t,y=b.y+b.vy*t-g*t*t/2;
 const px=p.x+p.dx*MOVEMENT.human*t,pz=p.z+p.dz*MOVEMENT.human*t;
 return z*(p.team===0?1:-1)>0&&y>=1.36&&y<=3.11&&Math.hypot(x-px,z-pz)<=1.8;
}
export function receiveCue(s,index){
 const p=s?.players?.[index],b=s?.ball;
 if(!p||!b||s.phase!=='rally'||s.mode==='demo'||(s.mode==='online'?(Array.isArray(s.humanSlots)?!s.humanSlots.includes(index):index!==0&&index!==2):index!==0&&!(index===2&&s.mode==='local'))||s.last===index)return null;
 if(![b.x,b.y,b.z,b.vx,b.vy,b.vz,p.x,p.z].every(Number.isFinite))return null;
 const own=s.last>=0&&s.players[s.last]?.team===p.team;
 const partner=own&&s.shotKind==='set'&&s.receivers?.[p.team]===index;
 const rebound=s.netContact&&s.netContact.id===s.contact?.id;
 if(own&&!partner&&!rebound)return null;
 const g=Number.isFinite(b.gravity)&&b.gravity>0?b.gravity:13;
 let t=0;
 if(b.y>2.3||b.vy>0){const disc=b.vy*b.vy+2*g*(b.y-2.3);if(disc<0)return null;t=(b.vy+Math.sqrt(disc))/g;}
 const x=b.x+b.vx*t,z=b.z+b.vz*t,side=p.team===0?1:-1;
 if(![x,z,t].every(Number.isFinite)||t<0||z*side<=0||Math.abs(x)>7||Math.abs(z)>10||b.y<.33)return null;
 const py=Math.max(0,(p.y||0)+(p.vy||0)*t-17*t*t/2);
 const receiver={...p,y:py,vy:py>0?(p.vy||0)-17*t:0,dive:Math.max(0,(p.dive||0)-t)};
 const arrival={...s,t:s.t+t},ballAtContact={...b,x,z,y:t>0?2.3:b.y};
 const pace=Math.max(1,Math.sqrt(g/13)/MOVEMENT.ball),reach=receiver.dive>0?2.25:1.8/(receiver.y>.45?1:pace);
 const recovering=receiver.dive>0||movementPlan(arrival,receiver);
 const ready=(p.cool||0)<=t+1e-9&&Math.hypot(x-p.x,z-p.z)<=reach&&(!recovering||diveContactAllowed(arrival,receiver,ballAtContact));
 return {x,z,t,ready,partner:!!partner,urgent:!ready&&(t<.3||b.y<1.3)};
}

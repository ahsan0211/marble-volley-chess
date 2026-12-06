import {clamp} from './physics.js';
import {ACTIONS,strokePhase} from './movement.js';
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

// Read-only presentation planning. Neither the hit window nor the ball path is changed.
export function contactPlan(s,p,index,stroke){
 const age=stroke?s.t-stroke.t:Infinity;
 const kind=stroke?.action||stroke?.kind,duration=ACTIONS[kind]?.duration||.58;
 if(age>=0&&age<duration){
  const overhead=kind==='set'||kind==='lob';
  const weight=1-smooth((age-.075)/(duration-.075)),follow=smooth((age-.035)/(overhead?.205:.26));
  const n=Math.hypot(stroke.vx,stroke.vz)||1;
  const push=kind==='spike'?.40:kind==='roll'?.25:kind==='set'?.12:.18;
  return {kind,weight,hit:true,age,phase:strokePhase(kind,age),extension:follow,center:stroke,
   point:{x:stroke.x+stroke.vx/n*push*follow,y:stroke.y+(kind==='spike'?-.85:kind==='roll'?.12:overhead?.66:.34)*follow,z:stroke.z+stroke.vz/n*push*follow}};
 }
 if(s.phase==='serve'&&index===s.server*2&&s.timer<.32){
  const point={x:s.ball.x,y:p.y+2.5,z:s.ball.z};return{kind:'serve',weight:smooth(1-s.timer/.32),hit:false,point,center:point};
 }
 const b=s.ball;
 if(s.phase!=='rally'||s.last===index||p.cool>.08||b.vy>1||b.y<p.y+.1||b.z*(p.team===0?1:-1)<0)return null;
 const g=b.gravity||13,dy=b.y-(p.y+2.58);
 const time=dy>0?(b.vy+Math.sqrt(b.vy*b.vy+2*g*dy))/g:0;
 if(time>.30)return null;
 const point={x:b.x+b.vx*time,y:b.y+b.vy*time-g*time*time/2,z:b.z+b.vz*time};
 if(Math.hypot(point.x-p.x,point.z-p.z)>2.65)return null;
 const preparing=p.lobBuffer>0?'set':p.y>.40?'spike':'bump';
 return{kind:preparing,phase:'load',weight:smooth(1-time/.34)*.94,hit:false,point,center:point};
}

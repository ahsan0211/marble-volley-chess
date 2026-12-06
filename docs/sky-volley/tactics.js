// Doubles decisions from observable play. Pure functions; random choices are
// supplied by the seeded host simulation, never re-rolled by the renderer.
import {MOVEMENT} from './court-speed.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const isIncoming=(s,team)=>{
 const side=team===0?1:-1;
 const ownReturn=s.last>=0&&s.players[s.last].team===team&&s.shotKind!=='set';
 if(ownReturn&&!(s.netContact&&s.netContact.id===s.contact?.id))return false;
 return s.ball.z*side>0||(s.shotKind!=='set'&&s.ball.vz*side>0);
};
export function receiverFor(s,team,point){
 const a=team*2,b=a+1;
 const cost=i=>i===s.last?Infinity:distance(s.players[i],point)+Math.max(0,s.players[i].cool-(point.t||0))*2;
 const human=s.mode!=='demo'&&(team===0||s.mode==='local'||s.mode==='online');
 // A small seam priority keeps the AI partner from stealing an equally reachable
 // human touch. Ownership stays fixed for this flight until a genuine rescue.
 return cost(a)-(human?.25:0)<=cost(b)?a:b;
}
export function receiverDecision(s,team){
 if(s.phase!=='rally'||!isIncoming(s,team)||s.shotKind==='set'&&s.side===team)return null;
 const a=team*2,b=a+1,primary=s.receivers[team],mate=primary===a?b:a;
 const observer=s.players[primary].aiSeen===s.flight?s.players[primary]:s.players[b];
 if(observer.aiSeen!==s.flight||s.t<observer.aiReady)return null;
 const point={x:observer.aiX,z:observer.aiZ,t:Math.max(0,observer.aiLandingT-s.t)};
 if(s.receiverRead?.[team]!==s.flight)return {index:receiverFor(s,team,point),rescue:false};
 if(s.receiverRescue?.[team]===s.flight||mate===s.last||point.t>=.42||distance(s.players[primary],point)<=2.5||distance(s.players[mate],point)+.65>=distance(s.players[primary],point))return null;
 return {index:mate,rescue:true};
}
export function positionFor(s,p,i){
 const side=p.team===0?1:-1,primary=s.receivers[p.team],leader=s.players[primary],mate=s.players[i%2?i-1:i+1];
 const incoming=isIncoming(s,p.team);
 let role='base',x=i%2?-3:3,z=side*(i%2?6.1:4.7),chase=false;
 if(s.phase==='rally'){
  if(incoming&&s.t<p.aiReady){role='read';x=p.x;z=p.z;}
  else if(incoming&&i!==s.last&&i===primary){
   chase=true;x=p.aiX;z=p.aiZ;
   role=s.netContact&&s.netContact.id===s.contact?.id||s.receiverRescue?.[p.team]===s.flight?'rescue':s.shotKind==='set'&&s.side===p.team?'attack':'receive';
  }else if(incoming&&s.receiverRescue?.[p.team]===s.flight){
   role='cover';x=leader.x+(leader.x>=0?-1.4:1.4);z=side*clamp(Math.abs(leader.z)+1.8,3.4,7.5);
  }else if(incoming&&s.side!==p.team){
   role='setup';x=clamp(leader.x*.45,-2.4,2.4);z=side*clamp(Math.abs(leader.z)-1.5,2.6,5.2);
  }else if(incoming&&s.side===p.team&&s.shotKind==='set'){
   role='cover';x=leader.x+(leader.x>=0?-1.4:1.4);z=side*clamp(Math.abs(leader.z)+1.8,3.4,7.5);
  }else{
   role='defend';
   // Shade from the visible set position, not the opponent's future chosen aim.
   if(s.shotKind==='set'&&s.side!==p.team){x+=clamp(s.ball.x*.16,-.7,.7);z=side*(i%2?6.3:4.5);}
  }
  if(!chase&&role!=='read'&&distance({x,z},mate)<1.25)x=mate.x+(i%2?-1.5:1.5);
 }
 return {role,chase,x:clamp(x,-6.25,6.25),z:side*clamp(Math.abs(z),.9,9.4)};
}
export function diveFor(s,p,i,plan){
 if(!plan.chase||!p.aiDiveAllowed||s.shotKind==='serve'||p.y>0||p.vy!==0||p.diveCooldown>0||p.cool>0||i===s.last||s.ball.vy>-.5||s.ball.y>2.1||s.t<p.aiReady)return null;
 const time=(p.aiLandingT??0)-s.t,dx=p.aiX-p.x,dz=p.aiZ-p.z,n=Math.hypot(dx,dz);
 if(time<.055||time>.26||n<=MOVEMENT.ai*time+1.45||n>Math.min(5.2,MOVEMENT.dive*time+2.05))return null;
 return {x:dx/n,z:dz/n};
}
export function contactQuality(p,ball,reach){
 const low=clamp((1.2-(ball.y-p.y))/.8,0,1),stretch=clamp((distance(p,ball)/reach-.65)/.35,0,1);
 return {difficulty:clamp(low*.5+stretch*.35+(p.dive>0?.4:0),0,1),emergency:ball.y-p.y<.9||p.dive>0};
}
export function attackChoice(s,p,airborne,choice,noise){
 const side=p.team===0?-1:1,rivals=p.aiOpponents||s.players.filter(q=>q.team!==p.team);
 const rank=zones=>zones.map(([x,depth])=>({x,depth,space:Math.min(...rivals.map(q=>Math.hypot(q.x-x,Math.abs(q.z)-depth)))})).sort((a,b)=>b.space-a.space);
 const short=rank([[-3.6,3.1],[3.6,3.1]]),shortOpen=short[0].space>2.8&&rivals.some(q=>Math.abs(q.z)>5.8);
 const roll=airborne&&shortOpen&&s.ball.y>2.9&&Math.abs(p.z)<5.8&&choice<.50;
 const ranked=roll?short:rank([[-4.5,6.9],[4.5,6.9],[0,7.6],[-3.5,4.2],[3.5,4.2]]);
 const target=ranked[choice<.68||roll?0:Math.min(ranked.length-1,Math.floor(noise*ranked.length))];
 return {kind:roll?'roll':airborne?'spike':'bump',x:clamp(target.x+(noise-.5)*1.1,-5.8,5.8),z:side*target.depth};
}
export function serveChoice(s,p,noise){
 const rivals=s.players.filter(q=>q.team!==p.team),wide=Math.abs(rivals[0].x-rivals[1].x)>5.8;
 return {x:wide?clamp((rivals[0].x+rivals[1].x)*.5+(noise-.5)*2,-1.95,1.95):(noise-.5)*4,depth:6.6,kind:wide?'seam':'balanced'};
}
export const callFor=role=>({receive:'MINE!',attack:'UP!',setup:'READY!',cover:'COVER!',rescue:'GOT IT!'}[role]||'');

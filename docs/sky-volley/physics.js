import {fallDirection,diveContactAllowed,movementPlan} from './movement.js';
import {receiverFor,receiverDecision,positionFor,diveFor,contactQuality,attackChoice,serveChoice,callFor,isIncoming} from './tactics.js';
import {humanPlacement,jumpContactGrace} from './feel.js';
import {MOVEMENT} from './court-speed.js';
export {MOVEMENT};
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const G=13, H=10, W=7;
export const MATCH_POINTS=7;
const TIMING=Object.freeze({openingServe:1.05,pointReset:1.6,serveCue:.65});
export function rallyPace(contacts){return 1+clamp(contacts-4,0,10)*.075;}
export const BALANCE=Object.freeze({humanReach:1.8,aiReach:1.45,aiSpeed:MOVEMENT.ai,reactionMin:.16,reactionRange:.2,readError:.2,readErrorRange:2.65});
const humanPlayer=(s,i)=>s.mode!=='demo'&&(s.mode==='online'?Array.isArray(s.humanSlots)?s.humanSlots.includes(i):i===0||i===2:i===0||(i===2&&s.mode==='local'));
function random(s){s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0;return s.rng/4294967296;}
export function createMatch(mode='solo',seed=0x51f15e) {
 return {mode,rng:seed>>>0,t:0,phase:'serve',timer:TIMING.openingServe,score:[0,0],server:0,rally:0,last:-1,touches:0,side:0,event:'MINT TO SERVE',serial:0,flight:0,shotKind:'serve',contact:null,receivers:[0,2],highlights:{bestRally:0,clean:[0,0],saves:[0,0],combos:[0,0]},ball:{x:-2,y:2.3,z:5,vx:0,vy:0,vz:0},players:Array.from({length:4},(_,i)=>({x:i%2?-2:2,y:0,z:i<2?5:-5,vy:0,team:i<2?0:1,cool:0,pose:0,poseKind:'bump',dive:0,diveCooldown:0,diveX:0,diveZ:0,dx:0,dz:0,jumpHeld:false,diveHeld:false,jumpSeq:0,diveSeq:0,lobSeq:0,inputEpoch:0,jumpBuffer:0,lobBuffer:0,jumpAt:null,aiSeen:-1,aiReady:0,aiX:0,aiZ:0,aiAttack:false}))};
}
function contact(s,kind,player=-1,incoming=null){
 s.contact={id:(s.contact?.id||0)+1,kind,player,t:s.t,x:s.ball.x,y:s.ball.y,z:s.ball.z,vx:s.ball.vx,vy:s.ball.vy,vz:s.ball.vz};
 if(player>=0){const p=s.players[player];s.contact.incoming=incoming;s.contact.origin={x:p.x,y:p.y,z:p.z};
  // Per-player event survives another player's contact or a net hit between snapshots.
  (p.motion??={}).stroke={...s.contact};
 }
}
export function landing(b){const g=b.gravity||G,t=(b.vy+Math.sqrt(b.vy*b.vy+2*g*Math.max(0,b.y-.33)))/g;return{x:clamp(b.x+b.vx*t,-6.4,6.4),z:clamp(b.z+b.vz*t,-9.4,9.4),t};}
function point(s,team,reason){
 if(s.phase!=='rally')return;
 contact(s,reason==='FOUR TOUCHES'?'fault':'floor');s.score[team]++;s.server=team;s.phase='point';s.timer=TIMING.pointReset;s.serial++;s.event=(team===0?'MINT':'CORAL')+' POINT · '+reason;
 if(s.score[team]>=MATCH_POINTS){s.phase='over';s.event=(team===0?'MINT':'CORAL')+' WINS';}
}
function shot(s,i,spike=false,lob=false,aim=0,depthAim=0){
 const p=s.players[i],b=s.ball,human=humanPlayer(s,i),serving=s.rally===0&&s.last===-1;
 if(p.cool>0||s.last===i||s.phase!=='rally')return false;
 const incomingPace=Math.max(1,Math.sqrt((b.gravity||G)/G)/MOVEMENT.ball);
 const reach=p.dive>0?2.25:(human?BALANCE.humanReach:BALANCE.aiReach)/(p.y>.45?1:incomingPace);
 if(Math.sign(b.z)!==(p.team===0?1:-1)||Math.hypot(b.x-p.x,b.z-p.z)>reach||b.y>p.y+2.9||b.y<p.y+.1)return false;
 const fall=movementPlan(s,p);
 if(!serving&&(p.dive>0||fall)&&!diveContactAllowed(s,p,b))return false;
 const incoming={vx:b.vx,vy:b.vy,vz:b.vz},priorSet=s.shotKind==='set'&&s.side===p.team&&s.last!==i;
 if(s.side===p.team)s.touches++;else{s.side=p.team;s.touches=1;}
 if(s.touches>3){point(s,1-p.team,'FOUR TOUCHES');return false;}
 const teammateIndex=i%2?i-1:i+1,teammate=s.players[teammateIndex];
 const quality=contactQuality(p,b,reach),mateReady=teammate.dive===0&&teammate.cool<.3&&Math.hypot(p.x-teammate.x,p.z-teammate.z)<6.5,netRescue=s.netContact&&s.netContact.id===s.contact?.id;
 if(fall){quality.emergency=true;quality.difficulty=Math.max(.4,quality.difficulty);}
 const teamSet=!serving&&!spike&&s.touches<3&&(lob||(!human&&!netRescue&&s.touches===1&&random(s)<(quality.emergency?.10:mateReady?.32:.22)));
 const emergency=!serving&&!teamSet&&(quality.emergency||netRescue||!human&&spike&&b.y-p.y<1.65);
 if(emergency)spike=false;
 let targetX,targetDepth,targetZ,roll=false;
 if(teamSet){
  const side=p.team===0?1:-1;
  targetX=clamp(teammate.x,-5.8,5.8);
  targetZ=side*clamp(Math.abs(teammate.z)-1.2,1.8,7.5);
  // A stretched pass is playable but moves the partner off the ideal approach.
  if(quality.difficulty>.45){targetX=clamp(targetX+Math.sign(b.x-p.x||1)*quality.difficulty*.6,-5.8,5.8);targetZ=side*clamp(Math.abs(targetZ)+quality.difficulty*.5,1.8,8);}
 }
 else if(serving){const serve=serveChoice(s,p,random(s));targetX=serve.x;targetDepth=serve.depth;s.serveTactic=serve.kind;spike=false;lob=false;}
 else if(emergency){targetX=clamp(p.x*.25+(random(s)-.5)*2.4,-3.2,3.2);targetDepth=6.7;}
 else if(human){const placement=humanPlacement(p,aim,depthAim,spike,lob);targetX=placement.x;targetDepth=placement.depth;roll=placement.roll;if(roll)spike=false;}
 else{
  const attack=attackChoice(s,p,spike,random(s),random(s));
  targetX=attack.x;targetDepth=Math.abs(attack.z);roll=attack.kind==='roll';if(roll)spike=false;
  if(s.rally<3)targetX*=.72;
 }
 if(!teamSet)targetZ=(p.team===0?-1:1)*targetDepth;
 let apex=serving?6.9:spike?Math.max(3.05,b.y+.22):roll?Math.max(4.6,b.y+.8):teamSet?Math.max(6.6,b.y+3.5):emergency?7.4:lob?8:6.4,vy,dur;
 // Keep ordinary returns above the tape, including shots made from deep in court.
 for(let n=0;n<12;n++){
  vy=Math.sqrt(2*G*Math.max(.2,apex-b.y));dur=(vy+Math.sqrt(vy*vy+2*G*(b.y-.33)))/G;
  if(teamSet)break;
  const netTime=-b.z/(targetZ-b.z)*dur,netHeight=b.y+vy*netTime-G*netTime*netTime/2;
  if(spike||netHeight>=3.68)break;apex+=.35;
 }
 // Long rallies gather pace equally for both teams. Scaling gravity with speed
 // preserves the shot arc and landing marker while reducing the time to react.
 const jumpAge=s.t-p.jumpAt,clean=human&&spike&&!serving&&Number.isFinite(p.jumpAt)&&jumpAge>=.075&&jumpAge<=.4&&Math.hypot(b.x-p.x,b.z-p.z)<.9&&b.y>=3.15&&b.y-p.y>=2.05;
 const combo=!serving&&priorSet&&(spike||roll);
 const pace=(serving?1:teamSet?.92:rallyPace(s.rally)*(roll?.88:emergency?.94:1))*MOVEMENT.ball*(clean?1.16:1);
 b.vx=(targetX-b.x)/dur*pace;b.vy=vy*pace;b.vz=(targetZ-b.z)/dur*pace;b.gravity=G*pace*pace;p.cool=.6;p.pose=spike?1.1:.55;
 s.last=i;s.rally++;s.flight++;s.shotKind=serving?'serve':spike?'spike':roll?'roll':teamSet?'set':emergency?'free':lob?'lob':'bump';s.event=spike?'POWER SPIKE':roll?'SHORT ROLL':teamSet?(quality.difficulty>.45?'SCRAMBLE SET':'HIGH SET'):emergency?'FREE BALL · RESET':lob?'HIGH RETURN':'NICE RETURN';s.serial++;
 if(clean)s.event='CLEAN SPIKE';
 const feedback=emergency?'save':teamSet?'set':combo?'combo':clean?'clean':roll?'roll':spike?'spike':'return';
 const highlights=s.highlights??={bestRally:0,clean:[0,0],saves:[0,0],combos:[0,0]};
 highlights.bestRally=Math.max(highlights.bestRally,s.rally);if(clean)highlights.clean[p.team]++;if(emergency)highlights.saves[p.team]++;if(combo)highlights.combos[p.team]++;
 // A tactical free ball still uses a forearm contact; a roll is a one-palm
 // attack. Keep the physical contact family separate from its release action.
 p.poseKind=teamSet?'set':emergency?'bump':s.shotKind;contact(s,emergency?'bump':roll?'spike':s.shotKind,i,incoming);
 s.contact.action=roll?'roll':s.contact.kind;s.contact.difficulty=quality.difficulty;s.contact.feedback=feedback;s.contact.clean=clean;s.contact.tactic=emergency?'emergency-return':roll?'short-roll':teamSet?'partner-set':'placed-return';p.motion.stroke={...s.contact};
 for(let team=0;team<2;team++){
  s.receivers[team]=receiverFor(s,team,b);
 }
 if(teamSet)s.receivers[p.team]=teammateIndex;
 return true;
}
// Sweep the ball against both the woven sheet and the rounded top tape.
// A high grazing contact keeps forward momentum; a square hit loses energy.
function hitNet(s,previous,dt){
 const b=s.ball;if((b.netLock||0)>s.t)return;
 const dy=b.y-previous.y,dz=b.z-previous.z,dx=b.x-previous.x,side=Math.sign(previous.z)||-Math.sign(b.vz)||1;
 let hit=null;
 if(b.vz*side<0){
  const t=Math.abs(previous.z)<.37?0:(side*.37-previous.z)/dz;
  if(t>=0&&t<=1){const y=previous.y+dy*t,x=previous.x+dx*t;
   if(y>=.77&&y<=3.08&&Math.abs(x)<7.45)hit={t,kind:'net',ny:0,nz:side};
  }
 }
 const cy=previous.y-3.08,r=.38,A=dy*dy+dz*dz,B=2*(cy*dy+previous.z*dz),C=cy*cy+previous.z*previous.z-r*r;
 const disc=B*B-4*A*C;
 if(A>1e-10&&disc>=0){
  const t=C<0?0:(-B-Math.sqrt(disc))/(2*A);
  if(t>=0&&t<=1&&(!hit||t<hit.t)){
   const y=cy+dy*t,z=previous.z+dz*t,n=Math.hypot(y,z)||1;
   if(Math.abs(previous.x+dx*t)<7.45&&b.vy*y+b.vz*z<0)hit={t,kind:'tape',ny:y/n,nz:z/n};
  }
 }
 if(!hit)return;
 const {t,kind,ny,nz}=hit;b.x=previous.x+dx*t;b.y=previous.y+dy*t;b.z=previous.z+dz*t;
 contact(s,kind);s.netContact={...s.contact};b.netLock=s.t+.08;
 if(kind==='net'){b.z=side*.385;b.vz=-b.vz*.28;b.vx*=.68;b.vy=b.vy*.55-.8;s.event='NET REBOUND · SAVE IT';}
 else{
  const dot=b.vy*ny+b.vz*nz;b.vy=(b.vy-1.34*dot*ny)*.78;b.vz=(b.vz-1.34*dot*nz)*.78;b.vx*=.8;
  // A nearly vertical contact rolls off the narrow tape instead of balancing forever.
  if(Math.abs(b.vz)<.35)b.vz=side*.65;
  b.y=3.08+ny*.39;b.z=nz*.39;s.event='TOP TAPE · STILL IN PLAY';
 }
 const rest=dt*(1-t);b.x+=b.vx*rest;b.y+=b.vy*rest;b.z+=b.vz*rest;
 s.flight++;s.serial++;
 for(let team=0;team<2;team++)s.receivers[team]=receiverFor(s,team,b);
}
function readFlight(s,p,land){
 if(p.aiSeen===s.flight)return;
 p.aiSeen=s.flight;
 const serve=s.shotKind==='serve',partnerSet=s.shotKind==='set'&&s.side===p.team,pace=clamp((Math.hypot(s.ball.vx,s.ball.vz)-6)/8,0,1),stretch=clamp((Math.hypot(land.x-p.x,land.z-p.z)-3)/6,0,1);
 const pressure=pace*.35+stretch*.25+(s.shotKind==='spike'?.4:0),longRally=clamp((s.rally-6)/20,0,.3);
 p.aiReady=s.t+(partnerSet?.04:serve?.13:BALANCE.reactionMin+random(s)*BALANCE.reactionRange+pressure*.12+longRally*.1);
 const angle=random(s)*Math.PI*2,error=partnerSet?.08*random(s):serve?.35*random(s):(BALANCE.readError+BALANCE.readErrorRange*random(s)**3)*(1+pressure*.45+longRally);
 p.aiX=clamp(land.x+Math.cos(angle)*error,-6.5,6.5);p.aiZ=clamp(land.z+Math.sin(angle)*error,p.team===0?.8:-9.5,p.team===0?9.5:-.8);
 const decision=random(s);p.aiAttack=partnerSet||!serve&&decision<.28;p.aiDiveAllowed=!serve&&decision>=.28&&decision<.75;
 p.aiLandingT=s.t+land.t;p.aiScanAt=p.aiReady;
}
function startDive(s,p,dx,dz){
 const n=Math.hypot(dx,dz);p.dive=.28;p.diveCooldown=1.1;
 p.diveX=n>.1?dx/n:0;p.diveZ=n>.1?dz/n:(p.team===0?-1:1);
 const direction=fallDirection(p.diveX,p.diveZ,p.team),yaw=Math.atan2(p.diveX,p.diveZ),facing=yaw+(direction==='left'?Math.PI/2:direction==='right'?-Math.PI/2:direction==='backward'?-Math.PI:0);
 (p.motion??={}).dive={t:s.t,dx:p.diveX,dz:p.diveZ,direction,facing};
}
export function step(s,dt,inputs={}){
 dt=clamp(dt,0,.035);s.t+=dt;if(s.phase==='over')return;
 const land=landing(s.ball);
 // Make one delayed team decision from the cached, imperfect flight read.
 // Late rescue transfers ownership once, so the previous receiver can cover.
 for(let i=0;i<4;i++)if(!humanPlayer(s,i))readFlight(s,s.players[i],land);
 for(let team=0;team<2;team++){
  const decision=receiverDecision(s,team);if(!decision)continue;
  s.receivers[team]=decision.index;(s.receiverRead??=[-1,-1])[team]=s.flight;
  if(decision.rescue)(s.receiverRescue??=[-1,-1])[team]=s.flight;
 }
 for(let i=0;i<4;i++){
  const p=s.players[i],human=humanPlayer(s,i),inp=inputs[i]||{};let dx=0,dz=0;
  if(human){dx=clamp(Number(inp.x)||0,-1,1);dz=clamp(Number(inp.z)||0,-1,1);}
  else{
   const plan=positionFor(s,p,i);p.tactic=plan.role;
   if(s.t>=p.aiScanAt){p.aiOpponents=s.players.filter(q=>q.team!==p.team).map(q=>({x:q.x,z:q.z}));p.aiScanAt=s.t+.28;}
   if(s.phase==='rally'&&isIncoming(s,p.team)&&s.t>=p.aiReady&&(p.callFlight!==s.flight||p.callRole!==plan.role)){p.call=callFor(plan.role);p.callUntil=s.t+.65;p.callFlight=s.flight;p.callRole=plan.role;}
   dx=clamp((plan.x-p.x)*3,-1,1);dz=clamp((plan.z-p.z)*3,-1,1);
   if(plan.chase&&p.aiAttack&&Math.hypot(s.ball.x-p.x,s.ball.z-p.z)<1.4&&s.ball.y>2.7&&s.ball.y<4.1&&s.ball.vy<1&&p.y===0&&p.dive===0)p.vy=6.2;
   const rescue=diveFor(s,p,i,plan);if(rescue){startDive(s,p,rescue.x,rescue.z);p.call='GOT IT!';p.callUntil=s.t+.65;}
  }
   if(human){
     // Counters preserve quick taps across render/network frames; held buttons do not repeat.
     if(Number.isSafeInteger(inp.epoch)&&inp.epoch>=0&&inp.epoch!==p.inputEpoch){p.inputEpoch=inp.epoch;p.jumpSeq=p.diveSeq=p.lobSeq=0;p.jumpHeld=p.diveHeld=false;p.jumpBuffer=p.lobBuffer=0;}
     const jump=Number.isSafeInteger(inp.jumpSeq)?inp.jumpSeq>p.jumpSeq:!!inp.jump&&!p.jumpHeld;
     const dive=Number.isSafeInteger(inp.diveSeq)?inp.diveSeq>p.diveSeq:!!inp.dive&&!p.diveHeld;
     if(jump)p.jumpBuffer=.16;
     if(Number.isSafeInteger(inp.lobSeq)&&inp.lobSeq>p.lobSeq)p.lobBuffer=.3;
     p.jumpSeq=Math.max(p.jumpSeq,inp.jumpSeq||0);p.diveSeq=Math.max(p.diveSeq,inp.diveSeq||0);p.lobSeq=Math.max(p.lobSeq,inp.lobSeq||0);
     p.jumpHeld=!!inp.jump;p.diveHeld=!!inp.dive;
     if(p.jumpBuffer>0&&p.y===0&&p.dive===0){p.jumpFromRecovery=!!movementPlan(s,p);p.vy=6.8;p.jumpBuffer=0;p.jumpAt=s.t;}
     if(dive&&p.diveCooldown<=0&&p.y===0&&p.vy===0){
       startDive(s,p,dx,dz);
     }
     p.jumpBuffer=Math.max(0,p.jumpBuffer-dt);p.lobBuffer=Math.max(0,p.lobBuffer-dt);
   }
  if(p.dive>0){dx=p.diveX;dz=p.diveZ;}
  const n=Math.max(1,Math.hypot(dx,dz)),speed=p.dive>0?MOVEMENT.dive:human?MOVEMENT.human:MOVEMENT.ai;
  p.dx=dx/n;p.dz=dz/n;p.x=clamp(p.x+p.dx*speed*dt,-W+.45,W-.45);p.z=clamp(p.z+p.dz*speed*dt,p.team===0?.75:-H+.45,p.team===0?H-.45:-.75);
  const previousY=p.y,fallSpeed=p.vy;
  p.y=Math.max(0,p.y+p.vy*dt);if(p.y>0)p.vy-=17*dt;else p.vy=0;
  if(previousY>0&&p.y===0)(p.motion??={}).land={t:s.t,speed:Math.abs(fallSpeed)};
  p.cool=Math.max(0,p.cool-dt);p.pose=Math.max(0,p.pose-dt*2);p.dive=Math.max(0,p.dive-dt);p.diveCooldown=Math.max(0,p.diveCooldown-dt);
 }
 if(s.phase==='serve'||s.phase==='point'){
  s.timer-=dt;if(s.phase==='point'&&s.timer<TIMING.serveCue){s.phase='serve';s.event=(s.server===0?'MINT':'CORAL')+' TO SERVE';}
  const p=s.players[s.server*2];s.ball={x:p.x,y:2.8+Math.sin(s.t*3)*.1,z:p.z,vx:0,vy:0,vz:0};
  if(s.timer<=0){s.phase='rally';s.rally=0;s.last=-1;s.touches=0;s.side=s.server;s.ball.y=2.5;shot(s,s.server*2);s.event='PLAY!';}return;
 }
 const b=s.ball,previous={x:b.x,y:b.y,z:b.z};b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;b.vy-=(b.gravity||G)*dt;
 hitNet(s,previous,dt);
 // A grounded ball is already dead: a late assist cannot change its last toucher.
 if(b.y<.33){const outside=Math.abs(b.x)>W||Math.abs(b.z)>H,lastTeam=s.last>=0?s.players[s.last].team:s.server;point(s,outside?1-lastTeam:(b.z>0?1:0),outside?'OUT':'BALL DOWN');b.y=.33;return;}
 for(let i=0;i<4;i++){
  const p=s.players[i],inp=inputs[i]||{},human=humanPlayer(s,i);if(s.last===i)continue;
  const lob=!!inp.lob||p.lobBuffer>0,reflex=Math.hypot(b.x-p.x,b.z-p.z)<.65;
  const active=human?(inp.jump||lob||b.vy<0):(b.vy<0&&(s.t>=p.aiReady||reflex));
  if(human&&!lob&&jumpContactGrace(s,p))continue;
  if(active&&b.y<p.y+2.65&&shot(s,i,p.y>.45&&!lob,lob,Number(inp.x)||0,Number(inp.z)||0))p.lobBuffer=0;
 }
 if(Math.abs(b.x)>15||Math.abs(b.z)>20)point(s,1-(s.last>=0?s.players[s.last].team:s.server),'OUT');
}

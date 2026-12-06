// Game-tuned motion contracts, in seconds/radians/court units. These are not mocap.
// The clock belongs to the simulation, so a 20 Hz guest can sample the same action.
export const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
export const ACTIONS=Object.freeze({
 'fall-left':{duration:.86,phases:[.09,.22,.36,.56,.86]},
 'fall-right':{duration:.86,phases:[.09,.22,.36,.56,.86]},
 'fall-forward':{duration:.86,phases:[.09,.22,.36,.56,.86]},
 'fall-backward':{duration:.94,phases:[.09,.22,.39,.62,.94]},
 bump:{duration:.58,phases:[.055,.20,.58]},
 'lunge-left':{duration:.58,phases:[.055,.20,.58]},
 'lunge-right':{duration:.58,phases:[.055,.20,.58]},
 set:{duration:.72,phases:[.055,.24,.72]},
 lob:{duration:.72,phases:[.055,.24,.72]},
 spike:{duration:.66,phases:[.04,.25,.66]},
 roll:{duration:.60,phases:[.04,.22,.60]},
 serve:{duration:.66,phases:[.04,.25,.66]},
 landing:{duration:.28,phases:[.08,.28]}
});
export function fallDirection(dx,dz,team){
 const facing=team===0?Math.PI:0;
 const lateral=dx*Math.cos(facing)-dz*Math.sin(facing),forward=dx*Math.sin(facing)+dz*Math.cos(facing);
 return Math.abs(lateral)>Math.abs(forward)?(lateral<0?'left':'right'):(forward<0?'backward':'forward');
}
// Physical save window follows the drive and reach phases. A diving player
// cannot collect a head-high ball behind them using the old circular reach.
export function diveContactAllowed(s,p,b){
 const event=p.motion?.dive;if(!event)return true;
 const age=s.t-event.t,dx=b.x-p.x,dz=b.z-p.z,along=dx*event.dx+dz*event.dz,across=Math.abs(dx*event.dz-dz*event.dx),height=b.y-p.y;
 const ready=event.direction==='left'||event.direction==='right'?.11:.06;
 return age>=ready&&height<=1.8&&height>=Math.max(.33,1.45-age*6)&&along>=.2&&across<=.65&&Math.hypot(dx,dz)<=Math.min(2.25,1.5+age*4);
}
// Key poses: drive -> reach -> absorb -> gather -> stand. Smooth interpolation
// makes velocity zero at each pose, avoiding a snap when the burst ends at .28 s.
const keys={
 forward:[[0,0,0,0],[.09,.90,0,.03],[.22,1.12,0,.10],[.36,1.32,0,.18],[.56,.65,.12,-.04],[.86,0,0,0]],
 left:[[0,0,0,0],[.09,.18,.45,.02],[.22,.26,1.07,.10],[.36,.32,1.28,.18],[.56,.44,.62,-.05],[.86,0,0,0]],
 right:[[0,0,0,0],[.09,.18,-.45,.02],[.22,.26,-1.07,.10],[.36,.32,-1.28,.18],[.56,.44,-.62,-.05],[.86,0,0,0]],
 backward:[[0,0,0,0],[.09,-.90,0,.02],[.22,-1.10,.12,.10],[.39,-1.17,.26,.24],[.62,-.42,.40,-.02],[.94,0,0,0]]
};
export function movementPlan(s,p){
 const event=p.motion?.dive;
 if(!event||p.y>.1||p.vy>0)return null;
 const age=s.t-event.t,direction=event.direction||fallDirection(event.dx,event.dz,p.team),kind='fall-'+direction,contract=ACTIONS[kind];
 if(age<0||age>=contract.duration)return null;
 const frames=keys[direction];let a=frames[0],b=frames[1];
 for(let j=1;j<frames.length;j++){a=frames[j-1];b=frames[j];if(age<=b[0])break;}
 const f=ease((age-a[0])/(b[0]-a[0])),values=a.slice(1).map((v,j)=>v+(b[j+1]-v)*f);
 const names=['drive','reach','absorb','gather','recover'];
 const phase=names[contract.phases.findIndex(end=>age<end)]||'recover';
 const power=ease(age/.09)*(1-ease((age-contract.phases[3])/(contract.duration-contract.phases[3])));
 return {kind,direction,age,phase,pitch:values[0],roll:values[1],height:values[2],weight:power,
  facing:event.facing??(p.team===0?Math.PI:0),lead:direction==='left'?'L':'R',
  brace:ease((age-.23)/.10)*(1-ease((age-.54)/.16)),tuck:direction==='backward'?Math.sin(Math.PI*Math.min(1,age/contract.duration)):0};
}
export function strokePhase(kind,age){
 const c=ACTIONS[kind]||ACTIONS.bump;
 return age<0?'load':age<c.phases[0]?'contact':age<c.phases[1]?'extend':age<c.duration?'recover':'ready';
}

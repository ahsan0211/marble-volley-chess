// Repeatable input policies, not human playtests. All moving policies know the landing marker.
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function controller({landing},kind,seed,team=0){const random=rng(seed);let seen=-2,react=0,target={x:2,z:team?-5:5},next=0,offsetX=0,offsetZ=0,input={},jumpSeq=0,jumped=-1;
 return s=>{
  if(kind==='idle')return {};
  const id=team*2,p=s.players[id],mate=s.players[id+1],b=s.ball,land=landing(b),side=team?-1:1;
  const flight=s.flight??s.serial;
  if(flight!==seen){seen=flight;react=s.t+(kind==='delayed'?.52:kind==='steady'?.27:.12);offsetX=(random()-.5)*(kind==='delayed'?1.9:kind==='steady'?.95:.25);offsetZ=(random()-.5)*(kind==='delayed'?1.3:kind==='steady'?.6:.2);}
  if(s.t<next)return input;
  next=s.t+(kind==='delayed'?.2:kind==='steady'?.1:.05);
  const incoming=s.phase==='rally'&&(b.z*side>0||b.vz*side>0),closer=Math.hypot(p.x-land.x,p.z-land.z)<Math.hypot(mate.x-land.x,mate.z-land.z)+.5;
  if(s.t>=react&&incoming&&closer)target={x:land.x+offsetX,z:land.z+offsetZ};else target={x:3,z:side*5.3};
  const move=d=>Math.abs(d)<.22?0:Math.sign(d);
  input={x:move(target.x-p.x),z:move(target.z-p.z),jumpSeq};
  if(kind==='attacking'&&incoming&&s.last!==id){const dist=Math.hypot(p.x-b.x,p.z-b.z);
   if(dist<1.5&&b.y>2.8&&b.y<4.2&&b.vy<1&&p.y===0&&jumped!==flight){jumpSeq++;jumped=flight;input.jumpSeq=jumpSeq;}
   if(dist<1.3&&b.y<p.y+2.9){const opponents=s.players.filter(q=>q.team!==team);input.x=opponents.reduce((a,q)=>a+q.x,0)>=0?-1:1;}
  }
  return input;
 };
}
export function simulate(api,kind,seed,{seconds=480,mode='solo'}={}){
 const s=api.createMatch(kind==='demo'?'demo':mode,seed*9973),policy=controller(api,kind,seed),dt=1/120,rallies=[],durations=[];let pointTime=1.6;
 for(let frame=0;frame<120*seconds&&s.phase!=='over';frame++){
  const before=s.score[0]+s.score[1],prevPhase=s.phase;api.step(s,dt,{0:policy(s)});
  if(prevPhase!=='rally'&&s.phase==='rally')pointTime=s.t;
  if(s.score[0]+s.score[1]>before){rallies.push(Math.max(0,s.rally-1));durations.push(s.t-pointTime);}
 }
 return {state:s,rallies,durations};
}
export function batch(api,kind,seeds){
 let wins=0,unfinished=0,points=[0,0],rallies=[],durations=[],times=[];
 for(const seed of seeds){const r=simulate(api,kind,seed),s=r.state;wins+=s.phase==='over'&&s.score[0]>s.score[1];unfinished+=s.phase!=='over';points[0]+=s.score[0];points[1]+=s.score[1];rallies.push(...r.rallies);durations.push(...r.durations);times.push(s.t);}
 const sorted=rallies.toSorted((a,b)=>a-b),pct=p=>sorted[Math.floor((sorted.length-1)*p)]??null,avg=a=>a.length?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2):null;
 return {matches:seeds.length,wins,unfinished,points,returnsMean:avg(rallies),returnsMedian:pct(.5),returnsP90:pct(.9),returnsMax:Math.max(0,...rallies),zeroReturnPct:rallies.length?Math.round(rallies.filter(n=>n===0).length/rallies.length*100):null,over12ReturnsPct:rallies.length?Math.round(rallies.filter(n=>n>12).length/rallies.length*100):null,rallySeconds:avg(durations),matchSeconds:avg(times)};
}

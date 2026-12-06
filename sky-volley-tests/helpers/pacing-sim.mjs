import {controller} from './balance-sim.mjs';

// Scripted controllers know the landing marker. This measures regression and
// pacing, not human skill, wall-clock rendering speed, pauses or network delay.
export function pacingBatch(api,{mode,kind,opponent=kind},seeds){
 const times=[],returns=[];let wins=0,unfinished=0,overFiveMinutes=0;
 for(const seed of seeds){
  const s=api.createMatch(mode,seed*991),a=controller(api,kind,seed,0),b=controller(api,opponent,seed+101,1);
  for(let frame=0;frame<120*600&&s.phase!=='over';frame++){
   const points=s.score[0]+s.score[1];
   api.step(s,1/120,{0:a(s),2:mode==='solo'?{}:b(s)});
   if(s.score[0]+s.score[1]>points)returns.push(Math.max(0,s.rally-1));
  }
  times.push(s.t);unfinished+=s.phase!=='over';wins+=s.score[0]>s.score[1];overFiveMinutes+=s.t>300;
 }
 const sorted=times.toSorted((a,b)=>a-b),rallies=returns.toSorted((a,b)=>a-b),round=n=>+n.toFixed(2);
 const percentile=(values,p)=>values[Math.max(0,Math.ceil(values.length*p)-1)]||0;
 return {matches:seeds.length,wins,unfinished,overFiveMinutes,medianSeconds:round(percentile(sorted,.5)),p95Seconds:round(percentile(sorted,.95)),maxSeconds:round(sorted.at(-1)||0),medianReturns:percentile(rallies,.5),zeroReturnPercent:round(returns.filter(n=>n===0).length/Math.max(1,returns.length)*100)};
}

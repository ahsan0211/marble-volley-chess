import {writeFileSync} from 'node:fs';
import * as physics from '../docs/sky-volley/physics.js';
import {pacingBatch} from './helpers/pacing-sim.mjs';

// Fresh holdout seeds. The scripted players see the public landing marker;
// results measure simulation pacing, not human skill or wall-clock frame rate.
const seeds=Array.from({length:120},(_,i)=>4301+i),results={};
const observations={contacts:0,shots:{},netContacts:0,aiDiveAttempts:0,aiDiveSaves:0,aiDivesWithoutContact:0,lateRescueTransfers:0};
const tracking=new WeakMap();
const api={...physics,step(s,dt,input){
 let t=tracking.get(s);if(!t){t={contact:0,dives:[null,null,null,null],rescue:[-1,-1]};tracking.set(s,t);}
 physics.step(s,dt,input);
 for(let i=0;i<4;i++){
  const p=s.players[i],isAI=s.mode==='demo'||i%2===1||s.mode==='solo'&&i===2;
  if(!isAI)continue;
  const start=p.motion?.dive?.t;
  if(start!==undefined&&t.dives[i]?.start!==start){
   if(t.dives[i]&&!t.dives[i].closed){observations.aiDivesWithoutContact++;t.dives[i].closed=true;}
   t.dives[i]={start,closed:false};observations.aiDiveAttempts++;
  }
 }
 if(s.contact?.id!==t.contact){
  t.contact=s.contact?.id||0;const c=s.contact;
  if(c?.player>=0){
   observations.contacts++;observations.shots[s.shotKind]=(observations.shots[s.shotKind]||0)+1;
   const d=t.dives[c.player];if(d&&!d.closed&&s.t-d.start<.32){observations.aiDiveSaves++;d.closed=true;}
  }else if(c?.kind==='net'||c?.kind==='tape')observations.netContacts++;
 }
 for(const d of t.dives)if(d&&!d.closed&&(s.t-d.start>.32||s.phase==='over')){observations.aiDivesWithoutContact++;d.closed=true;}
 for(let team=0;team<2;team++)if(s.receiverRescue?.[team]>=0&&s.receiverRescue[team]!==t.rescue[team]){t.rescue[team]=s.receiverRescue[team];observations.lateRescueTransfers++;}
}};
for(const mode of ['solo','local'])for(const kind of ['delayed','steady','attacking']){
 const name=`${mode}-${kind}`;results[name]=pacingBatch(api,{mode,kind},seeds);console.log(name,JSON.stringify(results[name]));
}
for(const [kind,opponent] of [['steady','attacking'],['delayed','steady']]){
 const name=`local-${kind}-v-${opponent}`;results[name]=pacingBatch(api,{mode:'local',kind,opponent},seeds);console.log(name,JSON.stringify(results[name]));
}
const played=Object.values(results),summary={matches:played.reduce((n,r)=>n+r.matches,0),unfinished:played.reduce((n,r)=>n+r.unfinished,0),overFiveMinutes:played.reduce((n,r)=>n+r.overFiveMinutes,0),medianRangeSeconds:[Math.min(...played.map(r=>r.medianSeconds)),Math.max(...played.map(r=>r.medianSeconds))],longestSeconds:Math.max(...played.map(r=>r.maxSeconds))};
const demo=pacingBatch(api,{mode:'demo',kind:'idle'},seeds.slice(0,40));
const report={version:'1.8.0',seedStart:4301,seedsPerScenario:120,stepHz:120,targetSeconds:300,maximumSimulationSeconds:600,summary,results,aiOnly40Matches:demo,observations,limits:'Scripted controllers know the landing marker. No human playtest, pause, rendering, multitouch or network-latency measurement. Five minutes remains a design target, never a forced ending.'};
if(process.argv.includes('--write'))writeFileSync(new URL('./tactics-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({summary,aiOnly40Matches:demo,observations},null,2));
if(summary.unfinished||demo.unfinished||Object.values(results).some(r=>r.p95Seconds>300||r.zeroReturnPercent>=5)||!observations.shots.roll||!observations.aiDiveSaves||!observations.aiDivesWithoutContact)process.exitCode=1;

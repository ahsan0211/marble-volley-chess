import {writeFileSync} from 'node:fs';
import * as physics from '../docs/sky-volley/physics.js';
import {pacingBatch} from './helpers/pacing-sim.mjs';

// New holdout, deliberately using the same imperfect scripted controllers as
// earlier releases. Simulation pacing does not establish human enjoyment.
const seeds=Array.from({length:60},(_,i)=>7301+i),results={},observations={clean:0,combo:0,save:0,roll:0};
const seen=new WeakMap();
const api={...physics,step(s,dt,input){physics.step(s,dt,input);if(s.contact?.id!==seen.get(s)){seen.set(s,s.contact?.id);const kind=s.contact?.feedback;if(kind in observations)observations[kind]++;}}};
for(const mode of ['solo','local'])for(const kind of ['delayed','steady','attacking']){
 const name=`${mode}-${kind}`;results[name]=pacingBatch(api,{mode,kind},seeds);console.log(name,JSON.stringify(results[name]));
}
for(const [kind,opponent] of [['steady','attacking'],['delayed','steady']]){
 const name=`local-${kind}-v-${opponent}`;results[name]=pacingBatch(api,{mode:'local',kind,opponent},seeds);console.log(name,JSON.stringify(results[name]));
}
const demo=pacingBatch(api,{mode:'demo',kind:'idle'},seeds.slice(0,40)),played=Object.values(results);
const summary={matches:played.reduce((n,r)=>n+r.matches,0),unfinished:played.reduce((n,r)=>n+r.unfinished,0),overFiveMinutes:played.reduce((n,r)=>n+r.overFiveMinutes,0),medianRangeSeconds:[Math.min(...played.map(r=>r.medianSeconds)),Math.max(...played.map(r=>r.medianSeconds))],longestSeconds:Math.max(...played.map(r=>r.maxSeconds))};
const report={version:'1.9.0',seedStart:7301,seedsPerScenario:60,stepHz:120,targetSeconds:300,summary,results,aiOnly40Matches:demo,observations,limits:'Scripted controllers know the landing marker. No claim of proven human enjoyment; pauses, frame rate, physical multitouch and network delay excluded. No forced five-minute ending.'};
if(process.argv.includes('--write'))writeFileSync(new URL('./feel-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({summary,aiOnly40Matches:demo,observations},null,2));
if(summary.unfinished||demo.unfinished||played.some(r=>r.p95Seconds>300||r.zeroReturnPercent>=5)||!observations.clean||!observations.combo||!observations.save||!observations.roll)process.exitCode=1;

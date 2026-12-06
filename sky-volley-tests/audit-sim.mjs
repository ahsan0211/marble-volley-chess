import {writeFileSync} from 'node:fs';
import * as physics from '../docs/sky-volley/physics.js';
import {pacingBatch} from './helpers/pacing-sim.mjs';
const seeds=Array.from({length:60},(_,i)=>9101+i),results={},observations={clean:0,combo:0,save:0,roll:0};
let maxSnapshotBytes=0,nonFiniteStates=0;const seen=new WeakMap();
const api={...physics,step(s,dt,input){physics.step(s,dt,input);if(s.contact?.id!==seen.get(s)){seen.set(s,s.contact?.id);const kind=s.contact?.feedback;if(kind in observations&&kind!=='clean')observations[kind]++;if(s.contact?.clean)observations.clean++;maxSnapshotBytes=Math.max(maxSnapshotBytes,Buffer.byteLength(JSON.stringify({type:'state',value:s}),'utf8'));if(![s.ball,...s.players].every(p=>['x','y','z'].every(k=>Number.isFinite(p[k]))))nonFiniteStates++;}}};
for(const mode of ['solo','local'])for(const kind of ['delayed','steady','attacking']){const name=`${mode}-${kind}`;results[name]=pacingBatch(api,{mode,kind},seeds);console.log(name,JSON.stringify(results[name]));}
for(const [kind,opponent] of [['steady','attacking'],['delayed','steady']]){const name=`local-${kind}-v-${opponent}`;results[name]=pacingBatch(api,{mode:'local',kind,opponent},seeds);console.log(name,JSON.stringify(results[name]));}
const demo=pacingBatch(api,{mode:'demo',kind:'idle'},seeds.slice(0,40)),played=Object.values(results);
const summary={matches:played.reduce((n,r)=>n+r.matches,0),unfinished:played.reduce((n,r)=>n+r.unfinished,0),overFiveMinutes:played.reduce((n,r)=>n+r.overFiveMinutes,0),medianRangeSeconds:[Math.min(...played.map(r=>r.medianSeconds)),Math.max(...played.map(r=>r.medianSeconds))],longestSeconds:Math.max(...played.map(r=>r.maxSeconds)),maxSnapshotBytes,nonFiniteStates};
const report={version:'1.10.0',seedStart:9101,seedsPerScenario:60,stepHz:120,targetSeconds:300,summary,results,aiOnly40Matches:demo,observations,limits:'Scripted controllers know the landing marker. Simulation pacing excludes pauses, rendering slowdowns, physical controls and real internet delay. No forced five-minute ending and no claim of proven human enjoyment.'};
if(process.argv.includes('--write'))writeFileSync(new URL('./audit-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({summary,demo,observations},null,2));
if(summary.unfinished||demo.unfinished||nonFiniteStates||maxSnapshotBytes>14000||played.some(r=>r.p95Seconds>300||r.zeroReturnPercent>=5)||!observations.clean||!observations.combo||!observations.save||!observations.roll)process.exitCode=1;

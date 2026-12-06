import {pathToFileURL,fileURLToPath} from 'node:url';
import {pacingBatch} from './helpers/pacing-sim.mjs';
const api=await import(pathToFileURL(process.argv[2]||fileURLToPath(new URL('../docs/sky-volley/physics.js',import.meta.url))));
const count=Number(process.argv[3]||120),start=Number(process.argv[4]||1001),seeds=Array.from({length:count},(_,i)=>start+i),results={};
for(const mode of ['solo','local'])for(const kind of ['delayed','steady','attacking'])results[`${mode}-${kind}`]=pacingBatch(api,{mode,kind},seeds);
results['local-steady-v-attacking']=pacingBatch(api,{mode:'local',kind:'steady',opponent:'attacking'},seeds);
results['local-delayed-v-steady']=pacingBatch(api,{mode:'local',kind:'delayed',opponent:'steady'},seeds);
console.log(JSON.stringify({seedStart:start,seedsPerScenario:count,stepHz:120,targetSeconds:300,maximumSimulationSeconds:600,results},null,2));

import {pathToFileURL,fileURLToPath} from 'node:url';
import {batch} from './helpers/balance-sim.mjs';
const api=await import(pathToFileURL(process.argv[2]||fileURLToPath(new URL('../docs/sky-volley/physics.js',import.meta.url))));
const count=Number(process.argv[3]||120),start=Number(process.argv[4]||1),seeds=Array.from({length:count},(_,i)=>start+i),result={};
for(const kind of ['idle','delayed','steady','attacking','demo'])result[kind]=batch(api,kind,seeds);
console.log(JSON.stringify({seedStart:start,seedCount:count,stepHz:120,maximumMatchSeconds:480,results:result},null,2));

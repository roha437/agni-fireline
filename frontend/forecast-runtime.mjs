import {ensemble} from './src/simulation/ensemble.ts';
import {createSimulationState} from './src/simulation/engine/simulationEngine.ts';
import {writeFileSync,mkdirSync} from 'node:fs';
const s=createSimulationState(),rows=[];
for(const size of [10,30,100]){
  const before=process.memoryUsage().rss;
  const {frames,...meta}=ensemble(s,{seed:417,size,mode:'physics'});
  rows.push({...meta,beforeRSS:before,afterRSS:process.memoryUsage().rss,peakKiB:process.resourceUsage().maxRSS,
    frames:frames.map(({minutes,expectedAffected,expectedBurned,p10,median,p90})=>({minutes,expectedAffected,expectedBurned,p10,median,p90}))});
  console.log(size,meta.ms,rows.at(-1).peakKiB);
}
mkdirSync('../reports/forecast-v1',{recursive:true});
writeFileSync('../reports/forecast-v1/runtime.json',JSON.stringify(rows,null,2),{flag:'wx'});

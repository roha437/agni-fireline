import {ensemble,eligible,future,tick,stream} from './src/simulation/ensemble.ts';
import {createDefaultConfig,createSimulationState} from './src/simulation/engine/simulationEngine.ts';
import {neighbors,exposures} from './src/simulation/exposures.ts';
import {writeFileSync} from 'node:fs';
const rows=[];
for(let n=0;n<26;n++){
  const seed=610001+n,forecastSeed=730001+n,truthSeed=930001+n;
  const config=createDefaultConfig({seed,scenarioEvents:[],strategy:'no_intervention'});
  Object.assign(config.initialWeather,{windFromDeg:n*47%360,windSpeedKmh:10+7*(n%5),humidityPct:15+6*(n%6)});
  if(n%2)config.initialIgnitions.push({row:17,col:18},{row:46,col:40});
  const s=createSimulationState(config);
  const f=ensemble(s,{seed:forecastSeed,size:30,mode:'physics'});
  for(let i=0;i<30;i++)if(stream(forecastSeed,i,seed)===truthSeed)throw Error('Seed overlap');
  const features=new Map(exposures(s,true).map(x=>[x.index,x.features]));
  const reachable=new Set();
  let edge=s.cells.flatMap((c,i)=>c.fireState==='burning'?[i]:[]);
  let truth=future(s,truthSeed,'physics');
  for(let k=1;k<=6;k++){
    truth=tick(truth);
    edge=[...new Set(edge.flatMap(neighbors))].filter(i=>eligible(s.cells[i])&&!reachable.has(i));
    edge.forEach(i=>reachable.add(i));
    const h=f.frames.find(x=>x.minutes===10*k);
    if(!h)continue;
    const ids=[...reachable];
    rows.push({seed,forecastSeed,truthSeed,development:n<6,minutes:h.minutes,ms:f.ms,weather:s.weather,ignitions:config.initialIgnitions,
      ids,estimated:ids.map(i=>h.ignition[i]),actual:ids.map(i=>Number(truth.cells[i].ignitedAtMin!=null)),
      neighbor:ids.map(i=>Number(features.has(i))),features:k===1?ids.map(i=>features.get(i)):undefined,
      arrival:ids.map(i=>h.arrival[i]),observed:ids.map(i=>truth.cells[i].ignitedAtMin),
      affected:truth.metrics.affectedAreaHa,burned:truth.metrics.burnedAreaHa,meanAffected:h.expectedAffected,
      meanBurned:h.expectedBurned,p10:h.p10,p90:h.p90,median:h.median});
  }
  console.log(seed);
}
writeFileSync(process.argv[2],JSON.stringify(rows),{flag:'wx'});

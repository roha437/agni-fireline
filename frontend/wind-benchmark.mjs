import {advanceSimulationStep,createSimulationState,createDefaultConfig} from './src/simulation/engine/simulationEngine.ts';
import {startShift,advancePair} from './src/simulation/windShift.ts';
import {shiftReport,difference,measures} from './src/simulation/comparison.ts';
import {writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const runs=[];
const horizon=120;
for(const condition of ['normal','dry_windy','multi_ignition','variable_wind']) {
  for(let i=0;i<6;i++){
    const seed=202601+runs.length;
    const cfg=createDefaultConfig({seed,scenarioEvents:[]});
    const weather=cfg.initialWeather;
    if(condition==='dry_windy') Object.assign(weather,{temperatureC:40,humidityPct:12,windSpeedKmh:35,fuelMoisture:.09});
    if(condition==='multi_ignition') cfg.initialIgnitions.push({row:18,col:18},{row:44,col:44});
    if(condition==='variable_wind') Object.assign(weather,{windFromDeg:i*60,windSpeedKmh:10+5*i,humidityPct:20+i*4});
    const live=advanceSimulationStep(createSimulationState(cfg));
    let pair=startShift(live);
    assert.deepEqual(pair.original.cells,pair.adaptive.cells);
    assert.deepEqual(pair.original.weather,pair.adaptive.weather);
    for(let j=0;j<horizon/10;j++){
      pair=advancePair(pair);
      for(const s of [pair.original,pair.adaptive]){
        assert.equal(s.agents.length,live.agents.length);
        assert.equal(s.agents.find(a=>a.id===s.shift.failed).available,false);
        assert.ok(s.agents.every(a=>a.remainingCapacity<=live.agents.find(v=>v.id===a.id).remainingCapacity));
      }
    }
    const {results,shift,firstReplanMs,windAfter,before}=shiftReport(pair);
    runs.push({seed,condition,weather,windAfter,ignitions:cfg.initialIgnitions,failed:shift.failed,spot:shift.spot,
      firstReplanMs,before,results:results.map(({agents,history,...r})=>r)});
  }
}
const stats=values=>{
  if(!values.length)return null;
  const mean=values.reduce((x,y)=>x+y,0)/values.length;
  return {mean,sd:Math.sqrt(values.reduce((sum,x)=>sum+(x-mean)**2,0)/values.length),n:values.length};
};
const summary={};
for(const key of Object.keys(measures)){
  const pairs=runs.map(r=>r.results.map(v=>v[key]));
  const differences=pairs.map(([a,b])=>difference(a,b));
  const complete=pairs.filter(p=>!p.includes(null));
  summary[key]={original:stats(complete.map(p=>p[0])),adaptive:stats(complete.map(p=>p[1])),
    ...Object.fromEntries(['win','tie','loss','unresolved'].map(k=>[k,differences.filter(d=>d.result===k).length]))};
}
const folder=new URL('../reports/',import.meta.url);
mkdirSync(folder,{recursive:true});
const columns=['seed','condition','windFrom','speedKmh','policy','firstReplanMs',...Object.keys(measures),'active','outcome'];
const csv=runs.flatMap(r=>r.results.map((s,i)=>[r.seed,r.condition,r.weather.windFromDeg,r.weather.windSpeedKmh,s.policy,
  i?r.firstReplanMs:null,...Object.keys(measures).map(k=>s[k]),s.metrics.activeFireCells,s.metrics.containmentOutcome].join(',')));
writeFileSync(new URL('wind-shift.csv',folder),[columns.join(','),...csv].join('\n'));
writeFileSync(new URL('wind-shift.json',folder),JSON.stringify({horizon,shiftMinute:10,synthetic:true,summary,runs},null,2));
console.log(JSON.stringify(summary));

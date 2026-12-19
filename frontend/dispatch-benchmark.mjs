import {createSimulationState,createDefaultConfig,advanceSimulationStep,beginStep,planDispatch,completePlannedStep} from './src/simulation/engine/simulationEngine.ts';
import {startShift} from './src/simulation/windShift.ts';
import {coverage,fronts} from './src/simulation/agents/predictive.ts';
import {stepPolicy,predictiveBranch} from './src/services/dispatch.ts';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const [url,out]=process.argv.slice(2);
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const options={url,modelId:read('../models/runs/active'),timeoutMs:15000};
const scenarios=read('../reports/wind-shift.json').runs.map(r=>({...r,suite:'regression',minute:10,increase:12,count:1}));
const categories=['normal','extreme_dry','strong_wind','variable_wind','multiple','delayed'];
for(let i=0;i<42;i++){
  const seed=410001+i, j=Math.floor(i/6), condition=categories[i%6];
  const {initialWeather:weather,initialIgnitions:ignitions}=createDefaultConfig({seed});
  const minute=condition==='delayed'?50+10*(j%2):10*(1+j%3);
  const events=[];
  if(condition==='extreme_dry')Object.assign(weather,{temperatureC:43,humidityPct:8,fuelMoisture:.06});
  if(condition==='strong_wind')weather.windSpeedKmh=46;
  if(condition==='variable_wind')for(const offset of [30,70])events.push({enabled:true,type:'wind_reversal',id:String(offset),label:'Turn',triggerAtMin:minute+offset,triggered:false,params:{newWindFromDeg:(50*j+offset*4)%360,newWindSpeedKmh:offset/2}});
  if(['multiple','delayed'].includes(condition))for(const [row,col] of [[7,8],[51,49],[20,31],[60,4],[60,59],[4,59],[42,10]])ignitions.push({row,col});
  scenarios.push({suite:'independent',seed,condition,weather,ignitions,events,minute,failed:'AG-0'+(1+(i+j)%6),count:1+j%2,increase:[5,8,12,15,20,25][(i+3*j)%6]});
}
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const runs=[],excluded=[],traces={};
function trace(s,prev){
  return {minute:s.elapsedMin,fronts:fronts(s.cells).groups,burned:s.cells.flatMap((c,i)=>c.fireState==='burned'?[i]:[]),
    agents:s.agents.map((a,i)=>({id:a.id,state:a.state,position:a.position,target:a.targetPosition,priority:a.assignedPriority,
      eta:a.estimatedArrivalMin,travel:a.travelDistanceM,capacity:a.remainingCapacity,spent:prev.agents[i].remainingCapacity-a.remainingCapacity})),
    decisions:s.decisions.filter(d=>d.timestampMin===s.elapsedMin).map(d=>[d.agentId,d.targetCell,d.reason]),
    events:s.events.filter(e=>e.timestampMin===s.elapsedMin).map(e=>e.message)};
}
for(const r of scenarios){
  const {seed,minute,increase,failed,count,condition,suite}=r;
  let live=createSimulationState({seed,initialWeather:r.weather,initialIgnitions:r.ignitions,scenarioEvents:r.events??[]});
  const initial=live;
  while(live.elapsedMin<minute)live=advanceSimulationStep(live);
  let pair;
  try{pair=startShift(live,increase,{failedId:failed,count,minute})}
  catch(e){if(suite==='regression')throw e;excluded.push({r,reason:String(e)});continue}
  const b=live.metrics;
  const ml=await predictiveBranch(pair.disrupted,options);
  assert.match(ml.dispatch.model,/fusion/i);
  for(const [k,start] of [pair.original,pair.adaptive,ml].entries()){
    assert.deepEqual(start.cells,pair.original.cells);
    assert.deepEqual(start.weather,pair.original.weather);
    const policy='ABC'[k],dispatch=[],inference=[],batch=[],total=[],ratios=[];
    let s=start,prev=live,ms=[pair.originalLatency,pair.adaptiveDispatchMs][k],usedML=0;
    const log=[202603,202611].includes(seed)?traces[seed+policy]=[trace(live,initial)]:null;
    for(let t=0;t<=12;t++){
      if(t){
        prev=s;
        if(k===2)s=await stepPolicy(s,options);
        else{
          const {state,newEvents}=beginStep(s);
          const time=performance.now();
          planDispatch(state,newEvents);
          ms=performance.now()-time;
          s=completePlannedStep(state,prev,newEvents);
        }
      }
      if(log)log.push(trace(s,prev));
      assert.equal(s.agents.length,live.agents.length);
      for(const [i,a] of s.agents.entries()){
        const old=prev.agents[i];
        assert.ok(a.remainingCapacity<=old.remainingCapacity);
        assert.ok(a.travelDistanceM-old.travelDistanceM<=(t?a.speedCellsPerStep*100:0)+1e-6);
        if(!t){assert.deepEqual(a.position,old.position);assert.equal(a.remainingCapacity,old.remainingCapacity)}
        if(a.id===failed){assert.equal(a.available,false);assert.deepEqual(a.position,old.position)}
      }
      assert.ok(prev.cells.every((c,i)=>c.fireState!=='burned'||s.cells[i].fireState==='burned'));
      if(!t||prev.metrics.activeFireCells){
        const d=s.dispatch;
        dispatch.push(d?.allocationMs??ms);
        total.push(d?.totalMs??ms);
        if(d?.batchMs!=null){batch.push(d.batchMs);assert.ok(d.inferenceMs>=0);inference.push(d.inferenceMs)}
        if(d?.mlUsed)usedML++;
        const f=coverage(s);
        if(f.fronts)ratios.push(f.covered/f.fronts);
      }
    }
    const m=s.metrics;
    const row={suite,condition,seed,minute,increase,failed,count,policy,priorBurn:b.burnedAreaHa,priorSpent:b.resourcesConsumed,
      burned:m.burnedAreaHa,extraBurnedHa:m.burnedAreaHa-b.burnedAreaHa,affected:m.affectedAreaHa,additionalAffectedHa:m.affectedAreaHa-b.affectedAreaHa,
      used:+(m.resourcesConsumed-b.resourcesConsumed).toFixed(2),km:+(m.totalTravelDistanceKm-b.totalTravelDistanceKm).toFixed(2),
      spentTotal:m.resourcesConsumed,kmTotal:m.totalTravelDistanceKm,contained:Number(m.containmentOutcome==='contained'),
      containment:m.containmentOutcome==='contained'?m.containmentTimeMin-minute:null,active:m.activeFireCells,
      failedCapacity:m.failedCapacity,violations:m.constraintViolations-b.constraintViolations,coverage:avg(ratios),
      dispatchMs:avg(dispatch),inferenceMs:avg(inference),batchMs:avg(batch),replanMs:avg(total),firstMs:total[0],usedML};
    if(r.results&&k<2)for(const key of ['extraBurnedHa','additionalAffectedHa','used','km','containment','violations'])assert.equal(row[key],r.results[k][key],seed+key);
    runs.push(row);
  }
  r.spots=pair.original.shift.spots;
  delete r.results;
  console.log(seed,runs.slice(-3).map(x=>x.extraBurnedHa));
}
for(const [name,data] of Object.entries({runs,traces,design:{options:{modelId:options.modelId},horizon:120,scenarios,excluded}}))
  writeFileSync(out+'/'+name+'.json',JSON.stringify(data,null,2));
writeFileSync(out+'/runs.csv',[Object.keys(runs[0]),...runs.map(Object.values)].map(a=>a.join(',')).join('\n'));

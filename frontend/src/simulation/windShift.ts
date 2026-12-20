import type { SimulationState, SimulationEvent } from '../types/domain';
import { cloneSimulationState, computeMetrics, igniteCellInPlace, planDispatch, buildSnapshot, advanceSimulationStep } from './engine/simulationEngine';

export interface Stress {
  minute?:number;
  failedId?:string;
  location?:{row:number;col:number};
  count?:number;
}
export function startShift(live:SimulationState, increase=12, stress:Stress={}) {
  if(stress.minute!=null && live.elapsedMin!==stress.minute)throw Error('Advance to the configured minute before triggering');
  if(!Number.isFinite(increase)||increase<0||increase>60)throw Error('Use a speed increase from 0 to 60 km/h');
  if(live.shift || !live.step || live.dataSource!=='synthetic_demo') throw Error('Advance the synthetic simulation by one step first.');
  const s=cloneSimulationState(live);
  const origins=s.cells.filter(c=>c.fireState==='burning').map(({row,col})=>({row,col}));
  if(!origins.length) throw Error('There must be a live fire. Trigger the shift earlier in your next run.');
  const failed=stress.failedId?s.agents.find(a=>a.id===stress.failedId && a.available):s.agents.filter(a=>a.available && ['moving','available','suppressing','assigned'].includes(a.state) && a.remainingCapacity>0)
    .sort((a,b)=>Number(!!b.targetPosition)-Number(!!a.targetPosition))[0];
  if(!failed || s.agents.filter(a=>a.available).length<2) throw Error('At least two working units are needed.');
  const n=stress.count??1;
  if(!Number.isInteger(n)||n<1||n>4)throw Error('Choose one to four secondary fires');
  const spots:{row:number;col:number}[]=[];
  for(let k=0;k<n;k++){
  const preferred=k===0?stress.location:undefined;
  const spotCell=s.cells.filter(c=>c.fireState==='unburned' && c.remainingFuel>0 && !c.blockedByEvent &&
    (!preferred || (c.row===preferred.row && c.col===preferred.col)) &&
    spots.every(o=>Math.hypot(o.row-c.row,o.col-c.col)>=16) &&
    origins.every(o=>Math.hypot(o.row-c.row,o.col-c.col)>=16))
    .sort((a,b)=>Math.hypot(a.row-24,a.col-42)-Math.hypot(b.row-24,b.col-42))[0];
  if(!spotCell || !igniteCellInPlace(spotCell,s.elapsedMin)) throw Error('No separate burnable site found.');
  spots.push({row:spotCell.row,col:spotCell.col});
  }
  const spot=spots[0];
  s.shift={failed:failed.id,spot,spots,origins,adaptive:false};
  s.isRunning=false;
  Object.assign(failed,{available:false,state:'unavailable',route:[],targetPosition:null,currentTask:null,estimatedArrivalMin:0});
  const w=s.weather;
  w.windFromDeg=(w.windFromDeg+180)%360;
  w.windSpeedKmh+=increase;
  w.lastUpdatedMin=s.elapsedMin;
  for(const c of s.cells){c.windFromDeg=w.windFromDeg;c.windSpeedKmh=w.windSpeedKmh;}
  // All policies start from the disruption before any post-shift allocation.
  const disrupted=structuredClone(s);
  delete disrupted.dispatch;
  if(s.config.strategy==='agni_predictive')s.config.strategy='predictive_optimised';
  const start=performance.now();
  const adaptive=structuredClone(s);
  adaptive.shift!.adaptive=true;
  adaptive.config.strategy='predictive_optimised';
  adaptive.config.ablationVariant='full_dynamic_replanning';
  let latency=0, originalLatency=0, adaptiveDispatchMs=0;
  for(const branch of [adaptive,s]){
    const events:SimulationEvent[]=[];
    const dispatchStart=performance.now();
    planDispatch(branch,events);
    if(branch===s) originalLatency=performance.now()-dispatchStart;
    else adaptiveDispatchMs=performance.now()-dispatchStart;
    if(branch===adaptive) latency=performance.now()-start;
    branch.metrics=computeMetrics(branch.cells,branch.agents,s.step,s.elapsedMin,true,null).metrics;
    branch.events=[{id:'wind-'+s.step,step:s.step,timestampMin:s.elapsedMin,category:'alert',severity:'critical',
      message:'Wind Shift · '+w.windFromDeg+'° FROM · '+w.windSpeedKmh+' km/h · '+failed.id+' failed · secondary ignition R'+spot.row+' C'+spot.col,coordinates:spot},...events,...branch.events];
    branch.history=[...branch.history.slice(0,-1),buildSnapshot(branch)];
  }
  disrupted.events=[s.events[0],...disrupted.events].slice(0,120);
  return {original:s,adaptive,disrupted,preShift:live,before:live.metrics,wind:live.weather,latency,originalLatency,adaptiveDispatchMs,afterWind:{...w},start:s.elapsedMin,seed:s.config.seed};
}
export type Pair=ReturnType<typeof startShift>&{labels?:string[]};
export function advancePair(p:Pair):Pair {
  return {...p,original:advanceSimulationStep(p.original),adaptive:advanceSimulationStep(p.adaptive)};
}

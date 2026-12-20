import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesSource,ensemble,stream,future,tick,eligible,quantile} from './ensemble';
import {createSimulationState,advanceSimulationStep} from './engine/simulationEngine';
import {startShift} from './windShift';
const opts={seed:18,size:3,mode:'physics' as const};
test('independent forecast streams, live state, RNG and exact cumulative horizons',()=>{
  const s=createSimulationState(),old=structuredClone(s);
  const a=ensemble(s,opts);
  assert.deepEqual(a.frames,ensemble(s,opts).frames);
  assert.deepEqual(s,old);
  assert.deepEqual(advanceSimulationStep(s),advanceSimulationStep(old));
  const keys=Array.from({length:100},(_,i)=>stream(opts.seed,i,s.config.seed));
  assert.equal(new Set(keys).size,100);
  assert.ok(!keys.includes(s.config.seed));
  assert.deepEqual(a.frames.map(f=>f.minutes),[10,30,60]);
  s.cells.forEach((c,i)=>{
    let last=0;
    for(const f of a.frames){
      const p=f.ignition[i];
      assert.ok(p>=last&&p<=1);last=p;
      if(!eligible(c))assert.equal(p,0);
      assert.equal(p,f.support[i]/opts.size);
      const arrival=f.arrival[i];
      assert.ok(p?arrival!==null&&arrival>=10&&arrival<=f.minutes:arrival===null);
      assert.ok(Math.abs(f.active[i]+f.burned[i]-f.affected[i])<1e-9);
    }
  });
  assert.equal(quantile([1,5],.5),3);
});
test('no fire, empty sample rejection, cancellation and no silent substitution',()=>{
  const s=createSimulationState({initialIgnitions:[],strategy:'agni_predictive'});
  assert.ok(ensemble(s,opts).frames.every(f=>!f.expectedAffected));
  assert.throws(()=>ensemble(s,{...opts,size:0}));
  assert.throws(()=>ensemble(s,opts,undefined,()=>true),/cancelled/);
  assert.throws(()=>ensemble(s,{...opts,mode:'continue'}),/unsupported/);
});
test('forecast copies preserve shift failures, prior spend and damage',()=>{
  let s=createSimulationState({initialIgnitions:[{row:37,col:24},{row:7,col:8},{row:51,col:49},{row:20,col:31},{row:60,col:4},{row:60,col:59},{row:4,col:59},{row:42,col:10}],seed:70001});
  for(let i=0;i<6;i++)s=advanceSimulationStep(s);
  assert.ok(s.metrics.resourcesConsumed&&s.metrics.burnedAreaHa);
  const p=startShift(s).adaptive;
  const f=future(p,987,'physics');
  assert.deepEqual(f.agents,p.agents);
  assert.notEqual(f.agents[0],p.agents[0]);
  assert.deepEqual(tick(f).agents,p.agents);
  assert.ok(ensemble(p,{...opts,mode:'continue'}).frames.every(h=>h.expectedBurned>=p.metrics.burnedAreaHa));
});

import {regions,susceptibility} from './vulnerability';
test('susceptibility needs measured inputs, never ignition labels, and regions merge diagonally',()=>{
  const s=createSimulationState({initialIgnitions:[]});
  const i=s.cells.findIndex((c,k)=>eligible(c)&&k%64<60&&k<3800&&eligible(s.cells[k+65]));
  const c=s.cells[i];
  assert.equal(susceptibility({...c,fuelMoisture:null}),null);
  assert.ok(susceptibility({...c,humidityPct:5})!>susceptibility({...c,humidityPct:90})!);
  assert.equal(susceptibility(c),susceptibility({...c,ignitedAtMin:100}));
  const v=s.cells.map(()=>0);v[i]=.6;v[i+65]=.4;
  const r=regions(s,v,.3,60);
  assert.equal(r.length,1);assert.equal(r[0].areaHa,2);
  assert.equal(r[0].distanceM,null);assert.equal(r[0].mean,.5);
});

test('same-minute replacements and Wind Shift invalidate the source, including late worker results',()=>{
  const s=advanceSimulationStep(createSimulationState());
  const source={s,settings:opts};
  assert.ok(matchesSource(source,source));
  for(const replacement of [advanceSimulationStep(s),createSimulationState(),startShift(s).adaptive,
    {...s,weather:{...s.weather,windSpeedKmh:41}}, {...s,config:{...s.config,strategy:'baseline_nearest' as const}},
    {...s,agents:s.agents.map(a=>({...a,available:false}))}]){
    assert.ok(!matchesSource(source,{...source,s:replacement}));
  }
  assert.ok(!matchesSource(source,{...source,settings:{...opts,size:10}}));
});

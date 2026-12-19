import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast,latestOnly} from './propagation';
import {exposures} from '../simulation/exposures';
import {advanceSimulationStep,createSimulationState,igniteCellInPlace,spreadProbabilityBetween} from '../simulation/engine/simulationEngine';
import {startShift,advancePair} from '../simulation/windShift';

test('two sources combine before burnout, no future draw or mutation',()=>{
  const state=createSimulationState({initialIgnitions:[],strategy:'no_intervention',scenarioEvents:[]});
  const i=state.cells.findIndex((c,j)=>c.col>0 && c.col<63 && [j-1,j,j+1].every(k=>state.cells[k].remainingFuel>0));
  const a=state.cells[i-1], b=state.cells[i+1], dst=state.cells[i];
  for(const src of [a,b]) {igniteCellInPlace(src,0);src.remainingFuel=.2}
  const before=structuredClone(state);
  const first=exposures(state);
  assert.deepEqual(state,before);
  state.config.seed+=15;
  assert.deepEqual(exposures(state),first);
  const features=first.find(row=>row.index===i)!.features;
  const probability=(src:typeof a)=>spreadProbabilityBetween(src,dst,0,dst.col-src.col,100,state.weather);
  assert.equal(features.physics,1-(1-probability(a))*(1-probability(b)));
  assert.equal(features.activeCount,2);
  assert.ok(features.physics>0 && features.physics<=1);
  assert.equal('target' in features,false);
});

test('one batch uses shared features and preserves genuine zeros',async t=>{
  const state=createSimulationState();
  const batch=exposures(state);
  const mock=t.mock.method(globalThis,'fetch',async (_:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));
    assert.deepEqual(body.rows,JSON.parse(JSON.stringify(batch.map(c=>c.features))));
    return Response.json({horizonMin:10,name:'agni_fusion',version:'2-test',probabilities:body.rows.map(()=>0)});
  });
  const result=await forecast('http://localhost:8000',state);
  assert.equal(mock.mock.callCount(),1);
  assert.equal(result.heat.filter(p=>p===0).length,batch.length);
  assert.ok(result.heat.includes(-1));
});

test('rejects unavailable backend without heuristic fallback or stale responses',async t=>{
  const next=latestOnly(), old=next(), current=next();
  assert.equal(old(),false);
  assert.equal(current(),true);
  t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')});
  await assert.rejects(forecast('http://localhost:8000',createSimulationState()),/Unable to reach/);
});

test('forecasting both shifted branches never changes allocations or restores failed unit',()=>{
  const live=advanceSimulationStep(createSimulationState());
  const pair=startShift(live);
  const expected=advancePair(structuredClone(pair));
  for(const state of [pair.original,pair.adaptive]){
    assert.equal(state.history.length,live.history.length);
    assert.deepEqual(state.history.slice(0,-1),live.history.slice(0,-1));
    assert.equal(state.weather.windSpeedKmh,live.weather.windSpeedKmh+12);
    assert.notDeepEqual(exposures(state),exposures(live));
  }
  const actual=advancePair(pair);
  assert.deepEqual(actual,expected);
  for(const state of [actual.original,actual.adaptive])
    assert.equal(state.agents.find(a=>a.id===state.shift!.failed)?.available,false);
});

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

import {comparisonCsv, difference, shiftReport} from '../simulation/comparison';
import {computeMapLayout,screenToGridCell,renderSimulationMap} from '../simulation/rendering/mapRenderer';
import {windTowardsVector} from '../utils/wind';

test('contained and isolated fires skip the server with separate empty states',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected HTTP')});
  let pair=startShift(advanceSimulationStep(createSimulationState({seed:202601})));
  const previous=structuredClone(pair.original.history);
  for(let i=0;i<5;i++)pair=advancePair(pair);
  for(const s of [pair.original,pair.adaptive]){
    assert.equal(s.metrics.containmentOutcome,'contained');
    const result=await forecast('',s);
    assert.match(result.message!,/Fire contained/);
    assert.deepEqual(result.heat,[]);
    assert.equal(s.metrics.adjacentExposure,0);
    assert.ok(s.metrics.backgroundHigh!>0);
    assert.equal(s.metrics.highRiskCells,s.metrics.backgroundHigh);
    assert.equal(s.metrics.movingUnits+s.metrics.suppressingUnits+s.metrics.assignedUnits,0);
    assert.ok(s.metrics.cooldownUnits>0);
    const failed=s.agents.find(u=>u.id===s.shift!.failed)!;
    assert.equal(failed.available,false);
    assert.equal(failed.remainingCapacity,s.metrics.failedCapacity);
    assert.equal(+(s.metrics.failedCapacity!+s.metrics.deployableCapacity!+s.metrics.cooldownCapacity!).toFixed(1),s.metrics.totalCapacityRemaining);
  }
  assert.deepEqual(pair.original.history.slice(0,previous.length),previous);
  const isolated=createSimulationState();
  for(const cell of isolated.cells)if(cell.fireState==='unburned')cell.remainingFuel=0;
  const result=await forecast('',isolated);
  assert.match(result.message!,/Active fire with no eligible/);
  assert.equal(mock.mock.callCount(),0);
});

test('measured differences handle ties, adverse results and right censoring',()=>{
  assert.deepEqual(difference(0,0),{delta:0,pct:null,result:'tie'});
  assert.deepEqual(difference(0,1),{delta:-1,pct:null,result:'loss'});
  assert.equal(difference(10,12).pct,-20);
  assert.equal(difference(12,null).result,'unresolved');
  assert.equal(difference(12,9).pct,25);
});

test('comparison JSON and CSV preserve pre-shift and independent branch costs',()=>{
  const pair=advancePair(startShift(advanceSimulationStep(createSimulationState())));
  const report=shiftReport(pair);
  const copy=JSON.parse(JSON.stringify(report));
  assert.equal(copy.windBefore.windFromDeg,pair.wind.windFromDeg);
  assert.equal(copy.firstReplanMs,pair.latency);
  assert.equal(copy.results[0].metrics.totalTravelDistanceKm,pair.original.metrics.totalTravelDistanceKm);
  assert.equal(copy.results[1].used,+(pair.adaptive.metrics.resourcesConsumed-pair.before.resourcesConsumed).toFixed(2));
  assert.equal(comparisonCsv(report).split('\n').length,3);
});

test('visual movement and wind follow the grid without modifying the simulation',()=>{
  const direction=windTowardsVector(225);
  assert.ok(direction.dRow<0 && direction.dCol>0);
  assert.ok(windTowardsVector(45).dRow>0 && windTowardsVector(45).dCol<0);
  const s=advanceSimulationStep(createSimulationState());
  const before=structuredClone(s);
  const ctx=new Proxy({measureText:()=>({width:20})},{get:(target,key)=>Reflect.get(target,key)??(()=>{})});
  for(const motion of [true,false]){
    renderSimulationMap(ctx as unknown as CanvasRenderingContext2D,800,620,s,{} as HTMLCanvasElement,{
      baseLayer:'terrain',layers:{agents:false},wind:motion,showCoords:true,showGrid:motion,
      zoom:2,panX:40,panY:12,pulsePhase:2,reducedMotion:!motion,selectedCell:null,hoveredCell:null,highlightedAgentId:null});
    assert.deepEqual(s,before);
    assert.deepEqual(advanceSimulationStep(s),advanceSimulationStep(before));
  }
});

test('zoomed cells round trip and clipped margins are not selectable',()=>{
  for(const [width,height] of [[1366,768],[1536,864],[1920,1080]]){
    const layout=computeMapLayout(width,height,true);
    const rect={width,height,left:14,top:18} as DOMRect;
    for(const zoom of [1,2,4.5]){
      const opts={zoom,panX:14,panY:21,showCoords:true};
      const x=rect.left+layout.originX+layout.boardSize/2+14+1.5*layout.cellPx*zoom;
      const y=rect.top+layout.originY+layout.boardSize/2+21-1.5*layout.cellPx*zoom;
      assert.deepEqual(screenToGridCell(x,y,rect,opts),{row:30,col:33});
      assert.equal(screenToGridCell(rect.left+1,y,rect,opts),null);
    }
  }
});

test('updated weather produces a new advisory batch from current conditions',async t=>{
  const state=createSimulationState();
  t.mock.method(globalThis,'fetch',async (_:unknown,init:RequestInit)=>{
    const {rows}=JSON.parse(String(init.body));
    return Response.json({horizonMin:10,name:'example',version:'2-test',probabilities:rows.map((r:{windSpeed:number})=>r.windSpeed/100)});
  });
  const first=await forecast('',state);
  state.weather.windSpeedKmh+=10;
  const second=await forecast('',state);
  assert.ok(second.max!>first.max!);
});

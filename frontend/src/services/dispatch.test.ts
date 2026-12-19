import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulationState,advanceSimulationStep,igniteCellInPlace} from '../simulation/engine/simulationEngine';
import {allocatePredictive,fronts} from '../simulation/agents/predictive';
import {canAgentTraverseCell} from '../simulation/agents/pathfinding';
import {stepPolicy,predictiveBranch} from './dispatch';
import {startShift} from '../simulation/windShift';
import {neighbors} from '../simulation/exposures';

function fixture(){
  const s=createSimulationState({initialIgnitions:[],strategy:'agni_predictive'});
  s.agents=[s.agents.find(a=>a.canCrossWater)!];
  s.agents[0].position={row:30,col:30};
  for(const col of [20,40]){
    const cell=s.cells[30*64+col];
    assert.ok(igniteCellInPlace(cell,0,.72));
  }
  return s;
}
function probabilities(left:number,right:number){
  const heat=Array(4096).fill(0);
  for(const j of neighbors(30*64+20))heat[j]=left;
  for(const j of neighbors(30*64+40))heat[j]=right;
  return {label:'test model',heat,time:'',count:16};
}

test('probability changes reverse the assignment, small changes retain a valid target',()=>{
  const s=fixture();
  assert.equal(allocatePredictive(s,probabilities(.8,.01)).decisions[0].targetCell.col,20);
  assert.equal(allocatePredictive(s,probabilities(.79,.8)).decisions[0].targetCell.col,20);
  assert.equal(allocatePredictive(s,probabilities(.01,.8)).decisions[0].targetCell.col,40);
});

test('disconnected, timed out, stale and nonlearned batches cannot advance dispatch',async t=>{
  const state=createSimulationState({strategy:'agni_predictive'});
  const original=structuredClone(state);
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')});
  await assert.rejects(stepPolicy(state,{url:''}),/Unable to reach/);
  mock.mock.mockImplementation((_:unknown,opts:RequestInit={})=>new Promise((_,reject)=>{
    opts.signal!.addEventListener('abort',()=>reject(new DOMException('Timeout','AbortError')));
  }));
  await assert.rejects(stepPolicy(state,{url:'',timeoutMs:10}),/timed out/);
  let name='physics';
  mock.mock.mockImplementation(async (_:unknown,opts:RequestInit={})=>Response.json({name,modelId:'test',version:'2-test',
    horizonMin:10,probabilities:JSON.parse(String(opts.body)).rows.map(()=>.3)}));
  await assert.rejects(stepPolicy(state,{url:''}),/trained/);
  name='agni_fusion';
  await assert.rejects(stepPolicy(state,{url:'',current:()=>false}),/Stale/);
  assert.deepEqual(state,original);
});

test('delayed disruption preserves actual prior losses and movement with three or more fronts',async t=>{
  t.mock.method(globalThis,'fetch',async (_:unknown,opts:RequestInit={})=>Response.json({name:'agni_fusion',modelId:'test',version:'2-test',
    horizonMin:10,probabilities:JSON.parse(String(opts.body)).rows.map(()=>.15)}));
  let s=createSimulationState({seed:70001,initialIgnitions:[{row:37,col:24},{row:7,col:8},{row:51,col:49},{row:20,col:31},{row:60,col:4},{row:60,col:59},{row:4,col:59},{row:42,col:10}]});
  for(let i=0;i<6;i++)s=advanceSimulationStep(s);
  assert.ok(s.metrics.resourcesConsumed>0 && s.metrics.burnedAreaHa>0,JSON.stringify(s.metrics));
  const before=structuredClone(s);
  const pair=startShift(s,18,{failedId:'AG-03',minute:60,count:2});
  const ml=await predictiveBranch(pair.disrupted,{url:''});
  assert.ok(fronts(ml.cells).groups.length>=3);
  assert.ok(ml.dispatch!.mlUsed);
  assert.equal(ml.metrics.resourcesConsumed,s.metrics.resourcesConsumed);
  assert.equal(ml.metrics.burnedAreaHa,s.metrics.burnedAreaHa);
  assert.deepEqual(ml.history.slice(0,-1),s.history.slice(0,-1));
  assert.deepEqual(ml.cells,pair.original.cells);
  assert.deepEqual(ml.weather,pair.adaptive.weather);
  assert.equal(new Set(ml.dispatch!.decisions.map(d=>JSON.stringify(d.targetCell))).size,ml.dispatch!.decisions.length);
  for(const [i,a] of ml.agents.entries()){
    assert.deepEqual(a.position,s.agents[i].position);
    assert.equal(a.travelDistanceM,s.agents[i].travelDistanceM);
    assert.equal(a.remainingCapacity,s.agents[i].remainingCapacity);
    if(a.id==='AG-03'||a.state==='cooldown')assert.ok(!ml.dispatch!.decisions.some(d=>d.agentId===a.id));
    assert.ok(a.route.every(p=>canAgentTraverseCell(a,ml.cells[p.row*64+p.col])));
  }
  const next=await stepPolicy(ml,{url:''});
  const repeat=await stepPolicy(ml,{url:''});
  assert.deepEqual(next.cells,repeat.cells);
  assert.deepEqual(next.agents,repeat.agents);
  assert.notEqual(next.agents[0],ml.agents[0]);
  for(const [i,a] of next.agents.entries()){
    const old=ml.agents[i];
    assert.ok(a.travelDistanceM-old.travelDistanceM<=a.speedCellsPerStep*100+1e-8);
    assert.ok(a.remainingCapacity<=old.remainingCapacity);
    if(a.id==='AG-03')assert.deepEqual(a,old);
  }
  assert.deepEqual(s,before);
});

import {advancePair} from '../simulation/windShift';
import {shiftReport} from '../simulation/comparison';

test('matched replays retain failed status and never turn an unfinished horizon into containment',()=>{
  const live=advanceSimulationStep(createSimulationState({scenarioEvents:[]}));
  const run=()=>{
    let pair=startShift(live);
    for(const branch of [pair.original,pair.adaptive]){
      branch.config.scenarioEvents.push({id:'restore',type:'agent_restoration',label:'restore',description:'',
        triggerAtMin:20,enabled:true,triggered:false,params:{agentId:branch.shift!.failed}});
    }
    assert.ok(shiftReport(pair).results.every(r=>r.containment===null));
    for(let i=0;i<24;i++)pair=advancePair(pair);
    const rows=shiftReport(pair).results;
    for(const r of rows)assert.equal(r.agents.find(a=>a.id===pair.original.shift!.failed)?.available,false);
    assert.ok(rows.some(r=>r.containment!==null));
    return rows.map(r=>r.history);
  };
  assert.deepEqual(run(),run());
});

test('inactive resources cannot compete for even the highest probability target',()=>{
  for(const changes of [{remainingCapacity:0},{remainingCooldownSteps:1},{available:false}]){
    const s=fixture();
    Object.assign(s.agents[0],changes);
    assert.equal(allocatePredictive(s,probabilities(1,1)).decisions.length,0);
  }
});

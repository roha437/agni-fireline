import type {SimulationEvent,SimulationState} from '../types/domain';
import {forecast} from './propagation';
import {allocatePredictive} from '../simulation/agents/predictive';
import {beginStep,completePlannedStep,advanceSimulationStep,updatePredictedArrivalTimes,computeMetrics,buildSnapshot,cloneSimulationState} from '../simulation/engine/simulationEngine';

export interface DispatchOptions {
  url:string;
  signal?:AbortSignal;
  current?:()=>boolean;
  timeoutMs?:number;
  modelId?:string;
}

export async function dispatch(s:SimulationState,options:DispatchOptions,events:SimulationEvent[]){
  const start=performance.now();
  if(s.shift)updatePredictedArrivalTimes(s.cells,s.weather);
  const before=performance.now();
  const f=await forecast(options.url,s,options.signal,{modelId:options.modelId,timeoutMs:options.timeoutMs??5000});
  if(options.signal?.aborted || options.current?.()===false)throw Error('Stale dispatch batch discarded');
  const received=performance.now();
  const result=allocatePredictive(s,f);
  const end=performance.now();
  s.dispatch={...result,model:f.label||null,modelId:f.modelId,mlUsed:result.decisions.some(d=>d.allocation?.mlUsed),
    inferenceMs:f.inferenceMs??null,batchMs:f.count?received-before:null,allocationMs:end-received,totalMs:end-start};
  s.decisions=[...result.decisions,...s.decisions].slice(0,80);
  for(const d of result.decisions)events.push({id:d.id,step:s.step,timestampMin:s.elapsedMin,category:'agent',
    severity:'info',coordinates:d.targetCell,message:d.agentId+' / '+d.reason});
}

export async function stepPolicy(prev:SimulationState,options:DispatchOptions){
  if(prev.config.strategy!=='agni_predictive')return advanceSimulationStep(prev);
  const {state,newEvents}=beginStep(prev);
  await dispatch(state,options,newEvents);
  return completePlannedStep(state,prev,newEvents);
}

export async function predictiveBranch(disrupted:SimulationState,options:DispatchOptions){
  const state=cloneSimulationState(disrupted);
  state.config.strategy='agni_predictive';
  const events:SimulationEvent[]=[];
  await dispatch(state,options,events);
  state.events=[...events,...state.events].slice(0,120);
  state.metrics=computeMetrics(state.cells,state.agents,state.step,state.elapsedMin,true,null).metrics;
  state.history=[...state.history.slice(0,-1),buildSnapshot(state)];
  return state;
}

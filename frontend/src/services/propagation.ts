import {apiRequest} from './apiClient';
import type {SimulationState} from '../types/domain';
import {exposures} from '../simulation/exposures';

export type Forecast = {inferenceMs?:number; heat:number[]; label:string; count:number; time:string; message?:string; mean?:number; max?:number; source?:string; modelId?:string};
type Response = {inferenceMs?:number;modelId?:string; datasetSource?:string; name:string; version:string; probabilities:number[]; horizonMin:number};

export function latestOnly() {
  let sequence=0;
  return () => {
    const id=++sequence;
    return ()=>sequence===id;
  };
}

export async function forecast(url:string,state:SimulationState,signal?:AbortSignal,dispatch?:{modelId?:string;timeoutMs?:number}):Promise<Forecast> {
  const empty=(message:string):Forecast=>({heat:[],count:0,label:'',time:'',message});
  if(!state.cells.some(c=>c.fireState==='burning')){
    return empty(state.metrics.containmentOutcome==='contained'
      ? 'Fire contained. No active spread predictions required.'
      : state.metrics.containmentOutcome==='exhausted_fuel'?'Fuel exhausted. No active spread.':'No active fire.');
  }
  const cells=exposures(state,dispatch?true:undefined);
  if(!cells.length) return empty('Active fire with no eligible unburned neighbours.');
  const result=await apiRequest<Response>(url,'/api/ml/predict',{
    method:'POST',signal,timeoutMs:dispatch?.timeoutMs??8000,body:JSON.stringify({exposure:true,modelId:dispatch?.modelId,rows:cells.map(c=>c.features)})
  });
  if(dispatch && (!result.modelId || !result.version || result.name==='physics' ||
    (dispatch.modelId && dispatch.modelId!==result.modelId))) throw Error('Activate a trained version 2 ML model in Research Lab');
  const p=result.probabilities;
  if(result.horizonMin!==10 || p.length!==cells.length || p.some(v=>!Number.isFinite(v)||v<0||v>1))
    throw Error('Invalid prediction batch');
  const heat=Array<number>(4096).fill(-1);
  cells.forEach(({index},i)=>{heat[index]=p[i]});
  return {heat,inferenceMs:result.inferenceMs,modelId:result.modelId,source:result.datasetSource,mean:p.reduce((a,b)=>a+b,0)/p.length,max:Math.max(...p),label:result.name+' '+result.version,count:p.length,time:new Date().toLocaleTimeString()};
}

import {apiRequest} from './apiClient';
import type {SimulationState} from '../types/domain';
import {exposures} from '../simulation/exposures';

export type Forecast = {heat:number[]; label:string; count:number; time:string};
type Response = {name:string; version:string; probabilities:number[]; horizonMin:number};

export function latestOnly() {
  let sequence=0;
  return () => {
    const id=++sequence;
    return ()=>sequence===id;
  };
}

export async function forecast(url:string,state:SimulationState,signal?:AbortSignal):Promise<Forecast> {
  const cells=exposures(state);
  if(!cells.length) throw Error('No eligible unburned cells beside active fire');
  const result=await apiRequest<Response>(url,'/api/ml/predict',{
    method:'POST',signal,body:JSON.stringify({exposure:true,rows:cells.map(c=>c.features)})
  });
  const p=result.probabilities;
  if(result.horizonMin!==10 || p.length!==cells.length || p.some(v=>!Number.isFinite(v)||v<0||v>1))
    throw Error('Invalid prediction batch');
  const heat=Array<number>(4096).fill(-1);
  cells.forEach(({index},i)=>{heat[index]=p[i]});
  return {heat,label:result.name+' '+result.version,count:p.length,time:new Date().toLocaleTimeString()};
}

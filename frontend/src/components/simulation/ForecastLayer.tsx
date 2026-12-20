import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {useAgniStore} from '../../store/useAgniStore';
import type {SimulationState} from '../../types/domain';
import type {Forecast} from '../../services/propagation';

export function useForecast(state:SimulationState|null,enabled:boolean,version='') {
  const url=useAgniStore(s=>s.settings.backendUrl);
  const worker=useRef<Worker|null>(null);
  const seq=useRef(0);
  const [response,setResponse]=useState<{state:SimulationState;url:string;version:string;result?:Forecast;error?:string}>();
  useEffect(()=>{
    if(!enabled) return;
    const instance=new Worker(new URL('../../services/forecast.worker.ts',import.meta.url),{type:'module'});
    worker.current=instance;
    return ()=>{instance.terminate();worker.current=null};
  },[enabled]);
  useEffect(()=>{
    setResponse(undefined);
    const instance=worker.current;
    if(!instance||!state||!enabled) return;
    const id=++seq.current;
    instance.onmessage=({data})=>{
      if(data.id===id) setResponse({state,url,version,result:data.result,error:data.error});
    };
    instance.onerror=()=>setResponse({state,url,version,error:'Forecast worker unavailable'});
    instance.postMessage({id,url,state:{...state,history:[],events:[],decisions:[]}});
    return ()=>{instance.onmessage=null;instance.postMessage({id,state:null})};
  },[state,url,enabled,version]);
  return enabled && response?.state===state && response?.url===url && response?.version===version ? response : undefined;
}

export const MlStatus=createContext('Checking');
export type Layer='none'|'heuristic'|'ml';
export function LayerPicker({layer,change}:{layer:Layer;change:(v:Layer)=>void}){
  return <div className="layer-picker" role="group" aria-label="Prediction mode">
    {(['none','heuristic','ml'] as const).map((v,i)=><button type="button" key={v} aria-pressed={v===layer}
      onClick={()=>change(v)}>{['None','Heuristic risk','ML probability'][i]}</button>)}
  </div>;
}

export function ForecastStatus({value,index}:{value:ReturnType<typeof useForecast>;index?:number}) {
  const status=useContext(MlStatus);
  const f=value?.result;
  const p=index==null?undefined:f?.heat[index];
  if(!f || f.message) return <div role="status" className={value?.error?'text-amber-300':'text-sky-200'}>
    {f?.message || value?.error || 'Requesting model predictions...'}</div>;
  return <div role="status" className="prediction" title={f.source}>
    <b>{f.label}</b> <span>{f.label.startsWith('physics ')?'Physics baseline':'Trained model'} / ML {status}</span> <span>+10 min / {f.time}</span>
    <span>{f.count} exposed / Synthetic advisory</span>
    <span>Mean {((f.mean!)*100).toFixed(1)}% / Peak {((f.max!)*100).toFixed(1)}%</span>
    <span><i className="text-sky-300">Blue &lt;5%</i> <i className="text-amber-300">Amber 5-&lt;15%</i> <i className="text-red-300">Red 15%+</i></span>
    <span>Diamonds only / others unscored</span>
    {p!==undefined && <b>Selected {p<0?'ineligible':(100*p).toFixed(2)+'%'}</b>}
  </div>;
}

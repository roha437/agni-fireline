import {useEffect,useRef,useState} from 'react';
import {useAgniStore} from '../../store/useAgniStore';
import type {SimulationState} from '../../types/domain';
import type {Forecast} from '../../services/propagation';

export function useForecast(state:SimulationState|null,enabled:boolean) {
  const url=useAgniStore(s=>s.settings.backendUrl);
  const worker=useRef<Worker|null>(null);
  const seq=useRef(0);
  const [response,setResponse]=useState<{state:SimulationState;url:string;result?:Forecast;error?:string}>();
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
      if(data.id===id) setResponse({state,url,result:data.result,error:data.error});
    };
    instance.onerror=()=>setResponse({state,url,error:'Forecast worker unavailable'});
    instance.postMessage({id,url,state:{...state,history:[],events:[],decisions:[]}});
    return ()=>{instance.onmessage=null;instance.postMessage({id,state:null})};
  },[state,url,enabled]);
  return enabled && response?.state===state && response?.url===url ? response : undefined;
}

export function ForecastStatus({value,index}:{value:ReturnType<typeof useForecast>;index?:number}) {
  const f=value?.result;
  const p=index==null?undefined:f?.heat[index];
  return <span role="status" className="text-xs text-[#B9DEFF]">
    {f ? <>{f.label} / {f.time} / +10 min / {f.count} exposed / Synthetic advisory
      <span className="text-sky-300"> Blue &lt;5%</span> <span className="text-amber-300">Amber 5-15%</span>
      <span className="text-red-300"> Red 15%+</span> / Unshaded ineligible
      {p!==undefined && <b> / Selected {p<0?'ineligible':(100*p).toFixed(2)+'%'}</b>}
    </> : value?.error || 'Requesting active model predictions...'}
  </span>;
}

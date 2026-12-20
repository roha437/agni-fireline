import {useEffect,useRef,useState} from 'react';
import type {SimulationState} from '../../types/domain';
import type {Ensemble} from '../../simulation/ensemble';
import {regions} from '../../simulation/vulnerability';

// Both snapshots are fixed at the disruption minute, even during pair playback.
export function ShiftOutlook({before,after}:{before:SimulationState;after:SimulationState}){
  const [text,setText]=useState('');
  const [busy,setBusy]=useState(false);
  const job=useRef<Worker|null>(null);
  useEffect(()=>()=>{job.current?.terminate();job.current=null},[before,after]);
  function run(){
    if(job.current){job.current.terminate();job.current=null;setBusy(false);setText('');return}
    const w=new Worker(new URL('../../services/ensemble.worker.ts',import.meta.url),{type:'module'});
    job.current=w;setBusy(true);
    function finish(message:string){
      if(w!==job.current)return;
      setText(message);setBusy(false);w.terminate();job.current=null;
    }
    w.onerror=()=>finish('Shift outlook unavailable');
    w.onmessage=({data})=>{
      if(w!==job.current)return;
      if(data.error){finish(data.error);return}
      if(data.progress){setText(data.progress+' / 20 futures');return}
      const a:Ensemble=data.prior,b:Ensemble=data.result;
      const x=a.frames[2],y=b.frames[2];
      const added=y.ignition.filter((p,i)=>p>=.2&&x.ignition[i]<.2).length;
      const zones=regions(after,y.ignition,.2,60,y.arrival);
      const peak=zones[0]?.peak;
      finish('Combined shift at T+'+a.minute+' / +60 min, 10 matched futures each, no future suppression / expected affected '+
        x.expectedAffected.toFixed(1)+' to '+y.expectedAffected.toFixed(1)+' ha / '+added+' new ha at 20%+ ignition / '+
        zones.length+' post-shift clusters'+(peak==null?'':' / top cluster peak R'+after.cells[peak].row+' C'+after.cells[peak].col)+
        ' / '+(a.ms+b.ms).toFixed(0)+' ms');
    };
    w.postMessage({before,snapshot:after,settings:{size:10,seed:417,mode:'physics'}});
  }
  return <div className="tools"><button onClick={run}>{busy?'Cancel outlook':'Compare shift risk'}</button>
    <span data-shift-outlook aria-live="polite">{text}</span></div>;
}

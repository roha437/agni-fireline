import type {SimulationState} from '../../types/domain';
import {useAgniStore} from '../../store/useAgniStore';

export function DispatchPanel({state,live=false}:{state:SimulationState;live?:boolean}){
  const error=useAgniStore(s=>s.lastError);
  if(state.config.strategy!=='agni_predictive')return null;
  const d=state.dispatch;
  return <div className="text-xs text-[#B9DEFF]">
    {live&&error&&<div role="alert">{error} <button onClick={()=>useAgniStore.getState().setStrategy('predictive_optimised')}>Use local optimised</button></div>}
    <details className="dispatch-details">
      <summary className="cursor-pointer">AGNI Predictive Allocation / {d?
        (d.model??'No exposures')+' / ML '+(d.mlUsed?'used':'unused')+' / total replan '+d.totalMs.toFixed(1)+' ms':'awaiting step'}</summary>
      {d&&<div className="absolute z-50 max-h-64 max-w-sm overflow-auto rounded-lg p-3 bg-[#071734] border border-[#5BAFF9]/40 shadow-xl">
        {d.covered}/{d.fronts} fronts assigned / allocation {d.allocationMs.toFixed(2)} ms / inference {d.inferenceMs?.toFixed(2)??'n/a'} ms
        {d.decisions.map(a=><div key={a.id} className="py-2 border-t border-[#5BAFF9]/30">
          <b>{a.agentId} to R{a.targetCell.row} C{a.targetCell.col} / ETA {a.estimatedTravelMin} min</b>
          <div>Peak neighbour {a.allocation?.probability==null?'n/a':(100*a.allocation.probability).toFixed(1)+'%'} / cost {a.allocation?.cost} per attempt / ML {a.allocation?.mlUsed?'yes':'no'}</div>
          {a.reason}
        </div>)}
      </div>}
    </details>
  </div>;
}

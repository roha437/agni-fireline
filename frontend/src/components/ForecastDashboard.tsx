import {useEffect,useState,useRef,useMemo} from 'react';
import {useAgniStore} from '../store/useAgniStore';
import {FireMapCanvas} from './simulation/FireMapCanvas';
import {useForecast} from './simulation/ForecastLayer';
import {apiRequest} from '../services/apiClient';
import type {ModelRegistry} from '../types/domain';
import {matchesSource,horizons,type Ensemble,type Settings,eligible} from '../simulation/ensemble';
import {neighbors} from '../simulation/exposures';
import {downloadTextFile} from '../utils/math';

import {regions,susceptibility,factors,category} from '../simulation/vulnerability';
const environmental='Environmental ignition susceptibility \u2014 heuristic';
const layers=['Future ignition','Arrival time','Uncertainty','ML next step','Current state',environmental];
const fmt=(x?:number|null)=>x==null?'Unavailable':Number(x.toFixed(2)).toString();
const pct=(x?:number|null)=>x==null||x<0?'Unavailable':fmt(x*100)+'%';
type Output={result:Ensemble;prior?:Ensemble};
export function ForecastDashboard(){
  const s=useAgniStore(x=>x.simulation);
  const pause=useAgniStore(x=>x.pauseSimulation);
  const url=useAgniStore(x=>x.settings.backendUrl);
  const [model,setModel]=useState('Checking registry');
  const [settings,configure]=useState<Settings>({mode:'physics',size:30,seed:417});
  const [layer,show]=useState(layers[0]),[minute,select]=useState(60);
  const [index,pick]=useState<number>();
  const [output,save]=useState<Output>();
  const [progress,update]=useState<number>();
  const [message,status]=useState('');
  const worker=useRef<Worker|null>(null);
  const root=useRef<HTMLDivElement>(null);
  const [full,expand]=useState(false);
  const ml=useForecast(s,layer==='ML next step',model);
  const source=useMemo(()=>({s,settings}),[s,settings]);
  const snapshot=useRef<typeof source|undefined>(undefined);
  const result=matchesSource(snapshot.current,source)?output?.result:undefined;
  const frame=result?.frames.find(x=>x.minutes===minute);
  const c=index==null?null:s.cells[index];
  function stop(){
    worker.current?.terminate();worker.current=null;
  }
  useEffect(()=>{
    if(snapshot.current&&snapshot.current!==source){
      stop();save(undefined);update(undefined);status('Snapshot or settings changed. Run a fresh forecast.');
    }
    return stop;
  },[source]);
  useEffect(()=>{
    let alive=true;
    async function refresh(){
      let label='Registry offline';
      try{
        const r=await apiRequest<ModelRegistry>(url,'/api/ml/models',{timeoutMs:3000});
        const m=r.models.find(m=>m.id===r.activeModelId);
        label=m?m.name+' '+m.version:'No active model';
      }catch{/* Physics remains available. */}
      if(alive)setModel(label);
    }
    void refresh();const id=setInterval(refresh,5000);
    return ()=>{alive=false;clearInterval(id)};
  },[url]);
  function run(){
    stop();snapshot.current=source;save(undefined);update(0);status('');
    const w=new Worker(new URL('../services/ensemble.worker.ts',import.meta.url),{type:'module'});
    worker.current=w;
    w.onerror=()=>{if(worker.current===w){status('Forecast worker unavailable');stop();update(undefined)}};
    w.onmessage=({data})=>{
      if(worker.current!==w||!matchesSource(snapshot.current,{s:useAgniStore.getState().simulation,settings}))return;
      if(data.progress!=null){update(data.progress);return}
      stop();update(undefined);
      if(data.error)status(data.error);
      else{save(data);show('Future ignition');select(60)}
    };
    w.postMessage({snapshot:{...s,history:[],events:[],decisions:[]},settings});
  }
  const env=layer===environmental;
  const [cutoff,setCutoff]=useState(.1),[indexCut,setIndexCut]=useState(.72);
  const threshold=env?indexCut:cutoff;
  const values=useMemo(()=>env?s.cells.map(c=>susceptibility(c)??-1):layer==='ML next step'?ml?.result?.heat:frame?.ignition,[env,s,layer,ml,frame]);
  const zones=useMemo(()=>values?regions(s,values,threshold,minute,env||layer==='ML next step'?undefined:frame?.arrival):[],[values,s,threshold,minute,env,layer,frame]);
  const heat=useMemo(()=>{
    if(env)return values?.map(v=>v<0?-1:v>=.8?.2:v>=.65?.1:v>=.45?.01:-1);
    if(layer==='ML next step')return ml?.result?.heat;
    if(!frame||layer==='Current state')return undefined;
    return frame.ignition.map((p,i)=>{
      if(!p)return -1;
      if(layer==='Arrival time')return frame.arrival[i]!<=10?.2:frame.arrival[i]!<=30?.1:.01;
      if(layer==='Uncertainty')return p*(1-p)||-1;
      return p;
    });
  },[frame,layer,ml,env,values]);
  const ready=!env&&!!frame&&layer!=='Current state'&&layer!=='ML next step';
  return <div className={'forecast-room '+(full?'forecast-full':'')} ref={root} onKeyDown={e=>{if(e.key==='Escape')expand(false)}}>
    <div className="gb-panel rounded-xl p-3">
      <div className="fc-row"><h2>Fire outlook</h2><span>Synthetic / T+{s.elapsedMin} min / {model}</span>
        <button className="ml-auto" onClick={()=>expand(!full)}>{full?'Exit full screen':'Full screen'}</button>
        <button disabled={!result} onClick={()=>downloadTextFile(JSON.stringify({...output,layer,minute,threshold,zones,model,ml:ml?.result}),'agni-forecast.json','application/json')}>Export JSON</button>
      </div>
      <div className="fc-row mt-2">
        <select aria-label="Forecast assumption" value={settings.mode} onChange={e=>configure({...settings,mode:e.target.value as Settings['mode']})}>
          <option value="physics">Physics / no future suppression</option>
          <option value="continue" disabled={s.config.strategy==='agni_predictive'}>Continue {s.shift?.adaptive?'adaptive':s.config.strategy}</option>
        </select>
        <select aria-label="Ensemble size" value={settings.size} onChange={e=>configure({...settings,size:+e.target.value})}>
          {[10,30,100].map(n=><option key={n} value={n}>{n} futures</option>)}
        </select>
        <label>Seed <input type="number" min="0" max="4294967295" value={settings.seed} onChange={e=>configure({...settings,seed:+e.target.value})}/></label>
        {s.isRunning&&<button onClick={pause}>Pause live simulation to forecast</button>}
        <button className="gb-btn-primary" disabled={s.isRunning||progress!=null} onClick={run}>Run forecast</button>
        <button disabled={progress==null} onClick={()=>{stop();update(undefined);status('Forecast cancelled')}}>Cancel forecast</button>
        {progress!=null&&<progress max={settings.size} value={progress}/>}
        <span>Weather held / scheduled events excluded</span>
      </div>
      {message&&<p role="status">{message}</p>}
    </div>
    <div className="fc-columns">
      <section className="gb-panel rounded-xl p-3">
        <div className="fc-row">
          {[0,...horizons].map(n=><button key={n} aria-pressed={minute===n} onClick={()=>{select(n);if(!n)show('Current state');else if(env||['Current state','ML next step'].includes(layer))show('Future ignition')}}>{n?'+'+n+' min':'Current'}</button>)}
          <select aria-label="Forecast layer" value={layer} onChange={e=>{const l=e.target.value;show(l);select(l===environmental||l==='Current state'?0:l==='ML next step'?10:minute||60)}}>
            {layers.map(l=><option key={l}>{l}</option>)}
          </select>
        </div>
        <div className="fc-map"><FireMapCanvas state={s} showLegend={false} label={layer} probabilityHeatmap={heat}
          overlays={{risk:false,fire:true,agents:true,routes:false}} selectedCell={c} onCellClick={p=>pick(p.row*64+p.col)}/></div>
        <p>Solid fire = current. {layer==='Current state'?'Orange / active, charcoal / burned, cyan / suppressed':
          env?'Index diamonds / low unmarked below 0.45, moderate blue 0.45+, high amber 0.65+, critical red 0.80+. No time horizon or calibrated probability.':
          layer==='Arrival time'?'Diamonds / red by 10, amber by 30, blue later (mean minutes given ignition)':
          layer==='Uncertainty'?'Ignition variance p(1-p) / blue below 0.05, amber 0.05+, red 0.15+. Zero hidden.':
          'Diamonds / blue below 5%, amber 5%+, red 15%+. Zero ensemble hits hidden.'}</p>
        {layer==='ML next step'&&<p>{ml?.error||ml?.result?.message||ml?.result?.label||'Requesting one-step model'}</p>}
      </section>
      <aside>
        <section className="gb-panel rounded-xl p-3">
          <h3>{ready?'Outlook at +'+minute+' min':'Current footprint'}</h3>
          {ready&&result?<div data-forecast={minute}>
            <p>Based on {result.settings.size} simulated futures / {fmt(result.ms)} ms</p>
            <p>{new Date(result.generated).toLocaleString()}</p>
            <div className="fc-row my-2"><strong>{fmt(frame.expectedAffected)} ha affected</strong><strong>{fmt(frame.expectedBurned)} ha burned</strong></div>
            <p>Expected totals including prior losses / current snapshot</p>
            <p title="Variation between simulated futures">Burned area P10 / median / P90 (ha)</p>
            <b>{[frame.p10,frame.median,frame.p90].map(fmt).join(' / ')}</b>
            <div className="fc-bars">{[...frame.burnAreas].sort((a,b)=>a-b).map((v,i)=><i key={i} title={v+' ha'} style={{height:100*v/Math.max(1,...frame.burnAreas)+'%'}}/>)}</div>
            <p>Each bar is one future. Percentiles show synthetic variability. No field validation.</p>
          </div>:<p>{s.metrics.affectedAreaHa} ha affected / {s.metrics.burnedAreaHa} ha burned. {layer==='ML next step'?'One-step ML only.':!result?'Run an ensemble for future layers.':''}</p>}
        </section>
        <section className="gb-panel rounded-xl p-3">
          <h3>Cell inspector</h3>
          {c&&index!=null?<><p>R{c.row} C{c.col} / {c.vegetationType} / {fmt(c.elevationM)} m</p>
            <p>{c.fireState} / moisture {pct(c.fuelMoisture)}</p>
            <p>{eligible(c)&&neighbors(index).some(i=>s.cells[i].fireState==='burning')?'Adjacent exposure':'No immediate exposure'}</p>
            <p>Environmental index {fmt(susceptibility(c))} {category(susceptibility(c))}</p>
            {env&&<p>Weighted inputs / {Object.entries(factors(c)??{}).map(([name,v])=>name+' '+fmt(v)).join(' / ')}</p>}
            {layer==='ML next step'&&<p>ML +10 min {pct(ml?.result?.heat[index])}</p>}
            {result&&eligible(c)&&result.frames.map(f=><p key={f.minutes}>+{f.minutes} min ignition {pct(f.ignition[index])} ({f.support[index]}/{settings.size})</p>)}
            {ready&&<><p>Active {pct(frame.active[index])} / burned {pct(frame.burned[index])} / affected {pct(frame.affected[index])}</p>
              <p>Conditional arrival {frame.arrival[index]==null?'unavailable':'+'+fmt(frame.arrival[index])+' min'}</p>
              {eligible(c)&&<p>Ignition variance {fmt(frame.ignition[index]*(1-frame.ignition[index]))}</p>}</>}
          </>:<p>Select a terrain cell to inspect exposure and arrival.</p>}
        </section>
        {values&&<section className="gb-panel rounded-xl p-3">
          <h3>{env?'Environmental clusters':layer==='ML next step'?'ML exposure regions':'Ignition regions +'+minute+' min'}</h3>
          <label>Minimum {env?'index':'probability'} {fmt(threshold)} <input type="range" min=".01" max="1" step=".01" value={threshold} onChange={e=>(env?setIndexCut:setCutoff)(+e.target.value)}/></label>
          <div className="max-h-56 overflow-auto">
            {!zones.length&&<p>No regions above threshold</p>}
            {zones.map(z=><details key={z.id} className="fc-zone">
              <summary className="cursor-pointer">#{z.id} / {z.areaHa} cells ({z.areaHa} ha) / mean {(env?fmt:pct)(z.mean)}</summary>
              <p>Peak {(env?fmt:pct)(z.max)} / {z.vegetation} / {z.contributors.join(', ')}</p>
              <p>{z.distanceM==null?'No active fire':z.distanceM+' m from fire'} / within 1 km {z.nearby.join(', ')||'none'}</p>
              {z.arrival!=null&&<p>Conditional arrival +{fmt(z.arrival)} min</p>}
              <button onClick={()=>pick(z.peak)}>Inspect peak cell</button>
            </details>)}
          </div>
        </section>}
      </aside>
    </div>
  </div>;
}

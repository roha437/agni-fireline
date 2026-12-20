import {ShiftOutlook} from './ShiftOutlook';
import {DispatchPanel} from './DispatchPanel';
import {stepPolicy,predictiveBranch} from '../../services/dispatch';
import { useState, useEffect, useRef } from 'react';
import {useForecast,ForecastStatus,LayerPicker,type Layer} from './ForecastLayer';
import {createPortal} from 'react-dom';
import {useAgniStore} from '../../store/useAgniStore';
import {FireMapCanvas} from './FireMapCanvas';
import {startShift,type Pair} from '../../simulation/windShift';
import {shiftReport,difference,measures,comparisonCsv} from '../../simulation/comparison';
import {downloadTextFile} from '../../utils/math';

export function WindShift({onCompare}:{onCompare?:(open:boolean)=>void}){
  const [pair,setPair]=useState<Pair|null>(null);
  const [increase,setIncrease]=useState(12);
  const [error,setError]=useState('');
  const [running,setRunning]=useState(false);
  const [layer,change]=useState<Layer>('none');
  const [wind,setWind]=useState(true);
  const [camera,setCamera]=useState({zoom:1,pan:{x:0,y:0}});
  const ml=layer==='ml';
  const original=useForecast(pair?.original??null,ml&&!!pair);
  const adaptive=useForecast(pair?.adaptive??null,ml&&!!pair);
  const sim=useAgniStore(s=>s.simulation);
  const demo=useAgniStore(s=>s.engineMode==='demo');
  const reduced=useAgniStore(s=>s.settings.reducedMotion);
  const url=useAgniStore(s=>s.settings.backendUrl);
  const [choice,choose]=useState('');
  useEffect(()=>choose(''),[sim.config.strategy]);
  const policies=choice||(sim.config.strategy==='agni_predictive'?'BC':'AB');
  const [minute,setMinute]=useState(0);
  const [failedId,fail]=useState('');
  const [count,setCount]=useState(1);
  const [location,locate]=useState('');
  const [busy,setBusy]=useState(false);
  const token=useRef(0);
  useEffect(()=>()=>{token.current++},[]);
  async function launch(){
    useAgniStore.getState().pauseSimulation();
    const snapshot=useAgniStore.getState().simulation;
    const id=++token.current;
    const current=()=>id===token.current&&snapshot===useAgniStore.getState().simulation;
    setBusy(true);
    try {
      if(minute && (minute%10||minute<snapshot.elapsedMin||minute>360))throw Error('Select a future multiple of 10 up to 360 min');
      let live=snapshot;
      while(live.elapsedMin<minute)live=await stepPolicy(live,{url,current});
      const [row,col]=location.split(',').map(Number);
      if(location&&!/^\d+,\d+$/.test(location))throw Error('Enter row,col');
      const p=startShift(live,increase,{minute:minute||undefined,failedId,count,location:location?{row,col}:undefined});
      const c=policies.includes('C')?await predictiveBranch(p.disrupted,{url,current}):null;
      if(!current())return;
      const left=policies==='BC'?p.adaptive:p.original;
      const right=c??p.adaptive;
      const result={...p,original:left,adaptive:right,labels:[left.shift?.adaptive?'Adaptive / two regions':'Original / '+left.config.strategy,c?'AGNI Predictive Allocation':'Adaptive / two regions'],
        originalLatency:left===p.original?p.originalLatency:p.adaptiveDispatchMs,adaptiveDispatchMs:c?.dispatch?.allocationMs??p.adaptiveDispatchMs,latency:c?.dispatch?.totalMs??p.latency};
      useAgniStore.setState({simulation:right,replayStepIndex:null,monteCarloResult:null,lastError:null});
      setPair(result);setError('');onCompare?.(true);
    } catch(e){if(current())setError('Shift unavailable. '+String(e)+' Check stress settings or choose local policies.')}
    finally{setBusy(false)}
  }
  async function step(){
    if(!pair||busy)return;
    const id=++token.current;
    const current=()=>id===token.current&&useAgniStore.getState().simulation===pair.adaptive;
    setBusy(true);
    try{
      const [original,adaptive]=await Promise.all([pair.original,pair.adaptive].map(s=>stepPolicy(s,{url,current})));
      if(!current()){setRunning(false);return}
      setPair({...pair,original,adaptive});
      setError('');
      useAgniStore.setState({simulation:adaptive});
      if(!original.metrics.activeFireCells&&!adaptive.metrics.activeFireCells)setRunning(false);
    }catch(e){if(current()){setError('Dispatch unavailable. Exit to select local dispatch. '+String(e));setRunning(false)}}
    finally{setBusy(false)}
  }
  useEffect(()=>{
    if(!running || !pair)return;
    const timer=setTimeout(step,650);
    return ()=>clearTimeout(timer);
  },[running,pair]);
  if(!pair)return <div className="shift-trigger">
    {sim.shift ? <span>{sim.shift.failed} offline / no refills</span> : <>
    <select aria-label="Wind speed increase" value={increase} onChange={e=>setIncrease(+e.target.value)}>{[5,10,12,15,20,30].map(v=><option key={v} value={v}>+{v} km/h</option>)}</select>
    <details><summary className="cursor-pointer">Stress / {policies==='AB'?'Local':policies==='BC'?'Adaptive + ML':'Original + ML'}</summary>
      <div className="absolute z-50 right-4 grid gap-2 bg-[#071734] border border-[#5BAFF9]/40 p-3 rounded-lg">
        <label>Compare <select value={policies} onChange={e=>choose(e.target.value)}>
          <option value="AB">Original vs adaptive (local)</option>
          <option value="AC">Original vs AGNI Predictive</option>
          <option value="BC">Adaptive vs AGNI Predictive</option>
        </select></label>
        <label>Minute (0 = now) <input type="number" min="0" max="360" step="10" value={minute} onChange={e=>setMinute(+e.target.value)}/></label>
        <label>Fail <select value={failedId} onChange={e=>fail(e.target.value)}><option value="">Auto</option>{sim.agents.map(a=><option key={a.id}>{a.id}</option>)}</select></label>
        <label>First spot <input placeholder="row,col or blank" value={location} onChange={e=>locate(e.target.value)}/></label>
        <label>New fires <select value={count} onChange={e=>setCount(+e.target.value)}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
    </details>
    <button className="gb-btn-primary" disabled={!demo||busy} onClick={launch}>Trigger Wind Shift</button>
    {error && <button role="alert" className="text-amber-300" onClick={()=>setError('')}>{error}</button>}</>}
  </div>;
  const {adaptive:a,original:o,before:b,wind:w}=pair;
  const report=shiftReport(pair), rows=report.results, shift=a.shift!;
  const done=!a.metrics.activeFireCells&&!o.metrics.activeFireCells;
  return createPortal(<div role="dialog" aria-modal="true" aria-label="Wind Shift" className="paired">
    <header className="tools no-print">
      <strong>Wind Shift / +{report.elapsedAfterShift} min</strong>
      <LayerPicker layer={layer} change={change}/>
      <button aria-pressed={wind} onClick={()=>setWind(!wind)}>Wind</button>
      <button onClick={()=>setCamera({zoom:1,pan:{x:0,y:0}})}>Fit both</button>
      <button disabled={running||done||busy} onClick={step}>Step both +10 min</button>
      <button className="gb-btn-primary" disabled={done} onClick={()=>{if(running)token.current++;setRunning(!running)}}>{running?'Pause both':'Run both'}</button>
      <button onClick={()=>downloadTextFile(JSON.stringify(report,null,2),'agni-wind-shift.json','application/json')}>Export JSON</button>
      <button onClick={()=>downloadTextFile(comparisonCsv(report),'agni-wind-shift.csv','text/csv')}>CSV</button>
      <button onClick={()=>window.print()}>Print</button>
      <button onClick={()=>{
        try{sessionStorage.setItem('agni.lastPair',JSON.stringify(report))}catch{/* Export remains available when storage is restricted. */}
        token.current++;setRunning(false);setPair(null);onCompare?.(false);
      }}>{a.dispatch?'Keep predictive run':'Keep adapted run'} &amp; exit</button>
    </header>
    <div className="disruption">
      <span>Synthetic / seed {pair.seed} / T+{pair.start} min</span>
      <b><span className="shift-arrow" style={{'--from':(w.windFromDeg+180)+'deg','--to':(pair.afterWind.windFromDeg+180)+'deg',animationDuration:reduced?'0s':'.65s'} as React.CSSProperties}>&uarr;</span> FROM {w.windFromDeg}&deg; &rarr; {pair.afterWind.windFromDeg}&deg; (toward {(pair.afterWind.windFromDeg+180)%360}&deg;) / {w.windSpeedKmh} &rarr; {pair.afterWind.windSpeedKmh} km/h</b>
      <b className="text-amber-300">{shift.failed} failed</b><span>Spots {(shift.spots??[shift.spot]).map(p=>'R'+p.row+' C'+p.col).join(', ')}</span>
      <span>Right initial replan {pair.latency.toFixed(1)} ms</span>
      <span>Prior {b.burnedAreaHa} ha burned / {b.affectedAreaHa} affected / {b.resourcesConsumed} spent</span>
    </div>
    <div className="branches" data-layer={layer}>{[o,a].map((s,i)=>{
      const m=s.metrics, r=rows[i], forecast=i?adaptive:original;
      return <section key={i}>
        <div className="branch-title"><b>{r.policy} / {r.dispatchMs.toFixed(1)} ms initial allocation</b>
          <span>{m.containmentOutcome.replaceAll('_',' ')} {m.containmentTimeMin!==null?'at '+m.containmentTimeMin+' min':''}</span></div>
        <div className="branch-map"><FireMapCanvas state={s} compact showControls={false} showLegend={false}
          label={'N up / '+s.weather.windSpeedKmh+' km/h FROM '+s.weather.windFromDeg+' deg / '+report.elapsedAfterShift+' min after shift'}
          camera={camera} onCamera={setCamera} wind={wind} reducedMotion={reduced} animate={running}
          probabilityHeatmap={forecast?.result?.heat} overlays={{risk:layer==='heuristic',fire:true,agents:true,routes:true,containment:true}}/></div>
        <div className="branch-kpi">
          <b>{m.activeFireCells} active / {m.adjacentExposure} exposed</b>
          <span>+{r.extraBurnedHa} ha burned</span><span>+{r.additionalAffectedHa} ha affected</span>
          <span>+{r.used} units / +{r.km} km</span><span>{r.operational} online / {r.violations} violations</span>
        </div>
        <div>Capacity {m.totalCapacityRemaining} physical / {m.deployableCapacity} deployable / {m.failedCapacity} failed / {m.cooldownCapacity} held / {m.resourcesConsumed} spent</div>
        <div className="unit-strip"><DispatchPanel state={s}/>{s.agents.map(u=><span key={u.id} className={u.available?'':'text-amber-300'}>{u.id} {u.state}</span>)}</div>
        {ml && <ForecastStatus value={forecast}/>}
        {layer==='heuristic' && <div>Heuristic &ge;0.65: {m.highRiskCells} / background only: {m.backgroundHigh}</div>}
      </section>
    })}</div>
    <footer><ShiftOutlook before={pair.preShift} after={pair.disrupted}/>{error&&<div role="alert">{error}</div>}
      <div>Active fire <b className="text-orange-400">orange</b> / critical <b className="text-red-400">red</b> / suppressed <b className="text-cyan-300">cyan</b> / burned charcoal / white spots / amber failure / risk layers advisory / no refills / simulation-only</div>
      {done&&<div className="verdict"><b>Final differences<br/>Left minus right</b>
        {(Object.keys(measures) as (keyof typeof measures)[]).slice(0,5).map(k=>{
          const d=difference(rows[0][k],rows[1][k]);
          return <div key={k}><span>{measures[k]}</span><br/><b className={d.result==='loss'?'text-amber-300':d.result==='win'?'text-teal-300':''}>
            {d.result==='tie'?'Tie (0)':d.delta===null?'Unresolved':(d.delta>0?'+':'')+d.delta+' / '+(d.pct===null?'N/A':d.pct.toFixed(1)+'%')}</b></div>
        })}</div>}
    </footer>
  </div>,document.body);
}

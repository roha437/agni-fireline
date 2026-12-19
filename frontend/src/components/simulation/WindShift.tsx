import { useState, useEffect } from 'react';
import {useForecast,ForecastStatus,LayerPicker,type Layer} from './ForecastLayer';
import {createPortal} from 'react-dom';
import {useAgniStore} from '../../store/useAgniStore';
import {FireMapCanvas} from './FireMapCanvas';
import {startShift,advancePair,type Pair} from '../../simulation/windShift';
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
  function launch(){
    try {
      const result=startShift(sim,increase);
      useAgniStore.setState({simulation:result.adaptive,replayStepIndex:null,monteCarloResult:null});
      setPair(result);setError('');onCompare?.(true);
    } catch(e){setError(String(e));}
  }
  function step(){
    if(!pair)return;
    const next=advancePair(pair);
    setPair(next);
    useAgniStore.setState({simulation:next.adaptive});
    if(!next.original.metrics.activeFireCells && !next.adaptive.metrics.activeFireCells) setRunning(false);
  }
  useEffect(()=>{
    if(!running || !pair)return;
    const timer=setTimeout(step,650);
    return ()=>clearTimeout(timer);
  },[running,pair]);
  if(!pair)return <div className="shift-trigger">
    {sim.shift ? <span>{sim.shift.failed} offline / no refills</span> : <>
    <select aria-label="Wind speed increase" value={increase} onChange={e=>setIncrease(+e.target.value)}>{[5,10,12,15,20,30].map(v=><option key={v} value={v}>+{v} km/h</option>)}</select>
    <button className="gb-btn-primary" disabled={!demo} onClick={launch}>Trigger Wind Shift</button>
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
      <button disabled={running||done} onClick={step}>Step both +10 min</button>
      <button className="gb-btn-primary" disabled={done} onClick={()=>setRunning(!running)}>{running?'Pause both':'Run both'}</button>
      <button onClick={()=>downloadTextFile(JSON.stringify(report,null,2),'agni-wind-shift.json','application/json')}>Export JSON</button>
      <button onClick={()=>downloadTextFile(comparisonCsv(report),'agni-wind-shift.csv','text/csv')}>CSV</button>
      <button onClick={()=>window.print()}>Print</button>
      <button onClick={()=>{
        try{sessionStorage.setItem('agni.lastPair',JSON.stringify(report))}catch{/* Export remains available when storage is restricted. */}
        setRunning(false);setPair(null);onCompare?.(false);
      }}>Keep adapted run &amp; exit</button>
    </header>
    <div className="disruption">
      <span>Synthetic / seed {pair.seed} / T+{pair.start} min</span>
      <b><span className="shift-arrow" style={{'--from':(w.windFromDeg+180)+'deg','--to':(pair.afterWind.windFromDeg+180)+'deg',animationDuration:reduced?'0s':'.65s'} as React.CSSProperties}>&uarr;</span> FROM {w.windFromDeg}&deg; &rarr; {pair.afterWind.windFromDeg}&deg; (toward {(pair.afterWind.windFromDeg+180)%360}&deg;) / {w.windSpeedKmh} &rarr; {pair.afterWind.windSpeedKmh} km/h</b>
      <b className="text-amber-300">{shift.failed} failed</b><span>Spot R{shift.spot.row} C{shift.spot.col}</span>
      <span>Replan {pair.latency.toFixed(1)} ms</span>
      <span>Prior {b.burnedAreaHa} ha burned / {b.affectedAreaHa} affected / {b.resourcesConsumed} spent</span>
    </div>
    <div className="branches" data-layer={layer}>{[o,a].map((s,i)=>{
      const m=s.metrics, r=rows[i], forecast=i?adaptive:original;
      return <section key={i}>
        <div className="branch-title"><b>{i?'Adaptive / two regions':'Original / '+s.config.strategy.replaceAll('_',' ')}</b>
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
        <div className="unit-strip">{s.agents.map(u=><span key={u.id} className={u.available?'':'text-amber-300'}>{u.id} {u.state}</span>)}</div>
        {ml && <ForecastStatus value={forecast}/>}
        {layer==='heuristic' && <div>Heuristic &ge;0.65: {m.highRiskCells} / background only: {m.backgroundHigh}</div>}
      </section>
    })}</div>
    <footer>
      <div>Active fire <b className="text-orange-400">orange</b> / critical <b className="text-red-400">red</b> / suppressed <b className="text-cyan-300">cyan</b> / burned charcoal / spot ring / advisory only / no refills / simulation-only</div>
      {done&&<div className="verdict"><b>Final differences<br/>Original minus adaptive</b>
        {(Object.keys(measures) as (keyof typeof measures)[]).slice(0,5).map(k=>{
          const d=difference(rows[0][k],rows[1][k]);
          return <div key={k}><span>{measures[k]}</span><br/><b className={d.result==='loss'?'text-amber-300':d.result==='win'?'text-teal-300':''}>
            {d.result==='tie'?'Tie (0)':d.delta===null?'Unresolved':(d.delta>0?'+':'')+d.delta+' / '+(d.pct===null?'N/A':d.pct.toFixed(1)+'%')}</b></div>
        })}</div>}
    </footer>
  </div>,document.body);
}

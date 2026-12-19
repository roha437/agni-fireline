import { useState, useEffect } from 'react';
import {useForecast,ForecastStatus} from './ForecastLayer';
import { createPortal } from 'react-dom';
import { useAgniStore } from '../../store/useAgniStore';
import { FireMapCanvas } from './FireMapCanvas';
import { startShift, advancePair, type Pair } from '../../simulation/windShift';

const button='gb-btn-secondary rounded-lg px-3 py-2 text-xs disabled:opacity-50';
export function WindShift(){
  const [pair,setPair]=useState<Pair|null>(null);
  const [increase,setIncrease]=useState(12);
  const [error,setError]=useState('');
  const [running,setRunning]=useState(false);
  const [ml,setMl]=useState(false);
  const original=useForecast(pair?.original??null,ml&&!!pair);
  const adaptive=useForecast(pair?.adaptive??null,ml&&!!pair);
  const [risk,setRisk]=useState(true);
  const sim=useAgniStore(s=>s.simulation);
  const demo=useAgniStore(s=>s.engineMode==='demo');
  function launch(){
    try {
      const result=startShift(sim,increase);
      useAgniStore.setState({simulation:result.adaptive,replayStepIndex:null,monteCarloResult:null});
      setPair(result);setError('');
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
  if(!pair)return <section className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-400/40 bg-[#0D3E7C]/40 p-3 text-xs">
    <strong className="text-sm">Wind Shift · Hour 12</strong>
    {sim.shift ? <span>Adapted strategy active · {sim.shift.failed} permanently offline · no refills</span> : <>
    <span>Start during an active fire after one step. Synthetic demo.</span>
    <label>Speed increase <select className="bg-[#0A1F44] p-1" value={increase} onChange={e=>setIncrease(+e.target.value)}>{[5,10,12,15,20,30].map(v=><option key={v} value={v}>+{v} km/h</option>)}</select></label>
    <button className="gb-btn-primary rounded-lg px-4 py-2 ml-auto" disabled={!demo} onClick={launch}>Trigger Wind Shift</button>
    {error && <span role="alert" className="text-amber-300">{error}</span>}</>}
  </section>;
  const {adaptive:a,original:o,before:b,wind:w}=pair;
  const shift=a.shift!;
  const time=a.elapsedMin-pair.start;
  const delta=o.metrics.burnedAreaHa-a.metrics.burnedAreaHa;
  const rows=[o,a].map(s=>({policy:s===o?'Original · '+o.config.strategy:'Adaptive · two-region allocation',
    extraBurnedHa:s.metrics.burnedAreaHa-b.burnedAreaHa,additionalAffectedHa:s.metrics.affectedAreaHa-b.affectedAreaHa,
    used:+(s.metrics.resourcesConsumed-b.resourcesConsumed).toFixed(2),km:+(s.metrics.totalTravelDistanceKm-b.totalTravelDistanceKm).toFixed(2),
    metrics:s.metrics,agents:s.agents}));
  function download(){
    if(!pair)return;
    const blob=new Blob([JSON.stringify({synthetic:true,seed:pair.seed,startMinute:pair.start,elapsedAfterShift:time,
      windBefore:w,windAfter:a.weather,shift,before:b,firstReplanMs:pair.latency,results:rows},null,2)],{type:'application/json'});
    const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='agni-wind-shift.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  }
  return createPortal(<div role="dialog" aria-modal="true" aria-label="Wind Shift" className="fixed inset-0 z-[9999] overflow-auto bg-[#071734] text-[#EAF6FF] p-5">
   <div className="max-w-7xl mx-auto space-y-3">
    <header className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-bold mr-auto">Wind Shift · T+{a.elapsedMin} min</h2>
     <button className={button} onClick={()=>setMl(!ml)}>ML advisory {ml?'on':'off'}</button>
     <button disabled={ml} className={button} onClick={()=>setRisk(!risk)}>Heuristic overlay {risk?'on':'off'}</button>
     <button className={button} disabled={running} onClick={step}>Step both +10 min</button>
     <button className="gb-btn-primary px-4 py-2 rounded-lg" onClick={()=>setRunning(!running)}>{running?'Pause both':'Run both'}</button>
     <button className={button} onClick={download}>Export JSON</button>
     <button className={button} onClick={()=>{setRunning(false);setPair(null)}}>Keep adapted run & exit</button>
    </header>
    <p className="text-xs text-[#B9DEFF]">Synthetic demo · seed {pair.seed} · disruption at minute {pair.start} · {time} min since shift · same terrain, weather and random inputs · export before exiting</p>
    <div className="rounded-lg bg-[#0D3E7C] p-3 text-sm flex flex-wrap gap-x-6 gap-y-2">
      <b>Wind FROM {w.windFromDeg}° → {a.weather.windFromDeg}°</b><span>{w.windSpeedKmh} → {a.weather.windSpeedKmh} km/h</span>
      <b className="text-amber-300">{shift.failed} failed</b><span>New fire R{shift.spot.row} C{shift.spot.col}</span>
      <span>First replan {pair.latency.toFixed(1)} ms</span><span>High-risk cells {b.highRiskCells} → {a.metrics.highRiskCells}</span>
    </div>
    <div className="grid md:grid-cols-2 gap-4">{[o,a].map((s,i)=><div key={i} className="space-y-2 rounded-xl border border-sky-400/25 p-3">
      <h3 className="font-bold">{rows[i].policy}</h3>
      {ml && <ForecastStatus value={i?adaptive:original}/>}
      <div className="h-[38vh] min-h-[265px]"><FireMapCanvas probabilityHeatmap={(i?adaptive:original)?.result?.heat} state={s} compact showControls={false} showLegend={false} selectedCell={shift.spot} overlays={{risk:risk&&!ml,fire:true,agents:true,routes:true,containment:true}}/></div>
      <p className="text-sm font-bold">+{rows[i].extraBurnedHa} ha burned · +{rows[i].additionalAffectedHa} ha affected · {s.metrics.activeFireCells} active</p>
      <p className="text-xs text-sky-200">{rows[i].used} units spent · {rows[i].km} km travelled since shift · {s.metrics.containmentOutcome.replaceAll('_',' ')}</p>
      <div className="grid grid-cols-2 gap-1 text-xs">{s.agents.map(u=><span key={u.id} className={u.available?'':'text-amber-300'}>{u.id} · {u.state} {u.targetPosition && '→ R'+u.targetPosition.row+' C'+u.targetPosition.col}</span>)}</div>
    </div>)}</div>
    <p className="font-bold">{delta===0?'Equal additional burned area':Math.abs(delta)+' ha '+(delta>0?'less':'more')+' burned with adaptation'} · {b.resourcesConsumed} units already spent before shift</p>
    <p className="text-xs text-sky-200">The original policy continues unchanged. Adaptive dispatch prioritises uncovered ignition regions using estimated risk and travel time. Risk scores are heuristic. No new units or refills.</p>
   </div>
  </div>,document.body);
}

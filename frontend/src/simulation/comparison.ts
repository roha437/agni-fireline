import type {Pair} from './windShift';

export const measures = {
  extraBurnedHa:'Burned +ha', additionalAffectedHa:'Affected +ha', used:'Spent +units',
  km:'Travel +km', containment:'To contain (min)', violations:'Violations', dispatchMs:'Dispatch (ms)'
};

export function difference(original:number|null,adaptive:number|null){
  if(original===null || adaptive===null) return {delta:null,pct:null,result:'unresolved'};
  const delta=+(original-adaptive).toFixed(6);
  return {delta,pct:original?100*delta/original:null,result:delta===0?'tie':delta>0?'win':'loss'};
}

export function shiftReport(pair:Pair){
  const {before:b,original:o,adaptive:a}=pair;
  const results=[o,a].map(s=>{
    const m=s.metrics;
    return {dispatch:s.dispatch,policy:pair.labels?.[s===o?0:1]??(s===o?'Original / '+o.config.strategy:'Adaptive / two-region allocation'),
      strategy:s.config.strategy,extraBurnedHa:m.burnedAreaHa-b.burnedAreaHa,
      additionalAffectedHa:m.affectedAreaHa-b.affectedAreaHa,
      used:+(m.resourcesConsumed-b.resourcesConsumed).toFixed(2),
      km:+(m.totalTravelDistanceKm-b.totalTravelDistanceKm).toFixed(2),
      containment:m.containmentOutcome==='contained' && m.containmentTimeMin!==null?m.containmentTimeMin-pair.start:null,
      operational:s.agents.length-m.unavailableUnits,violations:m.constraintViolations-b.constraintViolations,
      dispatchMs:s===o?pair.originalLatency:pair.adaptiveDispatchMs,metrics:m,agents:s.agents,
      history:s.history.map(h=>({minute:h.elapsedMin,weather:h.weather,metrics:h.metrics}))};
  });
  return {synthetic:true,seed:pair.seed,startMinute:pair.start,elapsedAfterShift:a.elapsedMin-pair.start,
    windBefore:pair.wind,windAfter:a.weather,disruptionWeather:pair.afterWind,shift:a.shift,before:b,
    firstReplanMs:pair.latency,results,limitations:'Synthetic simulation only. No refills. Layer selection is independent of dispatch. Only AGNI Predictive Allocation uses model scores.'};
}

export function comparisonCsv(report:ReturnType<typeof shiftReport>){
  const keys=Object.keys(measures) as (keyof typeof measures)[];
  return ['seed,start_min,elapsed_min,wind_from,speed_kmh,failed,policy,active,operational,outcome,'+keys.join(','),
    ...report.results.map(r=>[report.seed,report.startMinute,report.elapsedAfterShift,report.windAfter.windFromDeg,
      report.windAfter.windSpeedKmh,report.shift?.failed,r.policy,r.metrics.activeFireCells,r.operational,
      r.metrics.containmentOutcome,...keys.map(k=>r[k])].join(','))].join('\n');
}

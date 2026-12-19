import type { SimulationState } from '../types/domain';
import { prepareSpread, spreadProbabilityBetween } from './engine/simulationEngine';
import { windAlignment, windTowardsVector } from '../utils/wind';

export function neighbors(i:number) {
  const indices:number[] = [];
  const r=Math.floor(i/64), c=i%64;
  for(let y=Math.max(0,r-1); y<=Math.min(63,r+1); y++)
    for(let x=Math.max(0,c-1); x<=Math.min(63,c+1); x++)
      if(y*64+x!==i) indices.push(y*64+x);
  return indices;
}

// Used by both the Node exporter and the browser. No spread draws or outcome fields.
export function exposures(current:SimulationState, preAction=current.config.strategy==='agni_predictive') {
  if(current.weather.missingMeasurements) throw Error('Weather measurements unavailable');
  if(!preAction && current.config.scenarioEvents.some(e=>e.enabled && !e.triggered &&
      e.triggerAtMin<=current.elapsedMin+10 && ['secondary_ignition','multiple_ignitions','missing_measurements'].includes(e.type)))
    throw Error('Forecast paused until the scheduled disruption is applied');
  const destinations=new Set<number>();
  current.cells.forEach((src,i)=>{
    if(src.fireState!=='burning') return;
    for(const j of neighbors(i)){
      const c=current.cells[j];
      if(c.fireState==='unburned' && c.remainingFuel>0) destinations.add(j);
    }
  });
  if(!destinations.size) return [];
  const {cells,weather:w}=preAction?current:prepareSpread(current).state;
  const wind=windTowardsVector(w.windFromDeg);
  return Array.from(destinations,index=>{
    const a=cells[index], local=neighbors(index).map(i=>cells[i]);
    const moisture=a.fuelMoisture ?? w.fuelMoisture;
    const burning=local.filter(c=>c.fireState==='burning');
    let survival=1, downwind=0, intensity=0, alignment=-1, uphill=-Infinity, distance=Infinity;
    for(const src of burning){
      const dr=a.row-src.row, dc=a.col-src.col, d=100*Math.hypot(dr,dc);
      const cosine=windAlignment(dr,dc,w.windFromDeg);
      survival*=1-spreadProbabilityBetween(src,a,dr,dc,d,w);
      distance=Math.min(distance,d);
      alignment=Math.max(alignment,cosine);
      uphill=Math.max(uphill,(a.elevationM-src.elevationM)/d);
      intensity+=src.fireIntensity;
      downwind+=src.fireIntensity*Math.max(0,cosine);
    }
    const mean=(values:number[])=>values.reduce((sum,v)=>sum+v,0)/values.length;
    return {index,features:{
      elevation:a.elevationM,slope:a.slopeDeg,aspect:a.aspectDeg%360,
      windEast:wind.dCol*w.windSpeedKmh,windSouth:wind.dRow*w.windSpeedKmh,
      windSpeed:w.windSpeedKmh,windAlignment:burning.length?alignment:0,
      temperature:w.temperatureC, humidity:w.humidityPct, fuel:a.remainingFuel*(1-moisture),
      moisture,dryness:1-moisture,density:a.vegetationDensity,
      neighborDensity:mean(local.map(c=>c.vegetationDensity)),
      activeCount:burning.length,intensity,distance:burning.length?distance:0,
      uphill:burning.length?uphill:0,downwind, suppression:a.suppressionStrength,
      connectivity:mean(local.map(c=>Number(c.remainingFuel>0))),
      moistureGradient:moisture-mean(local.map(c=>c.fuelMoisture??w.fuelMoisture)),
      newFront:burning.filter(c=>c.ignitedAtMin===current.elapsedMin).length,
      physics:1-survival
    }};
  });
}

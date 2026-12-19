import {advanceSimulationStep,createSimulationState,createDefaultConfig} from './src/simulation/engine/simulationEngine.ts';
import {startShift,advancePair} from './src/simulation/windShift.ts';
console.log('seed,condition,policy,shift_min,minutes_after,initial_replan_ms,additional_burned_ha,additional_affected_ha,extra_units,extra_km,active_cells,outcome');
for(const dry of [false,true]) for(let seed=202611;seed<=202615;seed++){
 const cfg=createDefaultConfig({seed});
 if(dry) Object.assign(cfg.initialWeather,{temperatureC:40,humidityPct:12,windSpeedKmh:35,fuelMoisture:0.09});
 let live=createSimulationState(cfg);
 live=advanceSimulationStep(live);
 if(!live.metrics.activeFireCells){console.error('No active fire',seed);continue}
 let p=startShift(live);
 for(let i=0;i<12;i++)p=advancePair(p);
 for(const policy of ['original','adaptive']){
 const m=p[policy].metrics,b=live.metrics;
 console.log([seed,dry?'hot_dry':'default',policy,p.start,120,policy==='adaptive'?p.latency.toFixed(2):'',m.burnedAreaHa-b.burnedAreaHa,m.affectedAreaHa-b.affectedAreaHa,(m.resourcesConsumed-b.resourcesConsumed).toFixed(2),(m.totalTravelDistanceKm-b.totalTravelDistanceKm).toFixed(2),m.activeFireCells,m.containmentOutcome].join(','));
 }
}

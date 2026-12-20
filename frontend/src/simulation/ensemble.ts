import type {SimulationState,GridCell} from '../types/domain';
import {cloneSimulationState,beginStep,finishStep,advanceSimulationStep} from './engine/simulationEngine';

export type Settings={seed:number;size:number;mode:'physics'|'continue'};
type Source={s:SimulationState;settings:Settings};
// Store updates replace immutable snapshots even when the simulation minute is unchanged.
export function matchesSource(previous:Source|undefined,current:Source){
  return previous?.s===current.s&&previous.settings===current.settings;
}
export const horizons=[10,30,60];
export const eligible=(c:GridCell)=>c.fireState==='unburned'&&c.remainingFuel>0;
const affected=(c:GridCell)=>['burning','burned','suppressed'].includes(c.fireState);
const blank=()=>Array<number>(4096).fill(0);
const mean=(a:number[])=>a.reduce((x,y)=>x+y,0)/a.length;
export function quantile(a:number[],p:number){
  const x=[...a].sort((a,b)=>a-b),k=p*(a.length-1),i=Math.floor(k);
  return x[i]+(x[Math.ceil(k)]-x[i])*(k-i);
}
export function stream(seed:number,i:number,live:number){
  // Odd multiplier permutes the 32-bit domain. Skip the live key.
  const key=(Math.imul(seed,0x85ebca6b)+Math.imul(i,0x9e3779b1)+0x51ed270b)>>>0;
  return key===(live>>>0)?(key+1)>>>0:key;
}
export function future(base:SimulationState,key:number,mode:Settings['mode']){
  if(mode==='continue'&&base.config.strategy==='agni_predictive')
    throw Error('ML dispatch continuation is unsupported. Select physics explicitly.');
  const s=cloneSimulationState(base);
  s.config.seed=key;
  s.config.scenarioEvents=[];
  s.history=[];s.events=[];s.decisions=[];
  if(mode==='physics')s.config.strategy='no_intervention';
  return s;
}
export function tick(s:SimulationState){
  if(s.config.strategy!=='no_intervention')return advanceSimulationStep(s);
  const {state,newEvents}=beginStep(s);
  return finishStep(state,s,newEvents);
}
export function ensemble(base:SimulationState,settings:Settings,progress=(n:number)=>{void n},cancel=()=>false){
  const start=performance.now(),{size,seed,mode}=settings;
  if(!Number.isInteger(size)||size<1||size>100||!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('Use 1-100 members and an unsigned 32-bit seed');
  const frames=horizons.map(minutes=>({minutes,ignition:blank(),active:blank(),affected:blank(),burned:blank(),
    support:blank(),arrivalSum:blank(),burnAreas:[] as number[],affectedAreas:[] as number[]}));
  for(let i=0;i<size;i++){
    let s=future(base,stream(seed,i,base.config.seed),mode);
    for(let step=1;step<=6;step++){
      if(cancel())throw Error('Forecast cancelled');
      s=tick(s);
      const f=frames.find(x=>x.minutes===step*10);
      if(!f)continue;
      f.burnAreas.push(s.metrics.burnedAreaHa);
      f.affectedAreas.push(s.metrics.affectedAreaHa);
      s.cells.forEach((c,j)=>{
        if(c.fireState==='burning')f.active[j]++;
        if(c.fireState==='burned')f.burned[j]++;
        if(affected(c))f.affected[j]++;
        if(eligible(base.cells[j])&&affected(c)&&c.ignitedAtMin!==null){
          f.support[j]++;
          f.arrivalSum[j]+=c.ignitedAtMin-base.elapsedMin;
        }
      });
    }
    progress(i+1);
  }
  const framesOut=frames.map(({arrivalSum,...f})=>{
    for(const key of ['active','burned','affected'] as const)f[key]=f[key].map(n=>n/size);
    f.ignition=f.support.map(n=>n/size);
    return {...f,arrival:arrivalSum.map((v,i)=>f.support[i]?v/f.support[i]:null),
      expectedAffected:mean(f.affectedAreas),expectedBurned:mean(f.burnAreas),
      p10:quantile(f.burnAreas,.1),median:quantile(f.burnAreas,.5),p90:quantile(f.burnAreas,.9)};
  });
  return {settings,frames:framesOut,ms:performance.now()-start,generated:new Date().toISOString(),
    minute:base.elapsedMin,scenario:base.config.seed,weather:{...base.weather},strategy:mode==='physics'?'no_intervention':base.config.strategy};
}
export type Ensemble=ReturnType<typeof ensemble>;

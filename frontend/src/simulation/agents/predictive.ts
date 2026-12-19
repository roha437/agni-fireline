import type {Agent,AgentDecision,Coordinates,GridCell,SimulationState} from '../../types/domain';
import {canAgentTraverseCell,findPathAStar} from './pathfinding';
import {neighbors} from '../exposures';
import type {Forecast} from '../../services/propagation';

const index=(p:Coordinates)=>64*p.row+p.col;
const distance=(a:Coordinates,b:Coordinates)=>Math.hypot(a.row-b.row,a.col-b.col);
const speed=(a:Agent,s:SimulationState)=>Math.max(1,s.config.movementRestricted?Math.floor(a.speedCellsPerStep*.6):a.speedCellsPerStep);
const ready=(a:Agent)=>a.available && !a.remainingCooldownSteps && a.remainingCapacity>.1 &&
  ['available','moving','assigned','suppressing'].includes(a.state);

export function fronts(cells:GridCell[]){
  const labels=new Int32Array(cells.length).fill(-1);
  const groups:number[][]=[];
  cells.forEach((cell,i)=>{
    if(cell.fireState!=='burning'||labels[i]>=0)return;
    const component=[i];
    labels[i]=groups.length;
    for(const k of component) for(const j of neighbors(k)){
      if(labels[j]<0 && cells[j].fireState==='burning'){
        component.push(j);
        labels[j]=groups.length;
      }
    }
    groups.push(component);
  });
  return {labels,groups};
}

export function coverage(s:SimulationState){
  const {labels,groups}=fronts(s.cells);
  const covered=new Set(s.agents.filter(a=>ready(a)&&a.targetPosition)
    .map(a=>labels[index(a.targetPosition!)]).filter(i=>i>=0));
  return {fronts:groups.length,covered:covered.size};
}

function routeSteps(a:Agent,path:Coordinates[],budget:number){
  let last=a.position, remaining=budget, steps=path.length?1:0, metres=0;
  for(const hop of path){
    const d=distance(last,hop);
    if(d>budget||d>Math.SQRT2)return null;
    if(d>remaining){steps++;remaining=budget}
    remaining-=d;
    metres+=100*d;
    last=hop;
  }
  return {eta:steps*10,metres};
}

// Greedy marginal assignment. A destination shared by several sources contributes
// only its equal share of the predicted area to each source.
export function allocatePredictive(s:SimulationState,f:Forecast){
  const {labels,groups}=fronts(s.cells);
  const decisions:AgentDecision[]=[];
  const targets=groups.flatMap((group,front)=>group.map(i=>{
    const c=s.cells[i];
    let expected=0,peak:number|null=null;
    for(const j of neighbors(i)){
      if(s.cells[j].fireState!=='unburned'||s.cells[j].remainingFuel<=0)continue;
      const p=f.heat[j];
      if(!Number.isFinite(p)||p<0||p>1)throw Error('Incomplete model coverage');
      peak=Math.max(peak??0,p);
      expected+=p/neighbors(j).filter(k=>labels[k]>=0).length;
    }
    return {i,c,front,expected,peak,threat:expected/(1+expected)};
  }));
  const agents=s.agents.filter(ready);
  const coverageCount=groups.map(()=>0);
  const claimed=new Set<number>();
  const blocked=new Set<string>();
  const chosen=new Set<Agent>();
  // Straight-line travel estimate orders candidates without solving a full
  // route matrix. Reject unreachable choices, then retry the next best edge.
  while(chosen.size<agents.length){
    let best:ReturnType<typeof edge>|undefined;
    function edge(a:Agent,t:typeof targets[number]){
      const retained=!!a.targetPosition && index(a.targetPosition)===t.i;
      const inRange=distance(a.position,t.c)<=a.suppressionRadiusCells+.35;
      const travel=Math.max(0,distance(a.position,t.c)-a.suppressionRadiusCells-.35)/speed(a,s);
      const cost=Math.min(a.consumptionPerStep,a.remainingCapacity);
      const power=a.suppressionPower*Math.min(1,a.remainingCapacity/a.consumptionPerStep);
      const first=!coverageCount[t.front];
      const score=.34*t.threat+.12*t.c.fireIntensity+.19*Number(first)+.15/(1+travel)+
        .08*power+.04*(1-cost/a.remainingCapacity)+.08*Number(retained);
      return {a,t,retained,inRange,score,first,cost};
    }
    for(const a of agents){
      if(chosen.has(a))continue;
      for(const t of targets){
        if(claimed.has(t.i)||blocked.has(a.id+'-'+t.i)||!canAgentTraverseCell(a,t.c))continue;
        const option=edge(a,t);
        if(!best||option.score>best.score)best=option;
      }
    }
    if(!best)break;
    const {a,t,score,retained,inRange,first,cost}=best;
    const target={row:t.c.row,col:t.c.col};
    const path=inRange?[]:findPathAStar(a.position,target,s.cells,a);
    while(path.length && distance(path.length===1?a.position:path[path.length-2],target)<=a.suppressionRadiusCells+.35)path.pop();
    const travel=routeSteps(a,path,speed(a,s));
    if(!travel || (!inRange&&!path.length) || path.some(p=>!canAgentTraverseCell(a,s.cells[index(p)]))){
      blocked.add(a.id+'-'+t.i);continue;
    }
    chosen.add(a);
    claimed.add(t.i);
    coverageCount[t.front]++;
    a.targetPosition=target;
    a.route=path;
    a.state=inRange?'suppressing':'moving';
    a.estimatedArrivalMin=travel.eta;
    a.assignedPriority=score;
    a.currentTask={type:'suppress',targetCell:target,priority:score,estimatedArrivalMin:travel.eta,
      assignedAtMin:retained&&a.currentTask?a.currentTask.assignedAtMin:s.elapsedMin};
    const mlUsed=t.peak!==null;
    const reason=(retained?'Retained':'Selected')+' '+(first?'uncovered':'reinforced')+' front '+(t.front+1)+
      ' / area share '+t.expected.toFixed(3)+' ha / intensity '+t.c.fireIntensity.toFixed(2)+
      ' / score '+score.toFixed(3)+' / '+(mlUsed?f.label:'no adjacent exposure');
    decisions.push({id:'ml-'+s.step+'-'+a.id,timestampMin:s.elapsedMin,agentId:a.id,agentName:a.name,
      targetCell:target,strategy:'agni_predictive',predictedRisk:t.peak??0,estimatedTravelMin:travel.eta,
      estimatedDistanceM:Math.round(travel.metres),remainingCapacity:a.remainingCapacity,
      constraints:['Radius '+a.suppressionRadiusCells,'Speed budget '+speed(a,s)],reason,alternativeConsidered:null,
      allocation:{front:t.front+1,score,expectedHa:t.expected,probability:t.peak,cost,mlUsed,model:mlUsed?f.label:null}});
  }
  for(const a of agents)if(!chosen.has(a)){
    Object.assign(a,{state:'available',targetPosition:null,currentTask:null,estimatedArrivalMin:0,route:[],assignedPriority:0});
  }
  return {decisions,fronts:groups.length,covered:coverageCount.filter(Boolean).length};
}

const {readFileSync} = require('node:fs')
require.extensions['.ts'] = (mod, filename) => {
  const source = readFileSync(filename,'utf8')
  const {code} = require('../frontend/node_modules/esbuild').transformSync(source,{format:'cjs',loader:'ts'})
  mod._compile(code,filename)
}
const {createSimulationState,advanceSimulationStep,igniteCellInPlace} =
  require('../frontend/src/simulation/engine/simulationEngine.ts')
const {seed,weather,steps,research} = JSON.parse(require('node:fs').readFileSync(0,'utf8'))
let state = createSimulationState({seed,initialWeather:weather,strategy:research && seed%4===3?'baseline_nearest':'no_intervention',
  scenarioEvents:[],initialIgnitions:[]})
const sites = state.cells.filter(c=>c.remainingFuel>0 && c.row>5 && c.row<58 && c.col>5 && c.col<58)
const count=research?1+(seed%5):3
for(let i=0;i<count;i++) igniteCellInPlace(sites[(seed+i*Math.floor(sites.length/count))%sites.length],0,.72)
state.hasHadFire=true
if(research){
  const {exposures}=require('../frontend/src/simulation/exposures.ts')
  const kind=['steady','reversal','gust','failure'][seed%4]
  const eventStep=Math.floor(steps/3)
  const config={seed,weather:{...weather},kind,eventStep,strategy:state.config.strategy,
    sites:state.cells.flatMap((c,i)=>c.fireState==='burning'?[i]:[])}
  const rows=[]
  for(let t=0;t<steps;t++){
    if(t===eventStep){
      if(kind==='reversal') state.weather.windFromDeg=(state.weather.windFromDeg+180)%360
      if(kind==='gust') state.weather.windSpeedKmh+=18
      if(kind==='failure') Object.assign(state.agents[0],{available:false,state:'unavailable',route:[],targetPosition:null,currentTask:null})
      for(const c of state.cells){
        c.windFromDeg=state.weather.windFromDeg
        c.windSpeedKmh=state.weather.windSpeedKmh
      }
    }
    const batch=exposures(state)
    const next=advanceSimulationStep(state)
    for(const {index,features} of batch)
      rows.push({...features,target:Number(next.cells[index].fireState==='burning'),group:seed})
    state=next
    if(!state.metrics.activeFireCells) break
  }
  process.stdout.write(JSON.stringify({rows,config}))
  return
}
const initial=state
const frames=[]
const extract = s => s.cells.flatMap((c,i)=>c.fireState==='burning'?[[i,c.fireIntensity]]:[])
for(let t=0;t<steps;t++){
  const fires=extract(state)
  if(!fires.length) break
  const next=advanceSimulationStep(state)
  frames.push({fires,weather:state.weather,
    eligible:state.cells.flatMap((c,i)=>c.fireState==='unburned' && c.remainingFuel>0?[i]:[]),
    ignited:extract(next).map(([i])=>i).filter(i=>state.cells[i].fireState==='unburned')})
  state=next
}
process.stdout.write(JSON.stringify({cells:initial.cells,agents:initial.agents,frames}))

const {readFileSync} = require('node:fs')
require.extensions['.ts'] = (mod, filename) => {
  const source = readFileSync(filename,'utf8')
  const {code} = require('../frontend/node_modules/esbuild').transformSync(source,{format:'cjs',loader:'ts'})
  mod._compile(code,filename)
}
const {createSimulationState,advanceSimulationStep,igniteCellInPlace} =
  require('../frontend/src/simulation/engine/simulationEngine.ts')
const {seed,weather,steps} = JSON.parse(require('node:fs').readFileSync(0,'utf8'))
let state = createSimulationState({seed,initialWeather:weather,strategy:'no_intervention',
  scenarioEvents:[],initialIgnitions:[]})
const sites = state.cells.filter(c=>c.remainingFuel>0 && c.row>5 && c.row<58 && c.col>5 && c.col<58)
for(let i=0;i<3;i++) igniteCellInPlace(sites[(seed+i*Math.floor(sites.length/3))%sites.length],0,.72)
state.hasHadFire=true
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

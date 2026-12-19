import {useState,useEffect} from 'react';
import {LineChart,Line,ResponsiveContainer,XAxis,YAxis,Tooltip,CartesianGrid,ReferenceLine} from 'recharts';
import type {Report,ModelRegistry} from '../types/domain';
import {apiRequest} from '../services/apiClient';
import {useAgniStore} from '../store/useAgniStore';
import {measures,shiftReport} from '../simulation/comparison';

type Point={x:number;y:number;count?:number};
function Plot({points,label,contained,calibration=false}:{points:Point[];label:string;contained?:number|null;calibration?:boolean}){
  if(points.length<2)return null;
  return <figure className="chart-box">
    <figcaption>{label}</figcaption>
    <ResponsiveContainer width="100%" height={134}>
      <LineChart data={points} margin={{right:14,top:6}}>
        <CartesianGrid stroke="#5BAFF92B" vertical={false}/>
        <XAxis dataKey="x" type="number" domain={calibration?[0,1]:[0,'dataMax']} tick={{fontSize:10,fill:'#96bce1'}}/>
        <YAxis width={38} domain={calibration?[0,1]:[0,'auto']} tick={{fontSize:10,fill:'#96bce1'}}/>
        <Tooltip contentStyle={{background:'#071734',color:'white'}} labelFormatter={v=>calibration?'Predicted '+Number(v).toFixed(3):'T+'+v+' min'}/>
        {contained!=null&&<ReferenceLine x={contained} stroke="#46d9de" strokeDasharray="3 3"/>}
        {calibration&&<ReferenceLine segment={[{x:0,y:0},{x:1,y:1}]} stroke="#b9deff" strokeDasharray="3 3"/>}
        <Line dataKey="y" name={label} stroke="#5BAFF9" strokeWidth={2} dot={{r:2}} isAnimationActive={false}/>
      </LineChart>
    </ResponsiveContainer>
  </figure>
}

export function HistoryCharts({report}:{report:Report}){
  const entries={activeFireCells:'Active cells',affectedAreaHa:'Affected area (ha)',burnedAreaHa:'Burned area (ha)',
    resourcesConsumed:'Consumption (units)',travelKm:'Travel (km)',speedKmh:'Wind (km/h)',tempC:'Temperature (C)',humidity:'Humidity (%)'};
  const end=report.metrics.containmentTimeMin;
  return report.timeSeries.length<2?null:<section className="space-y-2 text-xs">
    <h3>Recorded timeline / minutes {end!=null?' / cyan marker at containment T+'+end:''}</h3>
    <div className="chart-grid">{Object.entries(entries).map(([k,title])=><Plot key={k} label={title} contained={end}
      points={report.timeSeries.flatMap(r=>{const y=r[k as keyof typeof r];return typeof y==='number'?[{x:r.elapsedMin,y}]:[]})}/>)}</div>
  </section>
}

export function ExperimentCharts(){
  const url=useAgniStore(s=>s.settings.backendUrl);
  const [registry,setRegistry]=useState<ModelRegistry>();
  const [id,select]=useState('');
  const [error,setError]=useState('');
  const [pair]=useState<ReturnType<typeof shiftReport>|null>(()=>{
    try{return JSON.parse(sessionStorage.getItem('agni.lastPair')||'null')}catch{return null}
  });
  useEffect(()=>{
    const abort=new AbortController();
    apiRequest<ModelRegistry>(url,'/api/ml/models',{signal:abort.signal}).then(data=>{
      setRegistry(data);select(data.activeModelId||data.models[0]?.id||'');
    }).catch(e=>{if(!abort.signal.aborted)setError(String(e))});
    return ()=>abort.abort();
  },[url]);
  const score=registry?.evaluations[id] as (ModelRegistry['evaluations'][string]&{calibrationCurve?:{predicted:number;observed:number;count:number}[]})|undefined;
  const c=score?.classification;
  return <section className="chart-grid text-xs">
    {pair&&<article className="chart-box">
      <h3>Last Wind Shift / seed {pair.seed} / +{pair.elapsedAfterShift} min</h3>
      <p>{pair.results[0].policy} (blue) vs {pair.results[1].policy} (teal) / synthetic</p>
      {Object.entries(measures).map(([key,label])=>{
        const values=pair.results.map(r=>r[key as keyof typeof measures]);
        const scale=Math.max(.001,...values.map(v=>v??0));
        return <div key={key} className="mt-2">{label} / {values.map(v=>v==null?'unresolved':+v.toFixed(2)).join(' vs ')}
          {values.map((v,i)=>v!==null&&<div key={i} style={{height:4,marginTop:3,background:i?'#46d9de':'#5baff9',width:100*v/scale+'%'}}/>)}</div>
      })}
    </article>}
    <article className="chart-box">
      <h3>Independent model evaluation / synthetic</h3>
      {error||!registry?.models.length?<p>{error||'No model loaded'}</p>:<>
        <select aria-label="Evaluation run" className="my-2 p-1 bg-[#071734]" value={id} onChange={e=>select(e.target.value)}>
          {registry.models.map(m=><option key={m.id} value={m.id}>{m.name} / {m.version}</option>)}</select>
        {c&&<p>Precision {c.precision?.toFixed(3)??'N/A'} / Recall {c.recall?.toFixed(3)??'N/A'} / Brier {c.brierScore?.toFixed(4)??'N/A'}</p>}
        {score?.confusionMatrix&&<table className="my-2 w-full text-left"><thead><tr><th>Actual</th><th>Predicted no</th><th>Predicted yes</th></tr></thead>
          <tbody>{score.confusionMatrix.map((row,i)=><tr key={i}><td>{i?'Ignited':'No spread'}</td><td>{row[0]}</td><td>{row[1]}</td></tr>)}</tbody></table>}
        {score?.calibrationCurve&&<Plot calibration label="Observed vs predicted / dashed ideal" points={score.calibrationCurve.map(p=>({x:p.predicted,y:p.observed,count:p.count}))}/>}
      </>}
    </article>
  </section>
}

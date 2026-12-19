import {useEffect,useState} from 'react';
import {useAgniStore} from '../store/useAgniStore';
import {ApiRequestError,apiRequest} from '../services/apiClient';
import {downloadTextFile} from '../utils/math';
import type {TrainingJob,ModelEvaluation,DatasetQuality} from '../types/domain';

type Candidate={name:string;branch?:string;alpha?:number;calibration?:string;classWeights?:string;
  validation:{brierScore:number;prAuc:number;meanPrediction:number}};
type Entry={id:string;name:string;version:string;features:string[];example:Record<string,number>;
  thresholds?:Record<string,number>; candidates:Candidate[]; config:{scenarios:number}};
type Registry={activeModelId:string|null;models:Entry[]};
const features='elevation slope aspect windEast windSouth windSpeed windAlignment temperature humidity fuel moisture dryness density neighborDensity activeCount intensity distance uphill downwind suppression connectivity moistureGradient newFront'.split(' ');
const input='rounded-lg bg-[#071734] text-[#EAF6FF] border border-[#5BAFF9]/30 px-3 py-2 max-w-full';
const button='gb-btn-secondary rounded-lg px-3 py-2 disabled:opacity-50';
const primary='gb-btn-primary rounded-lg px-4 py-2 disabled:opacity-50';
const panel='gb-panel rounded-xl p-4 space-y-3';
const fmt=(v?:number|null)=>v==null?'Unavailable':v.toFixed(5);
const initial={scenarios:50,steps:12,randomSeed:202642,nEstimators:60,maxDepth:5,learningRate:.08,regularization:1,subsample:.9};

export function ResearchPanel({tab}:{tab:string}){
  const url=useAgniStore(s=>s.settings.backendUrl);
  const engine=useAgniStore(s=>s.engineMode);
  const [health,setHealth]=useState('Checking Python ML...');
  const [error,setError]=useState('');
  const [registry,setRegistry]=useState<Registry>({models:[],activeModelId:null});
  const [comparison,setComparison]=useState<ModelEvaluation[]>([]);
  const [id,setId]=useState('');
  const [evaluation,setEvaluation]=useState<ModelEvaluation>();
  const [prediction,setPrediction]=useState<number>();
  const [dataset,setDataset]=useState('synthetic-42');
  const [quality,setQuality]=useState<DatasetQuality>();
  const [params,setParams]=useState(initial);
  const [model,setModel]=useState('all');
  const [weights,setWeights]=useState('compare');
  const [search,setSearch]=useState('grid');
  const [policy,setPolicy]=useState('f1');
  const [selected,setSelected]=useState(features);
  const [augment,setAugment]=useState(false);
  const [job,setJob]=useState<TrainingJob>();
  const [busy,setBusy]=useState(false);
  const active=registry.models.find(m=>m.id===registry.activeModelId);
  const entry=registry.models.find(m=>m.id===id);
  const running=job?.status==='running'||job?.status==='queued';
  const storageKey='agni-job-'+url;
  function request<T>(path:string,body?:unknown){
    return apiRequest<T>(url,'/api/'+path,body===undefined?{}:{method:'POST',body:JSON.stringify(body),timeoutMs:30000});
  }
  async function act(action:()=>Promise<void>){
    setError('');setBusy(true);
    try{await action()}catch(e){setError(String(e))}finally{setBusy(false)}
  }
  async function refresh(){
    try{
      const health=await request<{trainingAvailable:boolean;version:string}>('health');
      if(!health.trainingAvailable)throw Error('Training dependencies unavailable');
      const [data,scores]=await Promise.all([request<Registry>('ml/models'),request<ModelEvaluation[]>('ml/compare')]);
      setHealth('Python ML connected / '+health.version);
      setRegistry(data);setComparison(scores);
      setId(old=>data.models.some(m=>m.id===old)?old:data.activeModelId||data.models[0]?.id||'');
    }catch(e){setHealth('Python ML unavailable');setRegistry({models:[],activeModelId:null});setComparison([]);throw e}
  }
  async function reconnect(){
    await refresh();
    const saved=sessionStorage.getItem(storageKey);
    if(saved){
      try{setJob(await request<TrainingJob>('ml/training/'+saved))}
      catch(e){
        if(e instanceof ApiRequestError && e.status===404) sessionStorage.removeItem(storageKey);
        else throw e;
      }
    }
  }
  useEffect(()=>{setJob(undefined);void act(reconnect)},[url]);
  useEffect(()=>{
    if(!running||!job)return;
    let valid=true;
    const timer=setTimeout(async()=>{
      try{
        const next=await request<TrainingJob>('ml/training/'+job.jobId);
        if(!valid)return;
        setJob(next);
        if(next.status==='completed'){
          await refresh();
          if(next.modelId)setId(next.modelId);
        }
      }catch(e){if(valid){setError(String(e)+' / Reconnect to resume polling');setJob(undefined)}}
    },1000);
    return ()=>{valid=false;clearTimeout(timer)};
  },[job,url]);
  useEffect(()=>{setEvaluation(undefined);setPrediction(undefined)},[id]);
  async function start(){
    const {scenarios,steps,randomSeed,...hyperparameters}=params;
    const next=await request<TrainingJob>(augment?'data/augment':'ml/train',{
      experiment:'calibrated',modelType:model,datasetId:'synthetic',targetVariable:'propagation',
      validationMethod:'group_holdout',scenarios,steps,randomSeed,hyperparameters,
      compareWeights:weights==='compare',classWeights:weights==='compare'?'none':weights,
      searchStrategy:search,thresholdPolicy:policy,selectedFeatures:selected});
    sessionStorage.setItem(storageKey,next.jobId);
    setJob(next);
  }
  const fusion=entry?.thresholds?entry.candidates.find(c=>c.name==='agni_fusion'):undefined;
  return <div className="space-y-3 text-xs text-[#B9DEFF]">
    <div className="gb-panel rounded-xl p-3 flex flex-wrap items-center gap-3">
      <strong>{engine==='demo'?'Local TypeScript simulation':'Python simulation mode'}</strong>
      <span>{health}</span><span>Active / {active?active.name+' '+active.version:'None'}</span>
      <span>Synthetic / no real-world validation</span>
      <button className={button+' ml-auto'} disabled={busy} onClick={()=>act(reconnect)}>Reconnect &amp; refresh</button>
    </div>
    {error&&<p role="alert" className="text-amber-300">{error}</p>}
    {job&&<div className={panel} aria-live="polite">
      <b>{job.status} / {job.progressPct.toFixed(1)}% / {job.elapsedSec.toFixed(1)} s</b>
      <progress className="w-full" max={100} value={job.progressPct}/>
      <p>{job.status==='completed'?'Saved model '+job.modelId:job.logs.at(-1)}</p>
      <details><summary>Job log</summary><pre className="max-h-40 overflow-auto">{job.logs.join('\n')}</pre></details>
      {running&&<button className={button} onClick={()=>act(async()=>setJob(await request('ml/training/'+job.jobId+'/cancel',{})))}>Cancel training</button>}
    </div>}
    {(tab==='synthetic'||tab==='augmentation')&&<section className={panel}>
      <h2 className="text-sm font-bold">Python dataset workspace</h2>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Dataset ID" className={input} value={dataset} onChange={e=>{setDataset(e.target.value);setQuality(undefined)}}/>
        <button className={button} disabled={busy||!/^synthetic-[0-9]+$/.test(dataset)}
          onClick={()=>act(async()=>setQuality(await request('data/synthetic/generate',{seed:Number(dataset.split('-')[1])})))}>Generate CSV bundle</button>
        <button className={button} disabled={busy} onClick={()=>act(async()=>setQuality(await request('data/quality?datasetId='+encodeURIComponent(dataset))))}>Inspect quality</button>
        <button className={button} disabled={busy} onClick={()=>act(async()=>setQuality(await request('data/preprocess',{datasetId:dataset})))}>Preprocess</button>
      </div>
      <p>Use synthetic-SEED or raw-NAME. Training uses separate simulator runs with measured next-step labels.</p>
      {quality&&<details><summary>{quality.datasetId} / {quality.completenessPct.toFixed(2)}% complete / {quality.issues.length} issues</summary>
        <pre className="overflow-auto max-h-64">{JSON.stringify(quality,null,2)}</pre></details>}
    </section>}
    {(tab==='training'||tab==='augmentation')&&<section className={panel}>
      <h2 className="font-bold text-sm">Propagation / next 10 min</h2>
      <p>Initial ignition unavailable until suitable labels arrive. Separate training, calibration, validation and test scenarios.</p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {([['Model',model,setModel,['all','logistic_regression','random_forest','xgboost','hist_gradient','agni_fusion','physics']],
        ['Weights',weights,setWeights,['compare','none','balanced']],['Search',search,setSearch,['none','grid','random']],
        ['Threshold',policy,setPolicy,['f1','f2','precision']]] as const).map(([title,value,set,options])=>
        <label key={title}>{title}<select className={input+' block w-full'} value={value} onChange={e=>set(e.target.value)}>
          {options.map(o=><option key={o}>{o}</option>)}</select></label>)}
      {Object.entries(params).map(([key,value])=><label key={key}>{key}
        <input type="number" step="any" className={input+' block w-full'} value={value} onChange={e=>setParams({...params,[key]:Number(e.target.value)})}/></label>)}
      </div>
      <details><summary>ML features ({selected.length})</summary>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 py-2">{features.map(f=><label key={f}>
          <input type="checkbox" checked={selected.includes(f)} onChange={e=>setSelected(e.target.checked?[...selected,f]:selected.filter(k=>k!==f))}/> {f}</label>)}</div>
      </details>
      <label className="block"><input type="checkbox" checked={augment} onChange={e=>setAugment(e.target.checked)}/> Bootstrap positives in training only</label>
      <button className={primary} disabled={busy||running||!selected.length} onClick={()=>act(start)}>Start training</button>
    </section>}
    {(tab==='evaluation'||tab==='fusion')&&<section className={panel}>
      <h2 className="text-sm font-bold">Model registry / explicit activation</h2>
      {!entry?<p>No model available. Connect or train a model.</p>:<>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Saved model" className={input} value={id} onChange={e=>setId(e.target.value)}>
          {registry.models.map(m=><option key={m.id} value={m.id}>{m.name} / {m.version} / {m.config.scenarios} scenarios</option>)}
        </select>
        <button className={primary} disabled={busy||!entry.thresholds} onClick={()=>act(async()=>setRegistry(await request('ml/models/activate',{modelId:id})))}>Activate for map</button>
        <button className={button} disabled={busy} onClick={()=>act(async()=>{
          const score=await request<ModelEvaluation>('ml/evaluate',{modelId:id});
          score.featureImportance=await request('ml/feature-importance?modelId='+id);
          setEvaluation(score);
        })}>Evaluate &amp; inspect importance</button>
        <button className={button} disabled={busy} onClick={()=>act(async()=>{
          const data=await request<{probabilities:number[]}>('ml/predict',{modelId:id,rows:[entry.example]});
          setPrediction(data.probabilities[0]);
        })}>Predict saved example</button>
        <button className={button} onClick={()=>downloadTextFile(JSON.stringify(entry,null,2),'agni-'+id+'.json','application/json')}>Export JSON</button>
      </div>
      {prediction!=null&&<p>Example propagation probability {(prediction*100).toFixed(2)}%</p>}
      {tab==='fusion'&&<p>AGNI-Fusion minimizes validation Brier loss with a convex blend.
        {fusion?' Physics weight '+fmt(fusion.alpha)+' / ML branch '+fusion.branch+' / validation Brier '+fmt(fusion.validation.brierScore):' No blend in this run.'}</p>}
      {entry.thresholds&&<details open><summary>Validation ranking / thresholds {JSON.stringify(entry.thresholds)}</summary>
        <div className="max-h-64 overflow-auto"><table className="w-full text-left"><thead><tr><th>Candidate</th><th>Weight</th><th>Calibration</th><th>Brier</th><th>PR-AUC</th></tr></thead>
          <tbody>{entry.candidates.map((c,i)=><tr key={i}><td>{c.name}</td><td>{c.classWeights}</td><td>{c.calibration}</td><td>{fmt(c.validation.brierScore)}</td><td>{fmt(c.validation.prAuc)}</td></tr>)}</tbody></table></div></details>}
      <h3>Saved test results / different scenarios may apply</h3>
      {comparison.map(c=><p key={c.modelId}>{registry.models.find(m=>m.id===c.modelId)?.name} / {c.modelId.slice(0,8)} / Brier {fmt(c.classification.brierScore)} / F1 {fmt(c.classification.f1)} / PR-AUC {fmt(c.classification.prAuc)}</p>)}
      {evaluation?.modelId===id&&<pre className="max-h-96 overflow-auto">{JSON.stringify(evaluation,null,2)}</pre>}
      </>}
    </section>}
  </div>;
}

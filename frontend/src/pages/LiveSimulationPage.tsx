import {useForecast,ForecastStatus,LayerPicker,type Layer} from '../components/simulation/ForecastLayer';
import {updatePredictedArrivalTimes} from '../simulation/engine/simulationEngine';
import {DispatchPanel} from '../components/simulation/DispatchPanel';
import { WindShift } from '../components/simulation/WindShift';
import { useMemo, useState,useEffect } from 'react';
import {
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  SkipForward,
  Trash2,
  Zap,
} from 'lucide-react';
import type { ScenarioEventType, StrategyId } from '../types/domain';
import { useAgniStore } from '../store/useAgniStore';
import { FireMapCanvas } from '../components/simulation/FireMapCanvas';
import { CellInspectorDrawer } from '../components/simulation/CellInspectorDrawer';
import { WindCompass } from '../components/common/WindCompass';
import { STRATEGY_META } from '../simulation/constants';
import { cellIndex } from '../utils/math';
import { degToCardinal, formatSimClock, formatTemperature, formatWindSpeed, windFromToTowards } from '../utils/wind';

const SPEEDS: Array<0.5 | 1 | 2 | 5 | 10> = [0.5, 1, 2, 5, 10];

const EVENT_TYPE_OPTIONS: Array<{ type: ScenarioEventType; label: string }> = [
  { type: 'wind_reversal', label: 'Sudden wind reversal' },
  { type: 'wind_speed_increase', label: 'Increased wind speed' },
  { type: 'temperature_increase', label: 'Temperature increase' },
  { type: 'humidity_decrease', label: 'Humidity decrease' },
  { type: 'secondary_ignition', label: 'Secondary ignition' },
  { type: 'multiple_ignitions', label: 'Multiple simultaneous ignitions' },
  { type: 'resource_depletion', label: 'Resource depletion' },
  { type: 'agent_failure', label: 'Agent failure' },
  { type: 'agent_restoration', label: 'Agent restoration' },
  { type: 'movement_restriction', label: 'Movement restriction' },
  { type: 'blocked_terrain', label: 'Blocked terrain sector' },
  { type: 'missing_measurements', label: 'Missing sensor measurements' },
];

export function LiveSimulationPage() {
  const simulation = useAgniStore((s) => s.simulation);
  const replayStepIndex = useAgniStore((s) => s.replayStepIndex);
  const settings = useAgniStore((s) => s.settings);
  const mapBaseLayer = useAgniStore((s) => s.mapBaseLayer);
  const mapOverlays = useAgniStore((s) => s.mapOverlays);
  const selectedCell = useAgniStore((s) => s.selectedCell);
  const highlightedAgentId = useAgniStore((s) => s.highlightedAgentId);
  const ignitionMode = useAgniStore((s) => s.ignitionMode);

  const setSelectedCell = useAgniStore((s) => s.setSelectedCell);
  const setMapBaseLayer = useAgniStore((s) => s.setMapBaseLayer);
  const toggleMapOverlay = useAgniStore((s) => s.toggleMapOverlay);
  const setIgnitionMode = useAgniStore((s) => s.setIgnitionMode);
  const startSimulation = useAgniStore((s) => s.startSimulation);
  const pauseSimulation = useAgniStore((s) => s.pauseSimulation);
  const stepSimulation = useAgniStore((s) => s.stepSimulation);
  const resetSimulation = useAgniStore((s) => s.resetSimulation);
  const setPlaybackSpeed = useAgniStore((s) => s.setPlaybackSpeed);
  const setReplayStepIndex = useAgniStore((s) => s.setReplayStepIndex);
  const updateWeather = useAgniStore((s) => s.updateWeather);
  const igniteAt = useAgniStore((s) => s.igniteAt);
  const clearIgnitionsBeforeStart = useAgniStore((s) => s.clearIgnitionsBeforeStart);
  const setStrategy = useAgniStore((s) => s.setStrategy);
  const toggleScenarioEvent = useAgniStore((s) => s.toggleScenarioEvent);
  const addScenarioEvent = useAgniStore((s) => s.addScenarioEvent);
  const triggerScenarioEventNow = useAgniStore((s) => s.triggerScenarioEventNow);
  const removeScenarioEvent = useAgniStore((s) => s.removeScenarioEvent);
  const saveCurrentScenario = useAgniStore((s) => s.saveCurrentScenario);

  const [rightTab, setRightTab] = useState<'environment' | 'events'>('environment');
  const [saveName, setSaveName] = useState(simulation.config.name);
  const [saveToast, setSaveToast] = useState('');
  const [newEvtType, setNewEvtType] = useState<ScenarioEventType>('wind_reversal');
  const [newEvtMin, setNewEvtMin] = useState(60);

  // Build replay display state when user scrubs timeline
  const displayState = useMemo(() => {
    if (replayStepIndex === null || !simulation.history[replayStepIndex]) return simulation;
    const snap = simulation.history[replayStepIndex];
    const burnSet = new Set(snap.burningIndices);
    const intensities=new Map(snap.burningIndices.map((idx,i)=>[idx,snap.burningIntensity?.[i]]));
    const burnedSet = new Set(snap.burnedIndices);
    const supSet = new Set(snap.suppressedIndices);

    const cells = simulation.cells.map((c, idx) => ({
      ...c,
      fireIntensity:intensities.get(idx)??0,
      temperatureC:snap.weather.missingMeasurements?null:snap.weather.temperatureC,
      windSpeedKmh:snap.weather.missingMeasurements?null:snap.weather.windSpeedKmh,
      windFromDeg:snap.weather.missingMeasurements?null:snap.weather.windFromDeg,
      humidityPct:snap.weather.missingMeasurements?null:snap.weather.humidityPct,
      fireState:
        c.fireState === 'non_burnable'
          ? ('non_burnable' as const)
          : burnSet.has(idx)
            ? ('burning' as const)
            : burnedSet.has(idx)
              ? ('burned' as const)
              : supSet.has(idx)
                ? ('suppressed' as const)
                : ('unburned' as const),
    }));

    updatePredictedArrivalTimes(cells,snap.weather);
    const agents = simulation.agents.map((ag) => {
      const sa = snap.agents.find((x) => x.id === ag.id);
      if (!sa) return ag;
      return {
        ...ag,
        position: { row: sa.row, col: sa.col },
        state: sa.state, available:sa.state!=='unavailable',route:[],targetPosition:sa.targetRow===null?null:{row:sa.targetRow,col:sa.targetCol!},
        remainingCapacity: sa.remainingCapacity,
        remainingCooldownSteps: sa.remainingCooldownSteps,
      };
    });

    return {
      ...simulation,
      history:simulation.history.slice(0,replayStepIndex+1),
      shift:simulation.events.some(e=>e.id.startsWith('wind-')&&e.step<=snap.step)?simulation.shift:undefined,
      isRunning:false,
      cells,
      agents,
      weather: snap.weather,
      metrics: snap.metrics,
      step: snap.step,
      elapsedMin: snap.elapsedMin,
    };
  }, [simulation, replayStepIndex]);

  const [layer,setLayer]=useState<Layer>(mapOverlays.risk?'heuristic':'none');
  const [wind,setWind]=useState(true);
  const [grid,setGrid]=useState(settings.showGridByDefault);
  const [inspect,setInspect]=useState(true);
  const [present,setPresent]=useState(false);
  const [guide,setGuide]=useState(false);
  const [comparing,setComparing]=useState(false);
  const [unitId,setUnit]=useState('');
  const unit=displayState.agents.find(u=>u.id===unitId);
  const ml=layer==='ml';
  const m=displayState.metrics,w=displayState.weather;
  useEffect(()=>{
    const exit=()=>{if(!document.fullscreenElement)setPresent(false)};
    document.addEventListener('fullscreenchange',exit);
    return ()=>document.removeEventListener('fullscreenchange',exit);
  },[]);
  const presentMode=()=>{
    if(present){setPresent(false);if(document.fullscreenElement)void document.exitFullscreen()}
    else {setPresent(true);if(!document.fullscreenElement)document.documentElement.requestFullscreen?.().catch(()=>{})}
  };
  const forecast=useForecast(replayStepIndex===null?simulation:null,ml&&!comparing);
  const inspectedCell = selectedCell ? displayState.cells[cellIndex(selectedCell.row, selectedCell.col)] : null;

  const handleSave = () => {
    saveCurrentScenario(saveName);
    setSaveToast('Scenario saved locally');
    window.setTimeout(() => setSaveToast(''), 2200);
  };

  const handleAddEvent = () => {
    const label = EVENT_TYPE_OPTIONS.find((e) => e.type === newEvtType)?.label ?? newEvtType;
    addScenarioEvent({
      type: newEvtType,
      label,
      description: `Configured ${label.toLowerCase()} scheduled for T+${newEvtMin} min.`,
      triggerAtMin: newEvtMin,
      enabled: true,
      params:
        newEvtType === 'wind_reversal'
          ? { newWindFromDeg: Math.round((simulation.weather.windFromDeg + 180) % 360), newWindSpeedKmh: 36 }
          : newEvtType === 'secondary_ignition'
            ? { row: 22, col: 44 }
            : {},
    });
  };

  return (
    <div className={'live-room'+(present?' presenting':'')} >
      {/* Control Bar */}
      <section className="live-controls tools" aria-label="Simulation controls">
        <div className="contents">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => (simulation.isRunning ? pauseSimulation() : startSimulation())}
              className="gb-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {simulation.isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {simulation.isRunning ? 'Pause' : simulation.step > 0 ? 'Resume' : 'Start'}
            </button>
            <button
              type="button"
              onClick={() => stepSimulation()}
              disabled={simulation.isRunning}
              className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Next step +10m
            </button>
            <button
              type="button"
              onClick={() => resetSimulation()}
              className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>

            {/* Playback Speed */}
            <div className="flex items-center gap-1 pl-2 border-l border-[#5BAFF9]/20">
              <span className="text-[11px] text-[#B9DEFF]/75 mr-1">Speed</span>
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setPlaybackSpeed(sp)}
                  className={`px-2 py-1 rounded text-[11px] font-mono transition-colors ${
                    simulation.playbackSpeed === sp
                      ? 'bg-[#1579E6] text-[#EAF6FF] font-semibold'
                      : 'text-[#B9DEFF]/80 hover:bg-[#0D3E7C]/60'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIgnitionMode(!ignitionMode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                ignitionMode
                  ? 'bg-[#FF503D]/25 border-[#FF503D] text-[#EAF6FF]'
                  : 'bg-[#0D3E7C]/45 border-[#5BAFF9]/25 text-[#B9DEFF] hover:text-[#EAF6FF]'
              }`}
              aria-pressed={ignitionMode}
            >
              <Flame className="w-3.5 h-3.5" />
              {ignitionMode ? 'Exit ignition' : 'Ignite'}
            </button>
            <button
              type="button"
              disabled={simulation.step > 0}
              onClick={clearIgnitionsBeforeStart}
              className="gb-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap"
              title="Available before step 1"
            >
              Clear fires
            </button>

            <select
              aria-label="Intervention strategy"
              value={simulation.config.strategy}
              onChange={(e) => setStrategy(e.target.value as StrategyId)}
              className="px-2.5 py-1.5 rounded-lg text-xs bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
            >
              {Object.entries(STRATEGY_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <DispatchPanel state={simulation} live/>
        {simulation.shift?.adaptive&&<span>Adaptive / two regions</span>}
        <WindShift onCompare={setComparing}/>
        <button onClick={()=>setInspect(!inspect)} aria-pressed={inspect}>Inspector</button>
        <button onClick={presentMode} className="ml-auto">{present?'Exit presentation':'Present'}</button>
      </section>
      <div className="telemetry">
        <strong>{formatSimClock(displayState.elapsedMin)}</strong>
        <span>Active <b className="text-orange-300">{m.activeFireCells}</b></span>
        <span>Burned <b>{m.burnedAreaHa} ha</b></span>
        <span>Affected <b>{m.affectedAreaHa} ha</b></span>
        <span>Suppressed <b>{m.suppressedCells}</b></span>
        <span>Adjacent <b>{m.adjacentExposure}</b></span>
        <span>Spent <b>{m.resourcesConsumed}</b></span>
        <span>{m.containmentOutcome.replaceAll('_',' ')}</span>
        <span>{displayState.terrain.isSynthetic?'Synthetic':'Imported'} / Simulation-only</span>
      </div>
      <div className={'live-body'+(inspect&&!present?'':' wide')}>
        <div className="operations">
          <div className="operation">
            <h3>Spread advisory</h3>
            <LayerPicker layer={layer} change={setLayer}/>
            {ml?(replayStepIndex!==null?'Exit replay for live forecasts':<ForecastStatus value={forecast}/>):<p>{layer==='heuristic'?'Heuristic score / gold 0.42+, orange 0.6+, red 0.78+':'Map overlay disabled'}</p>}
            <p>Eligible neighbours <b>{m.adjacentExposure}</b></p>
            <p title="Unburned cells above the threshold before proximity boost">Background &ge;0.65 <b>{m.backgroundHigh}</b></p>
            <p>Heuristic &ge;0.65 <b>{m.highRiskCells}</b></p>
          </div>
          <div className="operation">
            <h3>Wind / {w.windSpeedKmh} km/h</h3>
            <div className="wind-line"><span style={{transform:'rotate('+windFromToTowards(w.windFromDeg)+'deg)'}}>&uarr;</span>
            FROM {w.windFromDeg}&deg; &rarr; {windFromToTowards(w.windFromDeg)}&deg;</div>
            <div className="tools"><button onClick={()=>setWind(!wind)} aria-pressed={wind}>Wind flow</button>
            <button onClick={()=>setGrid(!grid)} aria-pressed={grid}>Cell grid</button></div>
            {displayState.history.some(h=>h.elapsedMin<w.lastUpdatedMin) && <p>Weather updated T+{w.lastUpdatedMin}m</p>}
            <small>Decorative smoke / no dispersion model</small>
          </div>
          <div className="operation">
            <h3>Resources / {displayState.agents.length-m.unavailableUnits} online</h3>
            {displayState.agents.map(u=><button key={u.id} className="unit-row" aria-pressed={unitId===u.id} onClick={()=>setUnit(unitId===u.id?'':u.id)}>
              <b>{u.id}</b><span className={u.available?'':'text-amber-300'}>{u.state}</span><span>{u.remainingCapacity}</span></button>)}
            <p>Physical <b>{m.totalCapacityRemaining}</b></p><p>Deployable <b>{m.deployableCapacity}</b></p>
            <p>Failed / held <b>{m.failedCapacity} / {m.cooldownCapacity}</b></p>
          </div>
          <div className="operation">
            <h3>Terrain / 75 m contours</h3>
            Forest green / grass olive / dry ochre / rock grey / water blue
          </div>
        </div>
        <div className="live-board">
          {unit && <div className="unit-pop">
            <button className="float-right" onClick={()=>setUnit('')}>Close</button>
            <strong>{unit.id} / {unit.name}</strong>
            <p>R{unit.position.row} C{unit.position.col} / {unit.state}</p>
            <p>{unit.remainingCapacity} of {unit.maxCapacity} units / cooldown {unit.remainingCooldownSteps}</p>
            {replayStepIndex===null && <p>{unit.currentTask?.type??'No task'} {unit.targetPosition && 'to R'+unit.targetPosition.row+' C'+unit.targetPosition.col+' / ETA '+unit.estimatedArrivalMin+' min'}</p>}
          </div>}
          <FireMapCanvas
            state={displayState}
            baseLayer={mapBaseLayer}
            probabilityHeatmap={forecast?.result?.heat}
            overlays={{...mapOverlays,risk:layer==='heuristic',...(ml?{predicted_spread:false,arrival_time:false}:{})}}
            onAgent={setUnit} wind={wind}
            showGrid={grid}
            selectedCell={selectedCell}
            highlightedAgentId={unitId||highlightedAgentId}
            ignitionMode={ignitionMode}
            reducedMotion={settings.reducedMotion}
            onCellClick={(coords) => {
              if (ignitionMode) {
                igniteAt(coords);
              } else {
                setSelectedCell(coords);
              }
            }}
            onBaseLayerChange={setMapBaseLayer}
            onToggleOverlay={key=>{
              if(key==='risk'){setLayer(layer==='heuristic'?'none':'heuristic');return}
              if(ml && ['predicted_spread','arrival_time'].includes(key)){
                setLayer('none');
                if(mapOverlays[key]) return;
              }
              toggleMapOverlay(key);
            }}
            testId="live-sim-map"
          />
        </div>

        {inspect&&!present&&<aside className="gb-panel rounded-xl overflow-hidden flex flex-col">
          <div className="flex border-b border-[#5BAFF9]/20 bg-[#071734]/65 p-1 gap-1">
            <button
              type="button"
              onClick={() => setRightTab('environment')}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${
                rightTab === 'environment' ? 'bg-[#1579E6] text-[#EAF6FF]' : 'text-[#B9DEFF]/80 hover:text-[#EAF6FF]'
              }`}
            >
              Environment
            </button>
            <button
              type="button"
              onClick={() => setRightTab('events')}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${
                rightTab === 'events' ? 'bg-[#1579E6] text-[#EAF6FF]' : 'text-[#B9DEFF]/80 hover:text-[#EAF6FF]'
              }`}
            >
              Events (H12)
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {rightTab === 'environment' ? (
              <>
                <div className="flex flex-col items-center py-2 border-b border-[#5BAFF9]/15">
                  <WindCompass
                    windFromDeg={simulation.weather.windFromDeg}
                    windSpeedLabel={formatWindSpeed(simulation.weather.windSpeedKmh, settings.windUnit)}
                    size={102}
                    interactive
                    onChange={(deg) => updateWeather({ windFromDeg: deg })}
                  />
                  <p className="text-[11px] text-[#B9DEFF]/75 text-center mt-2 max-w-[260px]">
                    Click or drag compass rim. Stored FROM {Math.round(simulation.weather.windFromDeg)}° ({degToCardinal(simulation.weather.windFromDeg)}) — fire pushed TOWARDS {Math.round(windFromToTowards(simulation.weather.windFromDeg))}° ({degToCardinal(windFromToTowards(simulation.weather.windFromDeg))}).
                  </p>
                </div>

                {/* Sliders + numeric readouts */}
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <label htmlFor="env-temp" className="text-[#B9DEFF]">Temperature</label>
                      <span className="font-mono text-[#EAF6FF] tabular-nums">
                        {formatTemperature(simulation.weather.temperatureC, settings.tempUnit)}
                      </span>
                    </div>
                    <input
                      id="env-temp"
                      type="range"
                      min={5}
                      max={48}
                      step={0.5}
                      value={simulation.weather.temperatureC}
                      onChange={(e) => updateWeather({ temperatureC: Number(e.target.value) })}
                      className="gb-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label htmlFor="env-hum" className="text-[#B9DEFF]">Relative humidity (%)</label>
                      <span className="font-mono text-[#EAF6FF] tabular-nums">{simulation.weather.humidityPct.toFixed(0)}%</span>
                    </div>
                    <input
                      id="env-hum"
                      type="range"
                      min={5}
                      max={95}
                      step={1}
                      value={simulation.weather.humidityPct}
                      onChange={(e) => updateWeather({ humidityPct: Number(e.target.value) })}
                      className="gb-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label htmlFor="env-wind" className="text-[#B9DEFF]">Wind speed</label>
                      <span className="font-mono text-[#EAF6FF] tabular-nums">
                        {formatWindSpeed(simulation.weather.windSpeedKmh, settings.windUnit)}
                      </span>
                    </div>
                    <input
                      id="env-wind"
                      type="range"
                      min={0}
                      max={80}
                      step={1}
                      value={simulation.weather.windSpeedKmh}
                      onChange={(e) => updateWeather({ windSpeedKmh: Number(e.target.value) })}
                      className="gb-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label htmlFor="env-dir" className="text-[#B9DEFF]">Wind FROM bearing (°)</label>
                      <span className="font-mono text-[#EAF6FF] tabular-nums">{Math.round(simulation.weather.windFromDeg)}°</span>
                    </div>
                    <input
                      id="env-dir"
                      type="range"
                      min={0}
                      max={359}
                      step={1}
                      value={simulation.weather.windFromDeg}
                      onChange={(e) => updateWeather({ windFromDeg: Number(e.target.value) })}
                      className="gb-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label htmlFor="env-moist" className="text-[#B9DEFF]">Base fuel moisture (%)</label>
                      <span className="font-mono text-[#EAF6FF] tabular-nums">{(simulation.weather.fuelMoisture * 100).toFixed(0)}%</span>
                    </div>
                    <input
                      id="env-moist"
                      type="range"
                      min={5}
                      max={80}
                      step={1}
                      value={Math.round(simulation.weather.fuelMoisture * 100)}
                      onChange={(e) => updateWeather({ fuelMoisture: Number(e.target.value) / 100 })}
                      className="gb-slider w-full"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#5BAFF9]/15 text-[11px] text-[#B9DEFF]/75 space-y-1">
                  <div className="flex justify-between font-mono">
                    <span>Containment status</span>
                    <span className="text-[#EAF6FF]">{simulation.metrics.containmentOutcome.replace('_', ' ')}</span>
                  </div>
                  <div className="flex justify-between font-mono">
                    <span>Seed</span>
                    <span className="text-[#EAF6FF]">{simulation.config.seed}</span>
                  </div>
                  <p className="pt-1 leading-snug">
                    Playback speed changes visual cadence only. Every simulation step advances exactly 10 virtual minutes synchronously.
                  </p>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-[11.5px] text-[#B9DEFF]/80 leading-snug">
                  Queue environmental and resource disruptions here. Use Trigger Wind Shift for the paired challenge. Scheduled events are applied consistently across Strategy Comparison runs.
                </p>

                <div className="space-y-2 p-3 rounded-lg bg-[#071734]/65 border border-[#5BAFF9]/20">
                  <label className="block text-[11px] text-[#B9DEFF]" htmlFor="new-evt-type">Add scheduled event</label>
                  <select
                    id="new-evt-type"
                    value={newEvtType}
                    onChange={(e) => setNewEvtType(e.target.value as ScenarioEventType)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#0A1F44] border border-[#5BAFF9]/30 text-xs text-[#EAF6FF]"
                  >
                    {EVENT_TYPE_OPTIONS.map((o) => (
                      <option key={o.type} value={o.type}>{o.label}</option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={10}
                      max={480}
                      step={10}
                      value={newEvtMin}
                      onChange={(e) => setNewEvtMin(Number(e.target.value))}
                      aria-label="Trigger minute"
                      className="w-24 px-2 py-1.5 rounded bg-[#0A1F44] border border-[#5BAFF9]/30 text-xs font-mono text-[#EAF6FF]"
                    />
                    <span className="text-[11px] text-[#B9DEFF]/70 flex-1">virtual min</span>
                    <button
                      type="button"
                      onClick={handleAddEvent}
                      className="gb-btn-primary px-2.5 py-1.5 rounded text-xs inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {simulation.config.scenarioEvents.map((evt) => (
                    <div
                      key={evt.id}
                      className={`rounded-lg border p-2.5 text-xs space-y-1.5 ${
                        evt.enabled
                          ? 'bg-[#0D3E7C]/40 border-[#5BAFF9]/35'
                          : 'bg-[#071734]/45 border-[#5BAFF9]/15 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 font-medium text-[#EAF6FF] cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={evt.enabled}
                            onChange={() => toggleScenarioEvent(evt.id)}
                            className="accent-[#1579E6]"
                          />
                          <span className="truncate">{evt.label}</span>
                        </label>
                        <span className="font-mono text-[10.5px] text-[#5BAFF9] shrink-0">
                          T+{evt.triggerAtMin}m {evt.triggered ? '· Fired' : ''}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#B9DEFF]/75 leading-snug">{evt.description}</p>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => triggerScenarioEventNow(evt.id)}
                          className="text-[11px] text-[#5BAFF9] hover:text-[#EAF6FF] inline-flex items-center gap-1"
                        >
                          <Zap className="w-3 h-3" />
                          Trigger now
                        </button>
                        <button
                          type="button"
                          onClick={() => removeScenarioEvent(evt.id)}
                          className="text-[11px] text-[#FF503D]/85 hover:text-[#FF503D] inline-flex items-center gap-1"
                          aria-label={`Remove ${evt.label}`}
                        >
                          <Trash2 className="w-3 h-3" />
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>}
      </div>
      <div className="live-foot">
        <details><summary>Event history ({simulation.events.length})</summary>
          <div>{simulation.events.map((e,i)=><p key={i}>T+{e.timestampMin} / {e.message}</p>)}</div>
        </details>
        <button onClick={()=>setGuide(!guide)} aria-pressed={guide}>Guide</button>
        {guide&&<button className="guide" onClick={()=>setGuide(false)}>1. Select ML probability with an active model. 2. Next step +10m. 3. Trigger Wind Shift while fire is active. 4. Run both and compare measured outcomes. Click to dismiss.</button>}
        {/* Timeline Scrubber & Replay */}
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0 border-[#5BAFF9]/15 text-xs">
          <span className="font-mono text-[#5BAFF9] tabular-nums whitespace-nowrap">
            {formatSimClock(displayState.elapsedMin)}
          </span>
          <span className="text-[#B9DEFF]/70 text-[11px] whitespace-nowrap">
            {replayStepIndex !== null ? 'Replay / state snapshots' : 'Live state'}
          </span>
          <input
            type="range"
            className="gb-slider flex-1 min-w-[160px]"
            aria-label="Simulation timeline scrubber"
            min={0}
            max={Math.max(0, simulation.history.length - 1)}
            value={replayStepIndex ?? Math.max(0, simulation.history.length - 1)}
            onChange={(e) => {
              const v = Number(e.target.value);
              setReplayStepIndex(v === simulation.history.length - 1 ? null : v);
            }}
          />
          {replayStepIndex !== null && (
            <button
              type="button"
              onClick={() => setReplayStepIndex(null)}
              className="text-[11px] text-[#5BAFF9] hover:text-[#EAF6FF] whitespace-nowrap"
            >
              Return to live
            </button>
          )}
          <div className="flex items-center gap-1.5 pl-2 border-l border-[#5BAFF9]/20">
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="Scenario name"
              aria-label="Scenario name"
              className="w-36 px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/25 text-[11px] text-[#EAF6FF]"
            />
            <button
              type="button"
              onClick={handleSave}
              className="gb-btn-secondary px-2.5 py-1 rounded text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Save className="w-3 h-3" />
              Save
            </button>
            {saveToast && <span className="text-[11px] text-[#20B486]">{saveToast}</span>}
          </div>
        </div>
      </div>

      <CellInspectorDrawer
        cell={inspectedCell}
        propagation={ml && selectedCell ? forecast?.result?.heat[cellIndex(selectedCell.row,selectedCell.col)] ?? null : undefined}
        tempUnit={settings.tempUnit}
        windUnit={settings.windUnit}
        onClose={() => setSelectedCell(null)}
        onIgnite={(r, c) => igniteAt({ row: r, col: c })}
      />
    </div>
  );
}

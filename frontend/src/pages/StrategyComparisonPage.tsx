import {DispatchPanel} from '../components/simulation/DispatchPanel';
import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import type { AblationResult, StrategyId } from '../types/domain';
import { useAgniStore } from '../store/useAgniStore';
import { FireMapCanvas } from '../components/simulation/FireMapCanvas';
import { STRATEGY_META } from '../simulation/constants';
import { buildStrategyComparison, runAblationStudy } from '../simulation/strategies/strategyRunner';
import { downloadTextFile, formatPct } from '../utils/math';
import { formatSimClock } from '../utils/wind';

export function StrategyComparisonPage() {
  const arena = useAgniStore((s) => s.arena);
  const arenaRunning = useAgniStore((s) => s.arenaRunning);
  const setArenaRunning = useAgniStore((s) => s.setArenaRunning);
  const stepArena = useAgniStore((s) => s.stepArena);
  const resetArena = useAgniStore((s) => s.resetArena);
  const simulationConfig = useAgniStore((s) => s.simulation.config);
  const reducedMotion = useAgniStore((s) => s.settings.reducedMotion);

  const [layoutMode, setLayoutMode] = useState<'three' | 'two'>('three');
  const [pairA, setPairA] = useState<StrategyId>('baseline_nearest');
  const [pairB, setPairB] = useState<StrategyId>('predictive_optimised');
  const [ablationResults, setAblationResults] = useState<AblationResult[] | null>(null);
  const [ablationLoading, setAblationLoading] = useState(false);

  const includeMl=layoutMode==='two'&&[pairA,pairB].includes('agni_predictive');
  const error=useAgniStore(s=>s.lastError);
  useEffect(()=>{if(includeMl && arena.states.agni_predictive.step!==arena.step)resetArena()},[includeMl,arena,resetArena]);
  // Clean isolated timer for synchronised arena playback
  useEffect(() => {
    if (!arenaRunning) return;
    const id = window.setInterval(() => {
      if (useAgniStore.getState().arena.step >= 36) {
        useAgniStore.getState().setArenaRunning(false);
        return;
      }
      useAgniStore.getState().stepArena(includeMl);
    }, 650);
    return () => window.clearInterval(id);
  }, [arenaRunning,includeMl]);

  const comparison = useMemo(
    () => buildStrategyComparison(arena, layoutMode==='two'?pairA:'baseline_nearest', layoutMode==='two'?pairB:'predictive_optimised'),
    [arena,layoutMode,pairA,pairB],
  );

  const visibleStrategies: StrategyId[] =
    layoutMode === 'three'
      ? ['no_intervention', 'baseline_nearest', 'predictive_optimised']
      : [pairA, pairB];

  const chartSeries=arena.states.no_intervention.history.map((h,i)=>({
    time:'T+'+h.elapsedMin,...Object.fromEntries(visibleStrategies.map(k=>[k,arena.states[k].history[i]?.metrics.burnedAreaHa]))
  }));
  const resourceBar=visibleStrategies.map(k=>({strategy:STRATEGY_META[k].shortLabel,
    resources:arena.states[k].metrics.resourcesConsumed,distanceKm:arena.states[k].metrics.totalTravelDistanceKm}));

  const handleExportJson = () => {
    downloadTextFile(
      JSON.stringify(comparison, null, 2),
      `agni-comparison-seed-${comparison.experimentSeed}.json`,
      'application/json',
    );
  };

  const handleExportCsv = () => {
    const headers = ['strategy', 'burnedAreaHa', 'affectedAreaHa', 'activeFireCells', 'resourcesConsumed', 'travelDistanceKm', 'containmentOutcome', 'constraintViolations'];
    const lines = [headers.join(',')];
    for (const s of visibleStrategies) {
      const m = comparison.runs[s]!.finalMetrics;
      lines.push([s, m.burnedAreaHa, m.affectedAreaHa, m.activeFireCells, m.resourcesConsumed, m.totalTravelDistanceKm, m.containmentOutcome, m.constraintViolations].join(','));
    }
    downloadTextFile(lines.join('\n'), `agni-comparison-seed-${comparison.experimentSeed}.csv`, 'text/csv');
  };

  const handleRunAblation = () => {
    setAblationLoading(true);
    window.setTimeout(() => {
      const res = runAblationStudy(simulationConfig, 18);
      setAblationResults(res);
      setAblationLoading(false);
    }, 20);
  };

  const improvementColor = (val: number | null) =>
    val === null ? 'text-[#B9DEFF]/70' : val > 0 ? 'text-[#20B486]' : val < 0 ? 'text-[#FF503D]' : 'text-[#EAF6FF]';

  return (
    <div className="space-y-4">
      {/* Synchronised Controls Bar */}
      <section className="gb-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setArenaRunning(!arenaRunning)}
            className="gb-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {arenaRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {arenaRunning ? 'Pause arena' : 'Run synchronised'}
          </button>
          <button
            type="button"
            onClick={() => stepArena(includeMl)}
            disabled={arenaRunning}
            className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Step +10 min
          </button>
          <button
            type="button"
            onClick={() => resetArena()}
            className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset arena
          </button>
          <span className="font-mono text-xs text-[#5BAFF9] pl-2 border-l border-[#5BAFF9]/20 tabular-nums">
            {formatSimClock(arena.elapsedMin)} · Seed {arena.seed}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#071734] border border-[#5BAFF9]/20 text-xs">
            <button
              type="button"
              onClick={() => setLayoutMode('three')}
              className={`px-2.5 py-1 rounded ${layoutMode === 'three' ? 'bg-[#1579E6] text-[#EAF6FF]' : 'text-[#B9DEFF]/80'}`}
            >
              3-way
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('two')}
              className={`px-2.5 py-1 rounded ${layoutMode === 'two' ? 'bg-[#1579E6] text-[#EAF6FF]' : 'text-[#B9DEFF]/80'}`}
            >
              2-way
            </button>
          </div>
          {layoutMode === 'two' && (
            <>
              <select
                aria-label="Compare strategy A"
                value={pairA}
                onChange={(e) => {if(e.target.value===pairB)setPairB(pairA);setPairA(e.target.value as StrategyId)}}
                className="px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/30 text-xs text-[#EAF6FF]"
              >
                {Object.entries(STRATEGY_META).map(([k, v]) => <option key={k} value={k}>{v.shortLabel}</option>)}
              </select>
              <select
                aria-label="Compare strategy B"
                value={pairB}
                onChange={(e) => {if(e.target.value===pairA)setPairA(pairB);setPairB(e.target.value as StrategyId)}}
                className="px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/30 text-xs text-[#EAF6FF]"
              >
                {Object.entries(STRATEGY_META).map(([k, v]) => <option key={k} value={k}>{v.shortLabel}</option>)}
              </select>
            </>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="gb-btn-secondary px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="gb-btn-secondary px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </section>

      {/* Side-by-Side Isolated Canvases */}
      <section className={`grid gap-4 ${layoutMode === 'three' ? 'grid-cols-1 lg:grid-cols-3' : 'grid-cols-1 lg:grid-cols-2'}`}>
        {visibleStrategies.map((strat) => {
          const st = arena.states[strat];
          const meta = STRATEGY_META[strat];
          return (
            <div key={strat} className="gb-panel rounded-xl p-3 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[13px] font-semibold text-[#EAF6FF] truncate">{meta.label}</h3>
                  <p className="text-[10.5px] text-[#B9DEFF]/75 truncate">{meta.description}</p>
                </div>
                <span className="text-[10.5px] font-mono text-[#5BAFF9] shrink-0">
                  {st.metrics.containmentOutcome.replace('_', ' ')}
                </span>
              </div>

              <DispatchPanel state={st}/>
              {strat==='agni_predictive'&&error&&<div role="alert">{error}</div>}
              <div className="h-[260px] lg:h-[290px]">
                <FireMapCanvas
                  state={st}
                  compact
                  showControls={false}
                  showLegend={false}
                  reducedMotion={reducedMotion}
                  label={meta.shortLabel}
                  testId={`arena-map-${strat}`}
                />
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center text-[10.5px] font-mono tabular-nums pt-1">
                <div className="py-1.5 rounded bg-[#071734]/70">
                  <div className="text-[#FF923F] font-semibold">{st.metrics.burnedAreaHa} ha</div>
                  <div className="text-[#B9DEFF]/65 text-[9.5px] font-sans">Burned</div>
                </div>
                <div className="py-1.5 rounded bg-[#071734]/70">
                  <div className="text-[#FF503D] font-semibold">{st.metrics.activeFireCells}</div>
                  <div className="text-[#B9DEFF]/65 text-[9.5px] font-sans">Active</div>
                </div>
                <div className="py-1.5 rounded bg-[#071734]/70">
                  <div className="text-[#46D9DE] font-semibold">{st.metrics.resourcesConsumed.toFixed(1)}</div>
                  <div className="text-[#B9DEFF]/65 text-[9.5px] font-sans">Resources</div>
                </div>
                <div className="py-1.5 rounded bg-[#071734]/70">
                  <div className="text-[#5BAFF9] font-semibold">{st.metrics.totalTravelDistanceKm} km</div>
                  <div className="text-[#B9DEFF]/65 text-[9.5px] font-sans">Travel</div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Honest Calculated Improvement Summary */}
      <section className="gb-panel rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-[13px] font-semibold text-[#EAF6FF]">
            {STRATEGY_META[comparison.baselineStrategy].shortLabel} minus {STRATEGY_META[comparison.optimisedStrategy].shortLabel}
          </h3>
          <span className="text-[11px] font-mono text-[#B9DEFF]/70">
            Relative to the first strategy
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
          {[
            ['Burned area', comparison.improvements.burnedAreaPct],
            ['Total affected', comparison.improvements.affectedAreaPct],
            ['Resource usage', comparison.improvements.resourcesConsumedPct],
            ['Travel distance', comparison.improvements.travelDistancePct],
            ['Containment time', comparison.improvements.containmentTimePct],
          ].map(([label, val]) => (
            <div key={label as string} className="py-2.5 px-2 rounded-lg bg-[#071734]/65 border border-[#5BAFF9]/15">
              <div className="text-[11px] text-[#B9DEFF]/75">{label as string}</div>
              <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${improvementColor(val as number | null)}`}>
                {formatPct(val as number | null, 1, true)}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 gb-panel rounded-xl p-4">
          <h3 className="text-[13px] font-semibold text-[#EAF6FF] mb-3">Burned area progression (ha)</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(91,175,249,0.12)" />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#B9DEFF' }} />
                <YAxis tick={{ fontSize: 10, fill: '#B9DEFF' }} width={36} />
                <Tooltip contentStyle={{ background: '#0A1F44', border: '1px solid rgba(91,175,249,0.35)', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {visibleStrategies.map((k,i)=><Line key={k} dataKey={k} name={STRATEGY_META[k].shortLabel} stroke={['#FF503D','#F5C451','#46D9DE'][i]} strokeWidth={2} dot={false} isAnimationActive={false}/>)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 gb-panel rounded-xl p-4">
          <h3 className="text-[13px] font-semibold text-[#EAF6FF] mb-3">Resource usage &amp; travel comparison</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resourceBar}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(91,175,249,0.12)" />
                <XAxis dataKey="strategy" tick={{ fontSize: 11, fill: '#B9DEFF' }} />
                <YAxis tick={{ fontSize: 10, fill: '#B9DEFF' }} width={36} />
                <Tooltip contentStyle={{ background: '#0A1F44', border: '1px solid rgba(91,175,249,0.35)', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="resources" name="Resources used" fill="#1579E6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="distanceKm" name="Travel (km)" fill="#5BAFF9" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Optional Ablation Study Panel */}
      <section className="gb-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-semibold text-[#EAF6FF]">Ablation study (180 virtual min, matched seed)</h3>
            <p className="text-xs text-[#B9DEFF]/75">Measures each algorithmic layer independently from identical initial conditions.</p>
          </div>
          <button
            type="button"
            onClick={handleRunAblation}
            disabled={ablationLoading}
            className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium"
          >
            {ablationLoading ? 'Running 4 trials...' : 'Run ablation study'}
          </button>
        </div>

        {ablationResults ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#5BAFF9]/25 text-[#B9DEFF]/80">
                  <th className="py-2 pr-4 font-medium">Variant</th>
                  <th className="py-2 pr-4 font-medium text-right">Burned (ha)</th>
                  <th className="py-2 pr-4 font-medium text-right">Affected (ha)</th>
                  <th className="py-2 pr-4 font-medium text-right">Active left</th>
                  <th className="py-2 pr-4 font-medium text-right">Resources</th>
                  <th className="py-2 font-medium text-right">Travel (km)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#5BAFF9]/12 font-mono tabular-nums">
                {ablationResults.map((row) => (
                  <tr key={row.variant}>
                    <td className="py-2 pr-4 font-sans text-[#EAF6FF]">{row.label}</td>
                    <td className="py-2 pr-4 text-right text-[#FF923F]">{row.burnedAreaHa}</td>
                    <td className="py-2 pr-4 text-right text-[#EAF6FF]">{row.affectedAreaHa}</td>
                    <td className="py-2 pr-4 text-right text-[#FF503D]">{row.activeFireCells}</td>
                    <td className="py-2 pr-4 text-right text-[#46D9DE]">{row.resourcesConsumed.toFixed(1)}</td>
                    <td className="py-2 text-right text-[#5BAFF9]">{row.travelDistanceKm.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-[#B9DEFF]/65 py-3">
            No ablation measurements yet. Click “Run ablation study” to execute four deterministic trials locally.
          </p>
        )}
      </section>
    </div>
  );
}

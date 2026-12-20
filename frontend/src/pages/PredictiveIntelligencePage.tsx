import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertCircle, Play, Sparkles } from 'lucide-react';
import { useAgniStore } from '../store/useAgniStore';
import { FireMapCanvas } from '../components/simulation/FireMapCanvas';
import {
  computeArrivalTimes,
  computeForecastHorizons,
  computeRiskZones,
  runSyntheticMonteCarlo,
} from '../simulation/engine/simulationEngine';

const HORIZONS: Array<0 | 10 | 30 | 60 | 120> = [0, 10, 30, 60, 120];

import {ForecastDashboard} from '../components/ForecastDashboard';
export function PredictiveIntelligencePage(){
  const [classic,toggle]=useState(false);
  return <><button className="text-xs text-sky-200 mb-2" onClick={()=>toggle(!classic)}>{classic?'Back to fire outlook':'Classic simulation tools'}</button>
    {classic?<ClassicForecast/>:<ForecastDashboard/>}</>;
}
function ClassicForecast() {
  const simulation = useAgniStore((s) => s.simulation);
  const settings = useAgniStore((s) => s.settings);
  const monteCarloResult = useAgniStore((s) => s.monteCarloResult);
  const setMonteCarloResult = useAgniStore((s) => s.setMonteCarloResult);

  const [selectedHorizon, setSelectedHorizon] = useState<0 | 10 | 30 | 60 | 120>(60);
  const [viewMode, setViewMode] = useState<'forecast' | 'risk' | 'monte_carlo'>('forecast');
  const [mcRuns, setMcRuns] = useState(16);
  const [mcHorizon, setMcHorizon] = useState(60);
  const [mcTempDelta, setMcTempDelta] = useState(3);
  const [mcWindDelta, setMcWindDelta] = useState(8);
  const [mcHumDelta, setMcHumDelta] = useState(8);
  const [mcRunning, setMcRunning] = useState(false);

  const forecasts = useMemo(() => computeForecastHorizons(simulation), [simulation]);
  const riskZones = useMemo(() => computeRiskZones(simulation.cells), [simulation.cells]);
  const arrivalEntries = useMemo(() => computeArrivalTimes(simulation), [simulation]);

  const activeForecast = forecasts.find((f) => f.horizonMin === selectedHorizon) ?? forecasts[0];

  const handleRunMonteCarlo = () => {
    setMcRunning(true);
    // Defer to macrotask so button feedback paints cleanly on ordinary laptops
    window.setTimeout(() => {
      const res = runSyntheticMonteCarlo(
        simulation,
        mcRuns,
        mcHorizon,
        mcTempDelta,
        mcWindDelta,
        mcHumDelta,
        simulation.config.seed + simulation.step * 17,
      );
      setMonteCarloResult(res);
      setViewMode('monte_carlo');
      setMcRunning(false);
    }, 20);
  };

  // Transparent deterministic heuristic factor weights (explicitly labelled synthetic, not ML-trained)
  const localFactors = [
    { factor: 'Fuel moisture deficit', weight: Number(((1 - simulation.weather.fuelMoisture) * 0.36).toFixed(3)) },
    { factor: 'Wind alignment & speed', weight: Number((Math.min(1, simulation.weather.windSpeedKmh / 55) * 0.28).toFixed(3)) },
    { factor: 'Relative humidity drop', weight: Number(((1 - simulation.weather.humidityPct / 100) * 0.19).toFixed(3)) },
    { factor: 'Temperature loading', weight: Number((Math.min(1, simulation.weather.temperatureC / 48) * 0.11).toFixed(3)) },
    { factor: 'Slope & aspect uplift', weight: 0.06 },
  ].sort((a, b) => b.weight - a.weight);

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <section className="gb-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#EAF6FF]">Propagation forecast &amp; uncertainty intelligence</h2>
          <p className="text-xs text-[#B9DEFF]/80 mt-0.5">
            Synthetic forward projections derived from the local unvalidated demonstration engine. Scientific ML accuracy remains unavailable until backend integration.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#071734] border border-[#5BAFF9]/20">
          {([
            ['forecast', 'Spread forecast'],
            ['risk', 'Ignition risk'],
            ['monte_carlo', 'Monte Carlo'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewMode(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === id ? 'bg-[#1579E6] text-[#EAF6FF]' : 'text-[#B9DEFF]/80 hover:text-[#EAF6FF]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Main Map & Forecast Side Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 flex flex-col gap-3">
          {viewMode === 'forecast' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#B9DEFF]">Forecast horizon:</span>
                {HORIZONS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setSelectedHorizon(h)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors ${
                      selectedHorizon === h
                        ? 'bg-[#1579E6] text-[#EAF6FF] font-semibold'
                        : 'bg-[#0D3E7C]/45 text-[#B9DEFF] hover:text-[#EAF6FF]'
                    }`}
                  >
                    {h === 0 ? 'Current' : `+${h}m`}
                  </button>
                ))}
              </div>
              <div className="text-xs font-mono text-[#FF923F] tabular-nums">
                Projected affected: {activeForecast.predictedAreaHa} ha
              </div>
            </div>
          )}

          <div className="h-[460px] lg:h-[510px]">
            <FireMapCanvas
              state={simulation}
              baseLayer="terrain"
              overlays={{
                fire: true,
                agents: true,
                routes: false,
                containment: true,
                risk: viewMode === 'risk',
                predicted_spread: viewMode === 'forecast' && selectedHorizon > 0,
                arrival_time: false,
              }}
              predictedOverlayIndices={
                viewMode === 'forecast' && selectedHorizon > 0
                  ? [...activeForecast.predictedBurningIndices, ...activeForecast.predictedBurnedIndices]
                  : undefined
              }
              probabilityHeatmap={
                viewMode === 'monte_carlo' && monteCarloResult
                  ? monteCarloResult.burnProbabilityMap
                  : null
              }
              reducedMotion={settings.reducedMotion}
              label={
                viewMode === 'monte_carlo'
                  ? monteCarloResult
                    ? `Synthetic Monte Carlo frequency (${monteCarloResult.runs} runs · +${monteCarloResult.horizonMin}m)`
                    : 'Monte Carlo heatmap (run simulation)'
                  : viewMode === 'risk'
                    ? 'Ignition probability heatmap (synthetic heuristic)'
                    : `Predicted fire perimeter (+${selectedHorizon} min)`
              }
              testId="predictive-map"
            />
          </div>
        </div>

        {/* Right Column: Vulnerable Regions + Monte Carlo Config */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          {/* Monte Carlo Controls */}
          <div className="gb-panel rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[13px] font-semibold text-[#EAF6FF] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#5BAFF9]" />
                Uncertainty Monte Carlo
              </h3>
              <span className="text-[10.5px] text-[#F5C451]">Synthetic freq</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[#B9DEFF]/80">Runs (4–40)</span>
                <input
                  type="number"
                  min={4}
                  max={40}
                  value={mcRuns}
                  onChange={(e) => setMcRuns(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#B9DEFF]/80">Horizon (min)</span>
                <select
                  value={mcHorizon}
                  onChange={(e) => setMcHorizon(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
                >
                  <option value={30}>+30 min</option>
                  <option value={60}>+60 min</option>
                  <option value={90}>+90 min</option>
                  <option value={120}>+120 min</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#B9DEFF]/80">Temp ±°C</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={mcTempDelta}
                  onChange={(e) => setMcTempDelta(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#B9DEFF]/80">Wind ±km/h</span>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={mcWindDelta}
                  onChange={(e) => setMcWindDelta(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
                />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="text-[#B9DEFF]/80">Humidity ±%</span>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={mcHumDelta}
                  onChange={(e) => setMcHumDelta(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={handleRunMonteCarlo}
              disabled={mcRunning}
              className="gb-btn-primary w-full py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2"
            >
              <Play className="w-3.5 h-3.5" />
              {mcRunning ? 'Running synthetic ensemble...' : 'Run synthetic Monte Carlo'}
            </button>

            {monteCarloResult && (
              <div className="pt-2 border-t border-[#5BAFF9]/15 space-y-2">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="py-1.5 rounded bg-[#071734]/70">
                    <div className="font-mono font-semibold text-[#EAF6FF] tabular-nums">{monteCarloResult.meanBurnedHa} ha</div>
                    <div className="text-[10px] text-[#B9DEFF]/70">Mean</div>
                  </div>
                  <div className="py-1.5 rounded bg-[#071734]/70">
                    <div className="font-mono font-semibold text-[#F5C451] tabular-nums">±{monteCarloResult.stdBurnedHa} ha</div>
                    <div className="text-[10px] text-[#B9DEFF]/70">Std dev</div>
                  </div>
                  <div className="py-1.5 rounded bg-[#071734]/70">
                    <div className="font-mono font-semibold text-[#FF923F] tabular-nums">{monteCarloResult.p90BurnedHa} ha</div>
                    <div className="text-[10px] text-[#B9DEFF]/70">P90</div>
                  </div>
                </div>
                <div className="h-28">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monteCarloResult.areaDistribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(91,175,249,0.12)" />
                      <XAxis dataKey="bucket" tick={{ fontSize: 9, fill: '#B9DEFF' }} />
                      <YAxis tick={{ fontSize: 9, fill: '#B9DEFF' }} width={26} />
                      <Tooltip contentStyle={{ background: '#0A1F44', border: '1px solid rgba(91,175,249,0.35)', fontSize: 11 }} />
                      <Bar dataKey="count" name="Runs" fill="#5BAFF9" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] text-[#B9DEFF]/65">
                  Frequencies across {monteCarloResult.runs} synthetic simulations (seed {monteCarloResult.seed}). Not calibrated real-world probabilities.
                </p>
              </div>
            )}
          </div>

          {/* Vulnerable Region Ranking */}
          <div className="gb-panel rounded-xl p-4 flex-1">
            <h3 className="text-[13px] font-semibold text-[#EAF6FF] mb-2.5">Vulnerable sector ranking</h3>
            <div className="space-y-2">
              {riskZones.slice(0, 6).map((z) => (
                <div key={z.id} className="flex items-center justify-between text-xs pb-2 border-b border-[#5BAFF9]/12 last:border-b-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="text-[#EAF6FF] font-medium truncate">{z.label}</div>
                    <div className="text-[10.5px] text-[#B9DEFF]/70 truncate">{z.dominantFactor}</div>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <div className="font-mono text-[#EAF6FF] tabular-nums">{Math.round(z.meanRisk * 100)}%</div>
                    <div
                      className={`text-[10px] font-mono ${
                        z.classification === 'critical'
                          ? 'text-[#E92F42]'
                          : z.classification === 'high'
                            ? 'text-[#FF923F]'
                            : z.classification === 'moderate'
                              ? 'text-[#F5C451]'
                              : 'text-[#20B486]'
                      }`}
                    >
                      {z.classification}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Fire Arrival Time Table + Explainable AI Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 gb-panel rounded-xl p-4 overflow-hidden">
          <h3 className="text-[13px] font-semibold text-[#EAF6FF] mb-3">Fire arrival time &amp; unit response margins</h3>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#5BAFF9]/25 text-[#B9DEFF]/80 text-[11px]">
                  <th className="py-2 pr-3 font-medium">Cell</th>
                  <th className="py-2 pr-3 font-medium text-right">Fire ETA</th>
                  <th className="py-2 pr-3 font-medium">Risk</th>
                  <th className="py-2 pr-3 font-medium">Nearest unit</th>
                  <th className="py-2 pr-3 font-medium text-right">Unit ETA</th>
                  <th className="py-2 font-medium text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#5BAFF9]/10 font-mono tabular-nums">
                {arrivalEntries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#B9DEFF]/70 font-sans">
                      No unburned cells threatened within 120 virtual minutes.
                    </td>
                  </tr>
                ) : (
                  arrivalEntries.map((row) => (
                    <tr key={row.cellId} className="hover:bg-[#1579E6]/12">
                      <td className="py-1.5 pr-3 text-[#EAF6FF]">{row.cellId}</td>
                      <td className="py-1.5 pr-3 text-right text-[#FF923F]">+{row.forecastArrivalMin}m</td>
                      <td className="py-1.5 pr-3 font-sans">
                        <span
                          className={
                            row.riskClass === 'critical'
                              ? 'text-[#E92F42]'
                              : row.riskClass === 'high'
                                ? 'text-[#FF923F]'
                                : 'text-[#F5C451]'
                          }
                        >
                          {row.riskClass}
                        </span>
                      </td>
                      <td className="py-1.5 pr-3 font-sans text-[#B9DEFF]">{row.nearestUnitName ?? 'None'}</td>
                      <td className="py-1.5 pr-3 text-right text-[#5BAFF9]">
                        {row.unitEtaMin !== null ? `+${row.unitEtaMin}m` : 'N/A'}
                      </td>
                      <td
                        className={`py-1.5 text-right ${
                          row.timeMarginMin === null
                            ? 'text-[#B9DEFF]/60'
                            : row.timeMarginMin >= 0
                              ? 'text-[#20B486]'
                              : 'text-[#FF503D]'
                        }`}
                      >
                        {row.timeMarginMin !== null
                          ? `${row.timeMarginMin >= 0 ? '+' : ''}${row.timeMarginMin}m`
                          : 'N/A'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 gb-panel rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#EAF6FF] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#5BAFF9]" />
              Explainable drivers (Heuristic)
            </h3>
            <span className="text-[10.5px] text-[#B9DEFF]/70">Horizon +{selectedHorizon}m</span>
          </div>

          <div className="space-y-2">
            {localFactors.map((f) => (
              <div key={f.factor} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#EAF6FF]/90">{f.factor}</span>
                  <span className="font-mono text-[#5BAFF9] tabular-nums">{(f.weight * 100).toFixed(1)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#071734] overflow-hidden">
                  <div className="h-full bg-[#1579E6]" style={{ width: `${Math.min(100, f.weight * 250)}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#5BAFF9]/15 space-y-1.5 text-[11px] text-[#B9DEFF]/80">
            <div className="flex justify-between">
              <span>Model</span>
              <span className="font-mono text-[#EAF6FF]">Demo Heuristic (unvalidated)</span>
            </div>
            <div className="flex justify-between">
              <span>Data source</span>
              <span className="text-[#EAF6FF]">Synthetic terrain &amp; weather</span>
            </div>
            <div className="flex justify-between">
              <span>Validation status</span>
              <span className="text-[#F5C451]">Unavailable (awaiting FastAPI ML)</span>
            </div>
            <div className="pt-1.5 flex items-start gap-2 text-[#B9DEFF]/70">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#5BAFF9]" />
              <span>Scientific ROC-AUC, Brier score, and IoU metrics remain unpopulated until trained models are evaluated by the Python backend.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

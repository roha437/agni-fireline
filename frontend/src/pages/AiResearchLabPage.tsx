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
import { Download, Play, Sparkles } from 'lucide-react';
import { ResearchPanel } from '../components/ResearchPanel';
import { useAgniStore } from '../store/useAgniStore';
import {
  generateSyntheticScenarios,
  SCENARIO_PRESETS,
  scenariosToCsv,
  type ScenarioPresetId,
  type SyntheticGeneratorParams,
} from '../simulation/scenarios/syntheticGenerator';
import { downloadTextFile } from '../utils/math';

type LabTab = 'augmentation' | 'synthetic' | 'training' | 'evaluation' | 'fusion';

const TABS: Array<{ id: LabTab; label: string }> = [
  { id: 'augmentation', label: '1. Optimisation & Aug' },
  { id: 'synthetic', label: '2. Synthetic Generator' },
  { id: 'training', label: '3. Model Training' },
  { id: 'evaluation', label: '4. Evaluation' },
  { id: 'fusion', label: '5. AGNI-Fusion' },
];

export function AiResearchLabPage() {
  const generatedScenarios = useAgniStore((s) => s.generatedScenarios);
  const setGeneratedScenarios = useAgniStore((s) => s.setGeneratedScenarios);
  const resetSimulation = useAgniStore((s) => s.resetSimulation);
  const setActivePage = useAgniStore((s) => s.setActivePage);

  const [tab, setTab] = useState<LabTab>('synthetic');

  // Synthetic generator config
  const [synParams, setSynParams] = useState<SyntheticGeneratorParams>({
    count: 24,
    seed: 202642,
    preset: 'dry_forest',
    tempMinC: 30,
    tempMaxC: 38,
    humidityMinPct: 16,
    humidityMaxPct: 30,
    windMinKmh: 12,
    windMaxKmh: 26,
    windDirVariationDeg: 40,
    vegDensityMin: 0.45,
    vegDensityMax: 0.9,
    fuelMoistureMin: 0.08,
    fuelMoistureMax: 0.2,
    terrainRoughness: 0.6,
    initialFireCount: 2,
    availableAgents: 6,
    agentFailureProb: 0.08,
  });

  const applyPreset = (presetId: ScenarioPresetId) => {
    const def = SCENARIO_PRESETS[presetId].defaults;
    setSynParams((p) => ({ ...p, preset: presetId, ...def }));
  };

  const handleGenerate = () => {
    const recs = generateSyntheticScenarios(synParams);
    setGeneratedScenarios(recs);
  };

  const windDistribution = useMemo(() => {
    if (generatedScenarios.length === 0) return [];
    const buckets = [
      { label: '0–15', lo: 0, hi: 15, count: 0 },
      { label: '15–30', lo: 15, hi: 30, count: 0 },
      { label: '30–45', lo: 30, hi: 45, count: 0 },
      { label: '45–60', lo: 45, hi: 60, count: 0 },
      { label: '60+', lo: 60, hi: 999, count: 0 },
    ];
    for (const r of generatedScenarios) {
      const b = buckets.find((x) => r.windSpeedKmh >= x.lo && r.windSpeedKmh < x.hi);
      if (b) b.count++;
    }
    return buckets;
  }, [generatedScenarios]);

  return (
    <div className="space-y-4">
      {/* Tab Navigation */}
      <nav className="gb-panel rounded-xl p-1.5 flex flex-wrap gap-1" aria-label="AI Research Lab tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#1579E6] text-[#EAF6FF]'
                : 'text-[#B9DEFF]/80 hover:text-[#EAF6FF] hover:bg-[#0D3E7C]/45'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <ResearchPanel tab={tab}/>
      {/* TAB 2: Working Synthetic Data Generator */}
      {tab === 'synthetic' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-5 gb-panel rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#EAF6FF]">Synthetic scenario generator</h2>
                <span className="text-[10.5px] text-[#F5C451]">Not ground truth</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-1.5">
                {(Object.keys(SCENARIO_PRESETS) as ScenarioPresetId[]).map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => applyPreset(pid)}
                    className={`px-2.5 py-1.5 rounded-md text-left border transition-colors ${
                      synParams.preset === pid
                        ? 'bg-[#1579E6]/28 border-[#5BAFF9] text-[#EAF6FF]'
                        : 'bg-[#071734]/60 border-[#5BAFF9]/15 text-[#B9DEFF] hover:text-[#EAF6FF]'
                    }`}
                  >
                    <div className="font-medium truncate">{SCENARIO_PRESETS[pid].label}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Scenario count</span>
                  <input type="number" min={1} max={250} value={synParams.count} onChange={(e) => setSynParams((p) => ({ ...p, count: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Random seed</span>
                  <input type="number" value={synParams.seed} onChange={(e) => setSynParams((p) => ({ ...p, seed: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Temp range (°C)</span>
                  <div className="flex gap-1">
                    <input type="number" value={synParams.tempMinC} onChange={(e) => setSynParams((p) => ({ ...p, tempMinC: Number(e.target.value) }))} className="w-1/2 px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                    <input type="number" value={synParams.tempMaxC} onChange={(e) => setSynParams((p) => ({ ...p, tempMaxC: Number(e.target.value) }))} className="w-1/2 px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Wind range (km/h)</span>
                  <div className="flex gap-1">
                    <input type="number" value={synParams.windMinKmh} onChange={(e) => setSynParams((p) => ({ ...p, windMinKmh: Number(e.target.value) }))} className="w-1/2 px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                    <input type="number" value={synParams.windMaxKmh} onChange={(e) => setSynParams((p) => ({ ...p, windMaxKmh: Number(e.target.value) }))} className="w-1/2 px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Initial ignitions</span>
                  <input type="number" min={1} max={8} value={synParams.initialFireCount} onChange={(e) => setSynParams((p) => ({ ...p, initialFireCount: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Failure prob (0–0.6)</span>
                  <input type="number" step={0.02} min={0} max={0.6} value={synParams.agentFailureProb} onChange={(e) => setSynParams((p) => ({ ...p, agentFailureProb: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                </label>
              </div>

              <button
                type="button"
                onClick={handleGenerate}
                className="gb-btn-primary w-full py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate {synParams.count} synthetic scenarios
              </button>
            </div>

            <div className="xl:col-span-7 gb-panel rounded-xl p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13px] font-semibold text-[#EAF6FF]">
                    Generated scenarios ({generatedScenarios.length})
                  </h3>
                  <p className="text-[11px] text-[#B9DEFF]/70">
                    Synthetic input configurations only — never treated as independently observed wildfire ground truth.
                  </p>
                </div>
                {generatedScenarios.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadTextFile(scenariosToCsv(generatedScenarios), `agni-synthetic-${synParams.preset}.csv`, 'text/csv')}
                      className="gb-btn-secondary px-2.5 py-1 rounded text-xs inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(JSON.stringify(generatedScenarios, null, 2), `agni-synthetic-${synParams.preset}.json`, 'application/json')}
                      className="gb-btn-secondary px-2.5 py-1 rounded text-xs inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> JSON
                    </button>
                  </div>
                )}
              </div>

              {generatedScenarios.length === 0 ? (
                <div className="flex-1 flex items-center justify-center py-12 text-xs text-[#B9DEFF]/70">
                  Select a preset and click “Generate synthetic scenarios” to create deterministic inputs.
                </div>
              ) : (
                <>
                  <div className="h-36">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={windDistribution}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(91,175,249,0.12)" />
                        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#B9DEFF' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#B9DEFF' }} width={28} />
                        <Tooltip contentStyle={{ background: '#0A1F44', border: '1px solid rgba(91,175,249,0.35)', fontSize: 11 }} />
                        <Bar dataKey="count" name="Wind (km/h) scenarios" fill="#5BAFF9" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto max-h-56 overflow-y-auto border border-[#5BAFF9]/15 rounded-lg">
                    <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                      <thead className="bg-[#071734] sticky top-0 text-[#B9DEFF]">
                        <tr>
                          <th className="px-2 py-1.5">ID</th>
                          <th className="px-2 py-1.5 text-right">Temp °C</th>
                          <th className="px-2 py-1.5 text-right">RH %</th>
                          <th className="px-2 py-1.5 text-right">Wind</th>
                          <th className="px-2 py-1.5 text-right">Moist</th>
                          <th className="px-2 py-1.5 text-right">Load</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#5BAFF9]/10">
                        {generatedScenarios.slice(0, 20).map((sc) => (
                          <tr key={sc.scenarioId} className="hover:bg-[#1579E6]/10">
                            <td className="px-2 py-1 text-[#EAF6FF]">{sc.scenarioId}</td>
                            <td className="px-2 py-1 text-right">{sc.temperatureC}</td>
                            <td className="px-2 py-1 text-right">{sc.humidityPct}</td>
                            <td className="px-2 py-1 text-right">{sc.windSpeedKmh} @ {sc.windFromDeg}°</td>
                            <td className="px-2 py-1 text-right">{(sc.fuelMoisture * 100).toFixed(0)}%</td>
                            <td className="px-2 py-1 text-right font-sans">
                              <button
                                type="button"
                                onClick={async () => {
                                  await resetSimulation({
                                    name: `Synthetic ${sc.scenarioId}`,
                                    seed: sc.seed,
                                    initialWeather: {
                                      temperatureC: sc.temperatureC,
                                      humidityPct: sc.humidityPct,
                                      windSpeedKmh: sc.windSpeedKmh,
                                      windFromDeg: sc.windFromDeg,
                                      fuelMoisture: sc.fuelMoisture,
                                      missingMeasurements: false,
                                      lastUpdatedMin: 0,
                                    },
                                  });
                                  setActivePage('live-simulation');
                                }}
                                className="text-[#5BAFF9] hover:text-[#EAF6FF] inline-flex items-center gap-1"
                              >
                                <Play className="w-3 h-3" /> Load
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

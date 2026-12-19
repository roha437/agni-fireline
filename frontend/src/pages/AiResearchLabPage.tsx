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
import { AlertCircle, Cpu, Download, Play, Sparkles } from 'lucide-react';
import type { TrainingConfiguration } from '../types/domain';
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
  const engineMode = useAgniStore((s) => s.engineMode);
  const backendStatus = useAgniStore((s) => s.backendStatus);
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

  // Augmentation config
  const [augConfig, setAugConfig] = useState({
    classWeighting: true,
    oversampling: 'none',
    featurePerturbation: true,
    weatherVariation: true,
    scenarioAugmentation: false,
  });

  // ML Training config
  const [trainCfg, setTrainCfg] = useState<TrainingConfiguration>({
    modelType: 'xgboost',
    datasetId: 'official-pending',
    targetVariable: 'ignition_probability',
    selectedFeatures: ['elevation_m', 'slope_deg', 'fuel_moisture', 'wind_speed_kmh', 'humidity_pct'],
    validationMethod: 'temporal_split',
    cvFolds: 5,
    randomSeed: 42,
    classWeights: 'balanced',
    searchStrategy: 'none',
    hyperparameters: {
      nEstimators: 300,
      maxDepth: 6,
      learningRate: 0.05,
      regularization: 1.0,
    },
  });

  const backendReady = engineMode === 'backend' && backendStatus === 'connected';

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

      {/* TAB 1: Dataset Optimisation & Augmentation */}
      {tab === 'augmentation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 gb-panel rounded-xl p-4 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-[#EAF6FF]">Augmentation configuration</h2>
            <p className="text-[#B9DEFF]/80 leading-snug">
              Training data augmentation is strictly isolated from validation and test splits to prevent spatial or temporal data leakage.
            </p>
            <div className="space-y-2.5 pt-1">
              <label className="flex items-center gap-2 text-[#EAF6FF]">
                <input
                  type="checkbox"
                  checked={augConfig.classWeighting}
                  onChange={() => setAugConfig((a) => ({ ...a, classWeighting: !a.classWeighting }))}
                  className="accent-[#1579E6]"
                />
                <span>Class weighting (inverse-frequency imbalance adjustment)</span>
              </label>
              <label className="block space-y-1">
                <span className="text-[#B9DEFF]/80">Oversampling strategy (training fold only)</span>
                <select
                  value={augConfig.oversampling}
                  onChange={(e) => setAugConfig((a) => ({ ...a, oversampling: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
                >
                  <option value="none">None</option>
                  <option value="random_minority">Random minority oversampling</option>
                  <option value="smote">SMOTE (requires Python backend)</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-[#EAF6FF]">
                <input
                  type="checkbox"
                  checked={augConfig.featurePerturbation}
                  onChange={() => setAugConfig((a) => ({ ...a, featurePerturbation: !a.featurePerturbation }))}
                  className="accent-[#1579E6]"
                />
                <span>Physically plausible feature perturbation</span>
              </label>
              <label className="flex items-center gap-2 text-[#EAF6FF]">
                <input
                  type="checkbox"
                  checked={augConfig.weatherVariation}
                  onChange={() => setAugConfig((a) => ({ ...a, weatherVariation: !a.weatherVariation }))}
                  className="accent-[#1579E6]"
                />
                <span>Weather variation augmentation</span>
              </label>
              <label className="flex items-center gap-2 text-[#EAF6FF]">
                <input
                  type="checkbox"
                  checked={augConfig.scenarioAugmentation}
                  onChange={() => setAugConfig((a) => ({ ...a, scenarioAugmentation: !a.scenarioAugmentation }))}
                  className="accent-[#1579E6]"
                />
                <span>Scenario augmentation (multi-ignition &amp; wind shifts)</span>
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 gb-panel rounded-xl p-6 flex flex-col items-center justify-center text-center gap-2">
            <AlertCircle className="w-8 h-8 text-[#5BAFF9]/70" />
            <h3 className="text-sm font-semibold text-[#EAF6FF]">Awaiting official labelled training dataset</h3>
            <p className="text-xs text-[#B9DEFF]/75 max-w-sm leading-relaxed">
              Class imbalance ratios, correlation matrices, and original-versus-augmented comparisons will populate once labelled datasets are uploaded and processed via the Python FastAPI backend.
            </p>
          </div>
        </div>
      )}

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

      {/* TAB 3: Model Training & Fine-Tuning */}
      {tab === 'training' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 gb-panel rounded-xl p-4 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-[#EAF6FF]">Training job configuration</h2>
            <label className="block space-y-1">
              <span className="text-[#B9DEFF]/80">Candidate model</span>
              <select
                value={trainCfg.modelType}
                onChange={(e) => setTrainCfg((c) => ({ ...c, modelType: e.target.value as TrainingConfiguration['modelType'] }))}
                className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
              >
                <option value="logistic_regression">Logistic Regression</option>
                <option value="random_forest">Random Forest</option>
                <option value="xgboost">XGBoost</option>
                <option value="agni_fusion">AGNI-Fusion (Custom Hybrid)</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              {(trainCfg.modelType === 'random_forest' || trainCfg.modelType === 'xgboost' || trainCfg.modelType === 'agni_fusion') && (
                <>
                  <label className="space-y-1">
                    <span className="text-[#B9DEFF]/80">Estimators</span>
                    <input type="number" value={trainCfg.hyperparameters.nEstimators ?? 200} onChange={(e) => setTrainCfg((c) => ({ ...c, hyperparameters: { ...c.hyperparameters, nEstimators: Number(e.target.value) } }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#B9DEFF]/80">Max depth</span>
                    <input type="number" value={trainCfg.hyperparameters.maxDepth ?? 6} onChange={(e) => setTrainCfg((c) => ({ ...c, hyperparameters: { ...c.hyperparameters, maxDepth: Number(e.target.value) } }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                  </label>
                </>
              )}
              {(trainCfg.modelType === 'xgboost' || trainCfg.modelType === 'agni_fusion') && (
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Learning rate</span>
                  <input type="number" step={0.01} value={trainCfg.hyperparameters.learningRate ?? 0.05} onChange={(e) => setTrainCfg((c) => ({ ...c, hyperparameters: { ...c.hyperparameters, learningRate: Number(e.target.value) } }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                </label>
              )}
              {trainCfg.modelType === 'logistic_regression' && (
                <label className="space-y-1">
                  <span className="text-[#B9DEFF]/80">Regularisation (C)</span>
                  <input type="number" step={0.1} value={trainCfg.hyperparameters.regularization ?? 1} onChange={(e) => setTrainCfg((c) => ({ ...c, hyperparameters: { ...c.hyperparameters, regularization: Number(e.target.value) } }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
                </label>
              )}
              <label className="space-y-1">
                <span className="text-[#B9DEFF]/80">Validation method</span>
                <select value={trainCfg.validationMethod} onChange={(e) => setTrainCfg((c) => ({ ...c, validationMethod: e.target.value as TrainingConfiguration['validationMethod'] }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]">
                  <option value="temporal_split">Temporal validation</option>
                  <option value="group_kfold">Group K-fold</option>
                  <option value="stratified_kfold">Stratified K-fold</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#B9DEFF]/80">Random seed</span>
                <input type="number" value={trainCfg.randomSeed} onChange={(e) => setTrainCfg((c) => ({ ...c, randomSeed: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]" />
              </label>
            </div>

            <button
              type="button"
              disabled={!backendReady}
              className="gb-btn-primary w-full py-2 rounded-lg text-xs font-medium"
            >
              {backendReady ? 'Start training job' : 'Start training (Python FastAPI backend required)'}
            </button>
          </div>

          <div className="lg:col-span-6 gb-panel rounded-xl p-6 flex flex-col items-center justify-center text-center gap-2.5">
            <Cpu className="w-8 h-8 text-[#5BAFF9]/70" />
            <h3 className="text-sm font-semibold text-[#EAF6FF]">Real training runs on Python FastAPI only</h3>
            <p className="text-xs text-[#B9DEFF]/75 max-w-md leading-relaxed">
              No fake training progress bars are simulated in the browser. Connect to `http://127.0.0.1:8000` in Settings to dispatch `POST /api/ml/train`, stream job logs, and populate the model registry.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: Model Testing & Performance Evaluation */}
      {tab === 'evaluation' && (
        <section className="gb-panel rounded-xl p-10 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-[#5BAFF9]/70 mx-auto" />
          <h2 className="text-base font-semibold text-[#EAF6FF]">Awaiting trained model and evaluation results</h2>
          <p className="text-xs text-[#B9DEFF]/75 max-w-xl mx-auto leading-relaxed">
            Accuracy, Precision, Recall, F1-score, ROC-AUC, PR-AUC, Brier score, Log loss, arrival time error, burned area error, and Intersection over Union (IoU) are never fabricated. They will populate directly from `POST /api/ml/evaluate` once models are trained on official datasets.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-2xl mx-auto pt-3 text-[11px] font-mono text-[#B9DEFF]/60">
            {['ROC-AUC: —', 'PR-AUC: —', 'Brier Score: —', 'Spatial IoU: —', 'F1-Score: —', 'Log Loss: —', 'Arrival Err: —', 'Latency: —'].map((m) => (
              <div key={m} className="py-2 px-3 rounded bg-[#071734]/65 border border-[#5BAFF9]/15">{m}</div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 5: Custom Hybrid Model Architecture — AGNI-FUSION */}
      {tab === 'fusion' && (
        <section className="gb-panel rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#EAF6FF]">AGNI-FUSION · Proposed Hybrid Architecture</h2>
              <p className="text-xs text-[#B9DEFF]/80">
                Conceptual dual-branch fusion combining empirical ML prediction with physics-based propagation. Status: Proposed architecture (unvalidated, no hardcoded fusion weights).
              </p>
            </div>
            <span className="text-[11px] font-mono text-[#F5C451]">Proposed · Backend pending</span>
          </div>

          <div className="overflow-x-auto pb-2">
            <svg viewBox="0 0 920 280" className="w-full min-w-[700px] h-auto" role="img" aria-label="AGNI-Fusion data flow architecture">
              <defs>
                <marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 Z" fill="#5BAFF9" />
                </marker>
              </defs>
              {/* Arrows */}
              <g stroke="#5BAFF9" strokeOpacity="0.65" strokeWidth="1.6" fill="none" markerEnd="url(#arr)">
                <line x1="150" y1="140" x2="188" y2="140" />
                <path d="M330 120 L375 74" />
                <path d="M330 160 L375 206" />
                <path d="M545 74 L590 120" />
                <path d="M545 206 L590 160" />
                <line x1="735" y1="140" x2="770" y2="140" />
              </g>
              {/* Nodes */}
              {[
                { x: 10, y: 104, w: 140, h: 72, title: 'Official Datasets', sub: 'Terrain · Veg · Weather' },
                { x: 192, y: 104, w: 140, h: 72, title: 'Cleaning & Features', sub: 'Slope · Wind · Moisture' },
                { x: 378, y: 34, w: 168, h: 76, title: 'ML Prediction Branch', sub: 'Calibrated Ignition Risk', accent: '#5BAFF9' },
                { x: 378, y: 170, w: 168, h: 76, title: 'Physics Sim Branch', sub: 'Dynamic Spread Mechanics', accent: '#46D9DE' },
                { x: 594, y: 104, w: 142, h: 72, title: 'Alignment & Fusion', sub: 'Compatible horizon weights' },
                { x: 774, y: 50, w: 136, h: 58, title: 'Risk Forecast', sub: 'Uncertainty maps' },
                { x: 774, y: 120, w: 136, h: 58, title: 'Optimisation', sub: 'Resource solver' },
                { x: 774, y: 190, w: 136, h: 58, title: 'Multi-Agent Coord', sub: 'A* dispatch plans' },
              ].map((n) => (
                <g key={n.title}>
                  <rect
                    x={n.x}
                    y={n.y}
                    width={n.w}
                    height={n.h}
                    rx="10"
                    fill="#071734"
                    stroke={n.accent ?? 'rgba(91,175,249,0.4)'}
                    strokeWidth="1.4"
                  />
                  <text x={n.x + n.w / 2} y={n.y + n.h / 2 - 4} textAnchor="middle" fill="#EAF6FF" fontSize="11.5" fontWeight="600" fontFamily="Manrope, sans-serif">
                    {n.title}
                  </text>
                  <text x={n.x + n.w / 2} y={n.y + n.h / 2 + 13} textAnchor="middle" fill="#B9DEFF" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                    {n.sub}
                  </text>
                </g>
              ))}
              {/* Right vertical connectors */}
              <g stroke="#5BAFF9" strokeOpacity="0.4" strokeWidth="1.2">
                <line x1="842" y1="108" x2="842" y2="120" />
                <line x1="842" y1="178" x2="842" y2="190" />
              </g>
            </svg>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2">
            <div className="p-3 rounded-lg bg-[#071734]/60 border border-[#5BAFF9]/15">
              <div className="font-semibold text-[#EAF6FF] mb-1">Horizon alignment</div>
              <p className="text-[#B9DEFF]/75 leading-snug">ML and physics predictions must target identical spatial cells and forecast horizons (+10/+30/+60/+120 min) prior to fusion.</p>
            </div>
            <div className="p-3 rounded-lg bg-[#071734]/60 border border-[#5BAFF9]/15">
              <div className="font-semibold text-[#EAF6FF] mb-1">No hardcoded weights</div>
              <p className="text-[#B9DEFF]/75 leading-snug">Blending coefficients will be learned and cross-validated server-side via the FastAPI backend rather than fixed in the frontend.</p>
            </div>
            <div className="p-3 rounded-lg bg-[#071734]/60 border border-[#5BAFF9]/15">
              <div className="font-semibold text-[#EAF6FF] mb-1">Complementary strengths</div>
              <p className="text-[#B9DEFF]/75 leading-snug">ML captures empirical ignition patterns while the physics engine enforces mass/energy continuity under sudden wind shifts.</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

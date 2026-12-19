import type { SyntheticScenarioRecord } from '../../types/domain';
import { SeededRNG } from '../../utils/rng';
import { clamp } from '../../utils/math';

export type ScenarioPresetId =
  | 'normal'
  | 'dry_forest'
  | 'strong_winds'
  | 'wind_reversal'
  | 'multiple_ignitions'
  | 'resource_shortage'
  | 'extreme_weather'
  | 'mixed_terrain';

export interface SyntheticGeneratorParams {
  count: number;
  seed: number;
  preset: ScenarioPresetId;
  tempMinC: number;
  tempMaxC: number;
  humidityMinPct: number;
  humidityMaxPct: number;
  windMinKmh: number;
  windMaxKmh: number;
  windDirVariationDeg: number;
  vegDensityMin: number;
  vegDensityMax: number;
  fuelMoistureMin: number;
  fuelMoistureMax: number;
  terrainRoughness: number;
  initialFireCount: number;
  availableAgents: number;
  agentFailureProb: number;
}

export const SCENARIO_PRESETS: Record<
  ScenarioPresetId,
  { label: string; description: string; defaults: Partial<SyntheticGeneratorParams> }
> = {
  normal: {
    label: 'Normal conditions',
    description: 'Moderate highland afternoon temperature, steady light breeze, standard fleet.',
    defaults: { tempMinC: 22, tempMaxC: 29, humidityMinPct: 42, humidityMaxPct: 62, windMinKmh: 8, windMaxKmh: 20, windDirVariationDeg: 35, fuelMoistureMin: 0.28, fuelMoistureMax: 0.45, initialFireCount: 2, availableAgents: 6, agentFailureProb: 0.05 },
  },
  dry_forest: {
    label: 'Dry forest',
    description: 'Prolonged dry spell reducing fuel moisture and relative humidity across ridges.',
    defaults: { tempMinC: 30, tempMaxC: 38, humidityMinPct: 16, humidityMaxPct: 30, windMinKmh: 12, windMaxKmh: 26, windDirVariationDeg: 40, fuelMoistureMin: 0.08, fuelMoistureMax: 0.2, initialFireCount: 2, availableAgents: 6, agentFailureProb: 0.08 },
  },
  strong_winds: {
    label: 'Strong winds',
    description: 'High-velocity gust corridors driving rapid directional head-fire propagation.',
    defaults: { tempMinC: 26, tempMaxC: 34, humidityMinPct: 24, humidityMaxPct: 40, windMinKmh: 34, windMaxKmh: 58, windDirVariationDeg: 25, fuelMoistureMin: 0.14, fuelMoistureMax: 0.28, initialFireCount: 2, availableAgents: 6, agentFailureProb: 0.1 },
  },
  wind_reversal: {
    label: 'Wind reversal',
    description: 'Highly variable bearing shifts turning wide flanks into new head fires.',
    defaults: { tempMinC: 27, tempMaxC: 35, humidityMinPct: 22, humidityMaxPct: 38, windMinKmh: 18, windMaxKmh: 42, windDirVariationDeg: 180, fuelMoistureMin: 0.15, fuelMoistureMax: 0.3, initialFireCount: 3, availableAgents: 6, agentFailureProb: 0.1 },
  },
  multiple_ignitions: {
    label: 'Multiple ignition points',
    description: 'Simultaneous scattered ignitions stressing multi-agent allocation.',
    defaults: { tempMinC: 28, tempMaxC: 36, humidityMinPct: 20, humidityMaxPct: 36, windMinKmh: 16, windMaxKmh: 32, windDirVariationDeg: 60, fuelMoistureMin: 0.14, fuelMoistureMax: 0.26, initialFireCount: 5, availableAgents: 6, agentFailureProb: 0.1 },
  },
  resource_shortage: {
    label: 'Resource shortage',
    description: 'Constrained firefighting fleet with elevated mechanical unavailability.',
    defaults: { tempMinC: 28, tempMaxC: 35, humidityMinPct: 22, humidityMaxPct: 36, windMinKmh: 18, windMaxKmh: 34, windDirVariationDeg: 50, fuelMoistureMin: 0.14, fuelMoistureMax: 0.26, initialFireCount: 3, availableAgents: 3, agentFailureProb: 0.28 },
  },
  extreme_weather: {
    label: 'Extreme weather',
    description: 'Compound heat, low humidity, dry fuels, and intense wind gusts.',
    defaults: { tempMinC: 35, tempMaxC: 44, humidityMinPct: 10, humidityMaxPct: 20, windMinKmh: 40, windMaxKmh: 68, windDirVariationDeg: 110, fuelMoistureMin: 0.06, fuelMoistureMax: 0.14, initialFireCount: 4, availableAgents: 5, agentFailureProb: 0.18 },
  },
  mixed_terrain: {
    label: 'Mixed terrain',
    description: 'Broad elevation roughness sweep testing ground accessibility and slope penalties.',
    defaults: { tempMinC: 24, tempMaxC: 35, humidityMinPct: 24, humidityMaxPct: 50, windMinKmh: 10, windMaxKmh: 38, windDirVariationDeg: 90, terrainRoughness: 0.85, fuelMoistureMin: 0.16, fuelMoistureMax: 0.36, initialFireCount: 3, availableAgents: 6, agentFailureProb: 0.1 },
  },
};

export function generateSyntheticScenarios(
  params: SyntheticGeneratorParams,
): SyntheticScenarioRecord[] {
  const rng = new SeededRNG(params.seed);
  const count = clamp(Math.round(params.count), 1, 250);
  const records: SyntheticScenarioRecord[] = [];

  for (let i = 0; i < count; i++) {
    const scenarioSeed = params.seed + i * 977;
    const baseDir = rng.range(0, 360);
    const windFromDeg =
      ((baseDir + rng.range(-params.windDirVariationDeg / 2, params.windDirVariationDeg / 2)) % 360 +
        360) %
      360;

    records.push({
      scenarioId: `SYN-${String(i + 1).padStart(3, '0')}-${scenarioSeed % 10000}`,
      seed: scenarioSeed,
      preset: params.preset,
      temperatureC: Number(rng.range(params.tempMinC, Math.max(params.tempMinC, params.tempMaxC)).toFixed(1)),
      humidityPct: Number(rng.range(params.humidityMinPct, Math.max(params.humidityMinPct, params.humidityMaxPct)).toFixed(1)),
      windSpeedKmh: Number(rng.range(params.windMinKmh, Math.max(params.windMinKmh, params.windMaxKmh)).toFixed(1)),
      windFromDeg: Math.round(windFromDeg),
      vegetationDensity: Number(rng.range(params.vegDensityMin, Math.max(params.vegDensityMin, params.vegDensityMax)).toFixed(2)),
      fuelMoisture: Number(rng.range(params.fuelMoistureMin, Math.max(params.fuelMoistureMin, params.fuelMoistureMax)).toFixed(3)),
      terrainRoughness: Number(clamp(params.terrainRoughness + rng.range(-0.15, 0.15), 0.1, 1).toFixed(2)),
      initialFireCount: Math.max(1, params.initialFireCount + rng.int(-1, 1)),
      availableAgents: clamp(params.availableAgents + rng.int(-1, 1), 1, 12),
      agentFailureProb: Number(clamp(params.agentFailureProb + rng.range(-0.04, 0.04), 0, 0.6).toFixed(2)),
      isGroundTruth: false,
      labelType: 'synthetic_input_scenario',
    });
  }

  return records;
}

export function scenariosToCsv(records: SyntheticScenarioRecord[]): string {
  const headers = [
    'scenarioId',
    'seed',
    'preset',
    'temperatureC',
    'humidityPct',
    'windSpeedKmh',
    'windFromDeg',
    'vegetationDensity',
    'fuelMoisture',
    'terrainRoughness',
    'initialFireCount',
    'availableAgents',
    'agentFailureProb',
    'isGroundTruth',
    'labelType',
  ];
  const lines = [headers.join(',')];
  for (const r of records) {
    lines.push(headers.map((h) => String(r[h as keyof SyntheticScenarioRecord])).join(','));
  }
  return lines.join('\n');
}

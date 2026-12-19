import type { ResourceConfig, ScenarioEvent, StrategyId, VegetationType, WeatherState } from '../types/domain';

export const GRID_SIZE = 64 as const;
export const TOTAL_CELLS = 4096 as const;
export const CELL_SIZE_M = 100 as const;
export const DIAGONAL_CELL_M = Math.SQRT2 * CELL_SIZE_M; // ~141.421 m
export const CELL_AREA_HA = 1 as const;
export const GRID_SPAN_KM = 6.4 as const;
export const GRID_AREA_KM2 = 40.96 as const;
export const STEP_MINUTES = 10 as const;

export const APP_VERSION = '0.9.0-prototype';
export const DEFAULT_BACKEND_URL = 'http://127.0.0.1:8000';
export const DEMO_ENGINE_LABEL = 'Synthetic demonstration — unvalidated simulation';

/** Exact Glacier Blue foundation palette from reference image */
export const GLACIER_PALETTE = {
  midnightNavy: '#0A1F44',
  deepOcean: '#0D3E7C',
  electricBlue: '#1579E6',
  glacierBlue: '#5BAFF9',
  iceBlue: '#B9DEFF',
  frostWhite: '#EAF6FF',
} as const;

/** Semantic environmental colors reserved exclusively for simulation & status indicators */
export const ENV_COLORS = {
  healthyVeg: '#20B486',
  wetVeg: '#15866A',
  dryVeg: '#BEAD48',
  warning: '#F5C451',
  highRisk: '#FF923F',
  activeFire: '#FF503D',
  criticalFire: '#E92F42',
  burnedTerrain: '#303845',
  suppressedRegion: '#46D9DE',
  agent: '#5BAFF9',
  rocky: '#4F5D73',
  water: '#0F4C81',
  grassland: '#54A86B',
  sparseForest: '#2D8A6E',
} as const;

export const VEGETATION_META: Record<
  VegetationType,
  {
    label: string;
    burnable: boolean;
    baseFuel: number;
    moistureBias: number;
    flammability: number;
    color: string;
  }
> = {
  dense_forest: {
    label: 'Dense Forest',
    burnable: true,
    baseFuel: 88,
    moistureBias: 0.04,
    flammability: 0.92,
    color: ENV_COLORS.wetVeg,
  },
  sparse_forest: {
    label: 'Sparse Forest',
    burnable: true,
    baseFuel: 62,
    moistureBias: -0.01,
    flammability: 0.85,
    color: ENV_COLORS.healthyVeg,
  },
  grassland: {
    label: 'Grassland',
    burnable: true,
    baseFuel: 42,
    moistureBias: -0.06,
    flammability: 1.08,
    color: ENV_COLORS.grassland,
  },
  dry_vegetation: {
    label: 'Dry Scrub',
    burnable: true,
    baseFuel: 56,
    moistureBias: -0.14,
    flammability: 1.28,
    color: ENV_COLORS.dryVeg,
  },
  rocky: {
    label: 'Rocky Outcrop',
    burnable: false,
    baseFuel: 0,
    moistureBias: 0,
    flammability: 0,
    color: ENV_COLORS.rocky,
  },
  water: {
    label: 'Water Body',
    burnable: false,
    baseFuel: 0,
    moistureBias: 0.5,
    flammability: 0,
    color: ENV_COLORS.water,
  },
};

export const STRATEGY_META: Record<StrategyId, { label: string; shortLabel: string; description: string }> = {
  no_intervention: {
    label: 'No Intervention',
    shortLabel: 'A · None',
    description: 'Baseline natural spread with firefighting units held on standby.',
  },
  baseline_nearest: {
    label: 'Baseline Nearest Unit',
    shortLabel: 'B · Nearest',
    description: 'Dispatches the nearest eligible available unit to the nearest burning cell.',
  },
  agni_predictive: {
    label:'AGNI Predictive Allocation', shortLabel:'D / AGNI ML',
    description:'Trained next-step threat scores, reachable fire fronts and dispatch costs. Requires Python ML.',
  },
  predictive_optimised: {
    label: 'Predictive Optimised',
    shortLabel: 'C · Optimised',
    description: 'Scores units against predicted spread risk, flank priority, slope, capacity, and travel time with coordinated target deconfliction.',
  },
};

/** Synthetic example resource definitions — replaceable via official organiser datasets */
export const DEFAULT_RESOURCE_CONFIGS: ResourceConfig[] = [
  {
    id: 'cfg-ground',
    type: 'ground_crew',
    label: 'Ground Crew',
    shortCode: 'GC',
    speedCellsPerStep: 3,
    maxCapacity: 14,
    consumptionPerStep: 1.2,
    suppressionPower: 0.42,
    suppressionRadiusCells: 1,
    cooldownSteps: 2,
    canCrossWater: false,
    canTraverseSteepSlope: true,
    maxAccessibleSlopeDeg: 42,
    refillRatePerStep: 4,
  },
  {
    id: 'cfg-engine',
    type: 'fire_engine',
    label: 'Fire Engine',
    shortCode: 'FE',
    speedCellsPerStep: 5,
    maxCapacity: 24,
    consumptionPerStep: 2.0,
    suppressionPower: 0.62,
    suppressionRadiusCells: 1,
    cooldownSteps: 2,
    canCrossWater: false,
    canTraverseSteepSlope: false,
    maxAccessibleSlopeDeg: 26,
    refillRatePerStep: 6,
  },
  {
    id: 'cfg-tanker',
    type: 'water_tanker',
    label: 'Water Tanker',
    shortCode: 'WT',
    speedCellsPerStep: 4,
    maxCapacity: 40,
    consumptionPerStep: 2.5,
    suppressionPower: 0.68,
    suppressionRadiusCells: 2,
    cooldownSteps: 3,
    canCrossWater: false,
    canTraverseSteepSlope: false,
    maxAccessibleSlopeDeg: 22,
    refillRatePerStep: 8,
  },
  {
    id: 'cfg-aerial',
    type: 'aerial_unit',
    label: 'Aerial Unit',
    shortCode: 'AU',
    speedCellsPerStep: 11,
    maxCapacity: 28,
    consumptionPerStep: 3.5,
    suppressionPower: 0.82,
    suppressionRadiusCells: 2,
    cooldownSteps: 4,
    canCrossWater: true,
    canTraverseSteepSlope: true,
    maxAccessibleSlopeDeg: 89,
    refillRatePerStep: 7,
  },
];

export const DEFAULT_AGENT_SPAWNS = [
  { configId: 'cfg-ground', id: 'AG-01', name: 'Shola Ground 1', position: { row: 14, col: 14 } },
  { configId: 'cfg-ground', id: 'AG-02', name: 'Ridge Ground 2', position: { row: 48, col: 20 } },
  { configId: 'cfg-engine', id: 'AG-03', name: 'Engine Alpha', position: { row: 12, col: 44 } },
  { configId: 'cfg-engine', id: 'AG-04', name: 'Engine Bravo', position: { row: 50, col: 48 } },
  { configId: 'cfg-tanker', id: 'AG-05', name: 'Tanker Summit', position: { row: 34, col: 10 } },
  { configId: 'cfg-aerial', id: 'AG-06', name: 'Heli-Attack 1', position: { row: 8, col: 28 } },
];

export const DEFAULT_WEATHER: WeatherState = {
  temperatureC: 31,
  humidityPct: 28,
  windSpeedKmh: 24,
  windFromDeg: 225, // FROM South-West (blowing TOWARDS North-East)
  fuelMoisture: 0.22,
  missingMeasurements: false,
  lastUpdatedMin: 0,
};

export const DEFAULT_IGNITIONS = [
  { row: 37, col: 24 },
  { row: 38, col: 25 },
  { row: 36, col: 25 },
];

export const DEFAULT_SCENARIO_EVENTS: ScenarioEvent[] = [
  {
    id: 'evt-wind-shift',
    type: 'wind_reversal',
    label: 'Scheduled Wind Shift',
    description: 'Sudden 140° wind bearing shift creating flank-to-head fire transition.',
    triggerAtMin: 60,
    enabled: false,
    triggered: false,
    params: { newWindFromDeg: 315, newWindSpeedKmh: 34 },
  },
  {
    id: 'evt-secondary-ignition',
    type: 'secondary_ignition',
    label: 'Spot Fire Ignition',
    description: 'Secondary ember ignition detected northeast of the primary perimeter.',
    triggerAtMin: 40,
    enabled: false,
    triggered: false,
    params: { row: 24, col: 42 },
  },
  {
    id: 'evt-unit-failure',
    type: 'agent_failure',
    label: 'Unit Mechanical Fault',
    description: 'Engine Alpha temporarily goes offline for inspection.',
    triggerAtMin: 50,
    enabled: false,
    triggered: false,
    params: { agentId: 'AG-03' },
  },
];

export const SIMULATION_ASSUMPTIONS = [
  'Synthetic demonstration grid inspired by highland forest topography (not a real survey of Ooty or the Nilgiris).',
  'Grid resolution fixed at 64 × 64 cells (100 m edge, 1 ha/cell, 40.96 km² total).',
  'Each discrete simulation tick represents exactly 10 virtual minutes using synchronous current/next state buffers.',
  'Temporary local spread heuristic combines wind alignment, slope factor, fuel load, and moisture; it is NOT a calibrated Rothermel physics implementation.',
  'Firefighting agent definitions, capacities, speeds, and cooldowns are provisional synthetic defaults pending official organiser specifications.',
  'Wind direction uses the meteorological FROM convention (e.g., 225° = FROM SW, blowing TOWARDS NE).',
];

export const SIMULATION_LIMITATIONS = [
  'Unvalidated research and hackathon prototype — not suitable for real-world emergency dispatch or safety decisions.',
  'No real atmospheric boundary layer modeling, spotting distance physics, or canopy-to-crown fire transition.',
  'Machine learning training, evaluation metrics, and hybrid AGNI-Fusion weights remain unavailable until supplied by the Python FastAPI backend.',
];

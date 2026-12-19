/**
 * AGNI — Shared Types & Data Contracts
 *
 * Coordinate Conventions:
 * - Grid size: exactly 64 × 64 (4,096 cells total).
 * - Internal indexing: zero-based (row 0..63 north-to-south, col 0..63 west-to-east).
 * - Cell index formula: index = row * 64 + col.
 * - Spatial resolution: 100 m per cell edge (1 hectare per cell; 6.4 km × 6.4 km = 40.96 km²).
 * - Orientation: North is -row (row 0 = northernmost edge), East is +col (col 63 = easternmost edge).
 *
 * Units:
 * - Temperature: degrees Celsius (°C) internally (UI may display °F).
 * - Relative Humidity: percentage (0..100 %).
 * - Fuel Moisture: fraction (0..1, displayed as %).
 * - Wind Speed: km/h internally (UI may display m/s).
 * - Wind Direction: meteorological FROM convention in degrees [0, 360), where 0° = North (blowing FROM north TOWARDS south).
 * - Elevation: metres (m) above sea level (synthetic range inspired by highland terrain).
 * - Slope: degrees [0, 90).
 * - Aspect: compass bearing in degrees [0, 360) the slope faces downslope.
 * - Simulation Time: virtual minutes; 1 simulation step = exactly 10 virtual minutes.
 * - Distance: metres (m) for cell/edge math, kilometres (km) for route summaries.
 * - Probabilities & risk scores: dimensionless [0, 1].
 * - Missing values: represented strictly as `null` (never fabricated as 0).
 */

export type PageId =
  | 'mission-control'
  | 'live-simulation'
  | 'predictive-intelligence'
  | 'resource-management'
  | 'strategy-comparison'
  | 'data-intelligence'
  | 'ai-research-lab'
  | 'reports-history'
  | 'settings';

export type EngineMode = 'demo' | 'backend';

export type BackendStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type VegetationType =
  | 'dense_forest'
  | 'sparse_forest'
  | 'grassland'
  | 'dry_vegetation'
  | 'rocky'
  | 'water';

export type FireState =
  | 'unburned'
  | 'burning'
  | 'burned'
  | 'suppressed'
  | 'non_burnable';

export type SuppressionState =
  | 'none'
  | 'active'
  | 'contained'
  | 'retardant';

export type AgentType =
  | 'ground_crew'
  | 'fire_engine'
  | 'water_tanker'
  | 'aerial_unit';

export type AgentState =
  | 'available'
  | 'assigned'
  | 'moving'
  | 'suppressing'
  | 'cooldown'
  | 'returning'
  | 'refilling'
  | 'unavailable';

export type StrategyId =
  | 'no_intervention'
  | 'baseline_nearest'
  | 'predictive_optimised'
  | 'agni_predictive';

export type AblationVariant =
  | 'baseline_allocation'
  | 'prediction_only'
  | 'prediction_coordinated'
  | 'full_dynamic_replanning';

export type MapLayerKey =
  | 'terrain'
  | 'elevation'
  | 'slope'
  | 'vegetation'
  | 'fuel'
  | 'moisture'
  | 'fire'
  | 'risk'
  | 'predicted_spread'
  | 'arrival_time'
  | 'agents'
  | 'routes'
  | 'containment';

export interface Coordinates {
  row: number; // 0..63
  col: number; // 0..63
}

export interface GridCell {
  id: string; // e.g., "R12-C34"
  row: number;
  col: number;
  elevationM: number;
  slopeDeg: number;
  aspectDeg: number;
  vegetationType: VegetationType;
  vegetationDensity: number; // 0..1
  fuelLoad: number; // tonnes/ha equivalent (0..100)
  remainingFuel: number; // tonnes/ha equivalent (0..100)
  fuelMoisture: number | null; // 0..1, null if measurement missing
  temperatureC: number | null; // °C, null if measurement missing
  humidityPct: number | null; // 0..100, null if measurement missing
  windSpeedKmh: number | null; // km/h, null if measurement missing
  windFromDeg: number | null; // degrees [0,360), null if measurement missing
  fireState: FireState;
  fireIntensity: number; // 0..1
  burnDurationMin: number; // cumulative burning minutes
  backgroundRisk?: number;
  ignitionRisk: number; // 0..1
  predictedArrivalMin: number | null; // virtual minutes from current step, null if unreached/N/A
  accessibility: number; // 0..1 (0 = impassable terrain like water)
  blockedByEvent: boolean;
  suppressionState: SuppressionState;
  suppressionStrength: number; // 0..1 residual suppression damping
  ignitedAtMin: number | null;
  suppressedAtMin: number | null;
}

export interface WeatherState {
  temperatureC: number;
  humidityPct: number;
  windSpeedKmh: number;
  windFromDeg: number; // Meteorological FROM direction [0,360)
  fuelMoisture: number; // Base moisture 0..1
  missingMeasurements: boolean; // For Hour-12 surprise event simulation
  lastUpdatedMin: number;
}

export interface Terrain {
  id: string;
  name: string;
  seed: number;
  rows: number;
  cols: number;
  cellSizeM: number;
  isSynthetic: boolean;
  elevationMinM: number;
  elevationMaxM: number;
  waterCells: number;
  rockyCells: number;
  burnableCells: number;
}

export interface ResourceConfig {
  id: string;
  type: AgentType;
  label: string;
  shortCode: string;
  speedCellsPerStep: number; // cells per 10 virtual minutes (e.g., 3 = 300m/10min = 1.8 km/h rough terrain)
  maxCapacity: number; // water/retardant units
  consumptionPerStep: number;
  suppressionPower: number; // 0..1 effectiveness per step
  suppressionRadiusCells: number;
  cooldownSteps: number; // steps required before re-dispatch
  canCrossWater: boolean;
  canTraverseSteepSlope: boolean; // > 28 deg
  maxAccessibleSlopeDeg: number;
  refillRatePerStep: number;
}

export interface AgentTask {
  type: 'suppress' | 'intercept' | 'refill' | 'standby';
  targetCell: Coordinates | null;
  assignedAtMin: number;
  priority: number; // 0..1
  estimatedArrivalMin: number | null;
}

export interface Agent {
  id: string;
  name: string;
  type: AgentType;
  shortCode: string;
  position: Coordinates;
  basePosition: Coordinates;
  targetPosition: Coordinates | null;
  route: Coordinates[];
  state: AgentState;
  speedCellsPerStep: number;
  maxCapacity: number;
  remainingCapacity: number;
  consumptionPerStep: number;
  suppressionPower: number;
  suppressionRadiusCells: number;
  cooldownSteps: number;
  remainingCooldownSteps: number;
  assignedPriority: number; // 0..1
  travelDistanceM: number;
  estimatedArrivalMin: number | null;
  currentTask: AgentTask | null;
  canCrossWater: boolean;
  maxAccessibleSlopeDeg: number;
  available: boolean;
  stepsActive: number;
  cellsSuppressed: number;
  resourcesConsumed: number;
  constraintViolations: number;
}

export interface AgentDecision {
  id: string;
  timestampMin: number;
  agentId: string;
  agentName: string;
  targetCell: Coordinates;
  strategy: StrategyId;
  predictedRisk: number;
  estimatedTravelMin: number;
  estimatedDistanceM: number;
  remainingCapacity: number;
  constraints: string[];
  reason: string;
  alternativeConsidered: string | null;
  allocation?: {front:number;score:number;expectedHa:number;probability:number|null;cost:number;mlUsed:boolean;model:string|null};
}

export type ScenarioEventType =
  | 'wind_reversal'
  | 'wind_speed_increase'
  | 'temperature_increase'
  | 'humidity_decrease'
  | 'secondary_ignition'
  | 'multiple_ignitions'
  | 'resource_depletion'
  | 'agent_failure'
  | 'agent_restoration'
  | 'movement_restriction'
  | 'blocked_terrain'
  | 'missing_measurements';

export interface ScenarioEvent {
  id: string;
  type: ScenarioEventType;
  label: string;
  description: string;
  triggerAtMin: number;
  enabled: boolean;
  triggered: boolean;
  params: Record<string, number | string | boolean | Coordinates[]>;
}

export interface SimulationEvent {
  id: string;
  step: number;
  timestampMin: number;
  category: 'fire' | 'weather' | 'agent' | 'system' | 'scenario' | 'alert';
  severity: 'info' | 'warning' | 'critical';
  message: string;
  coordinates?: Coordinates;
}

export interface SimulationMetrics {
  step: number;
  elapsedMin: number;
  activeFireCells: number;
  criticalFireCells: number;
  burnedCells: number;
  burnedAreaHa: number;
  suppressedCells: number;
  affectedCells: number;
  affectedAreaHa: number;
  unburnedBurnableCells: number;
  unaffectedBurnableAreaHa: number;
  totalBurnableCells: number;
  availableUnits: number;
  assignedUnits: number;
  movingUnits: number;
  suppressingUnits: number;
  cooldownUnits: number;
  unavailableUnits: number;
  totalCapacityRemaining: number;
  deployableCapacity?: number;
  failedCapacity?: number;
  cooldownCapacity?: number;
  adjacentExposure?: number;
  backgroundHigh?: number;
  totalMaxCapacity: number;
  resourcesConsumed: number;
  totalTravelDistanceKm: number;
  agentUtilisationPct: number;
  meanFireIntensity: number;
  highRiskCells: number;
  containmentTimeMin: number | null;
  containmentOutcome: 'ongoing' | 'contained' | 'exhausted_fuel' | 'no_fire';
  constraintViolations: number;
}

export interface SimulationSnapshot {
  step: number;
  elapsedMin: number;
  metrics: SimulationMetrics;
  weather: WeatherState;
  burningIntensity?: number[];
  burningIndices: number[];
  burnedIndices: number[];
  suppressedIndices: number[];
  agents: Array<{
    id: string;
    row: number;
    col: number;
    state: AgentState;
    remainingCapacity: number;
    remainingCooldownSteps: number;
    targetRow: number | null;
    targetCol: number | null;
  }>;
}

export interface SimulationConfig {
  id: string;
  name: string;
  seed: number;
  gridSize: 64;
  cellSizeM: 100;
  stepMinutes: 10;
  strategy: StrategyId;
  ablationVariant: AblationVariant;
  initialWeather: WeatherState;
  initialIgnitions: Coordinates[];
  resourceConfigs: ResourceConfig[];
  agentSpawns: Array<{ configId: string; id: string; name: string; position: Coordinates }>;
  scenarioEvents: ScenarioEvent[];
  maxSteps: number;
  movementRestricted: boolean;
  isSynthetic: boolean;
  datasetSourceLabel: string;
}

export interface SimulationState {
  dispatch?: {model:string|null;modelId?:string;mlUsed:boolean;batchMs:number|null;inferenceMs:number|null;allocationMs:number;totalMs:number;fronts:number;covered:number;decisions:AgentDecision[]};
  shift?: { failed: string; adaptive: boolean; origins: Coordinates[]; spots?: Coordinates[]; spot: Coordinates };
  simulationId: string;
  scenarioId: string;
  config: SimulationConfig;
  terrain: Terrain;
  cells: GridCell[];
  weather: WeatherState;
  agents: Agent[];
  decisions: AgentDecision[];
  events: SimulationEvent[];
  history: SimulationSnapshot[];
  metrics: SimulationMetrics;
  step: number;
  elapsedMin: number;
  isRunning: boolean;
  playbackSpeed: 0.5 | 1 | 2 | 5 | 10;
  dataSource: 'synthetic_demo' | 'official_backend';
  engineLabel: string;
  containmentReachedMin: number | null;
  hasHadFire: boolean;
}

export interface RiskZone {
  id: string;
  label: string;
  center: Coordinates;
  cellCount: number;
  meanRisk: number;
  maxRisk: number;
  classification: 'low' | 'moderate' | 'high' | 'critical';
  dominantFactor: string;
}

export interface ForecastHorizonResult {
  horizonMin: 0 | 10 | 30 | 60 | 120;
  predictedBurningIndices: number[];
  predictedBurnedIndices: number[];
  predictedAreaHa: number;
  riskMap: Float32Array;
}

export interface ArrivalTimeEntry {
  cellId: string;
  coordinates: Coordinates;
  forecastArrivalMin: number;
  riskScore: number;
  riskClass: 'low' | 'moderate' | 'high' | 'critical';
  availableResponseMin: number;
  nearestUnitId: string | null;
  nearestUnitName: string | null;
  unitEtaMin: number | null;
  timeMarginMin: number | null;
}

export interface MonteCarloResult {
  runs: number;
  horizonMin: number;
  seed: number;
  tempDeltaC: number;
  windDeltaKmh: number;
  humidityDeltaPct: number;
  burnProbabilityMap: number[]; // length 4096, frequency 0..1 across synthetic runs
  disagreementMap: number[]; // Bernoulli variance p*(1-p)*4 scaled 0..1
  areaDistribution: Array<{ bucket: string; count: number; frequencyPct: number }>;
  meanBurnedHa: number;
  stdBurnedHa: number;
  p90BurnedHa: number;
  isSyntheticFrequency: true;
  completedAt: string;
}

export interface StrategyRunSummary {
  strategy: StrategyId;
  label: string;
  finalMetrics: SimulationMetrics;
  timeSeries: Array<{
    elapsedMin: number;
    burnedAreaHa: number;
    activeFireCells: number;
    affectedAreaHa: number;
    resourcesConsumed: number;
    travelDistanceKm: number;
  }>;
}

export interface StrategyComparison {
  experimentSeed: number;
  horizonMin: number;
  baselineStrategy: StrategyId;
  optimisedStrategy: StrategyId;
  runs: Record<Exclude<StrategyId,'agni_predictive'>, StrategyRunSummary> & {agni_predictive?:StrategyRunSummary};
  improvements: {
    burnedAreaPct: number | null;
    affectedAreaPct: number | null;
    resourcesConsumedPct: number | null;
    travelDistancePct: number | null;
    containmentTimePct: number | null;
  };
}

export interface AblationResult {
  variant: AblationVariant;
  label: string;
  burnedAreaHa: number;
  affectedAreaHa: number;
  activeFireCells: number;
  resourcesConsumed: number;
  travelDistanceKm: number;
  containmentTimeMin: number | null;
}

export interface Scenario {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  isSynthetic: boolean;
  config: SimulationConfig;
}

export interface DatasetColumnStat {
  name: string;
  inferredType: 'number' | 'string' | 'boolean' | 'date' | 'mixed' | 'empty';
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  invalidCount: number;
  min?: number;
  max?: number;
  mean?: number;
  mappedField: string;
}

export interface DatasetSummary {
  id: string;
  name: string;
  category:
    | 'terrain'
    | 'vegetation'
    | 'weather'
    | 'historical_wildfires'
    | 'resources'
    | 'constraints'
    | 'environmental';
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  rowCount: number;
  columnCount: number;
  duplicateRows: number;
  columns: DatasetColumnStat[];
  previewRows: Array<Record<string, string | number | boolean | null>>;
  uploadedAt: string;
  localPreviewSupported: boolean;
  statusNote?: string;
}

export interface DatasetQuality {
  datasetId: string;
  completenessPct: number;
  duplicatePct: number;
  schemaMappedPct: number;
  issues: string[];
}

export interface TrainingConfiguration {
  modelType: 'logistic_regression' | 'random_forest' | 'xgboost' | 'agni_fusion' | 'physics' | 'all' | 'hist_gradient';
  experiment?: 'auto' | 'legacy' | 'calibrated';
  scenarios?: number;
  steps?: number;
  compareWeights?: boolean;
  thresholdPolicy?: 'f1' | 'f2' | 'precision';
  datasetId: string;
  targetVariable: string;
  selectedFeatures: string[];
  validationMethod: 'group_holdout' | 'temporal_split' | 'group_kfold' | 'stratified_kfold';
  cvFolds: number;
  randomSeed: number;
  classWeights: 'none' | 'balanced';
  searchStrategy: 'none' | 'grid' | 'random';
  hyperparameters: {
    nEstimators?: number;
    maxDepth?: number;
    learningRate?: number;
    regularization?: number;
    subsample?: number;
  };
}

export interface TrainingJob {
  jobId: string;
  modelId?: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progressPct: number;
  elapsedSec: number;
  trainingSamples: number | null;
  validationSamples: number | null;
  logs: string[];
  startedAt: string;
}

export interface ModelMetadata {
  id: string;
  name: string;
  version: string;
  modelType: TrainingConfiguration['modelType'];
  status: 'proposed' | 'trained' | 'active';
  datasetSource: string;
  createdAt: string;
  isValidated: boolean;
}

export interface ModelEvaluation {
  modelId: string;
  datasetSource: string;
  validationMethod: string;
  classification: {
    accuracy: number | null;
    precision: number | null;
    recall: number | null;
    f1: number | null;
    rocAuc: number | null;
    prAuc: number | null;
    brierScore: number | null;
    logLoss: number | null;
  };
  spatialTemporal: {
    arrivalTimeErrorMin: number | null;
    burnedAreaErrorHa: number | null;
    iou: number | null;
    spatialOverlapPct: number | null;
  };
  latencyMs: number | null;
  trainingDurationSec: number | null;
  confusionMatrix: [[number, number], [number, number]] | null;
  featureImportance: Array<{ feature: string; importance: number }> | null;
}

export interface ModelRegistry {
  activeModelId: string | null;
  models: ModelMetadata[];
  evaluations: Record<string, ModelEvaluation>;
}

export interface Report {
  id: string;
  scenarioName: string;
  createdAt: string;
  engineLabel: string;
  dataSourceStatus: 'synthetic_demo' | 'official_backend';
  datasetIdentifiers: string[];
  randomSeed: number;
  initialWeather: WeatherState;
  ignitionCoordinates: Coordinates[];
  resourceSummary: Array<{ type: string; count: number; totalCapacity: number }>;
  strategy: StrategyId;
  metrics: SimulationMetrics;
  timeSeries: Array<{
    elapsedMin: number;
    burnedAreaHa: number;
    activeFireCells: number;
    resourcesConsumed: number;
    affectedAreaHa?: number;
    travelKm?: number;
    windFrom?: number;
    speedKmh?: number;
    humidity?: number;
    tempC?: number;
  }>;
  decisionCount: number;
  sampleDecisions: AgentDecision[];
  comparison?: StrategyComparison;
  modelVersion: string | null;
  assumptions: string[];
  limitations: string[];
  configSnapshot: SimulationConfig;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: string;
  timestamp: string;
}

export interface SyntheticScenarioRecord {
  scenarioId: string;
  seed: number;
  preset: string;
  temperatureC: number;
  humidityPct: number;
  windSpeedKmh: number;
  windFromDeg: number;
  vegetationDensity: number;
  fuelMoisture: number;
  terrainRoughness: number;
  initialFireCount: number;
  availableAgents: number;
  agentFailureProb: number;
  isGroundTruth: false;
  labelType: 'synthetic_input_scenario';
}

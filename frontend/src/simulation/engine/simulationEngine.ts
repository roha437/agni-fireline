import type {
  Agent,
  ArrivalTimeEntry,
  Coordinates,
  ForecastHorizonResult,
  GridCell,
  MonteCarloResult,
  RiskZone,
  ScenarioEvent,
  SimulationConfig,
  SimulationEvent,
  SimulationMetrics,
  SimulationSnapshot,
  SimulationState,
  WeatherState,
} from '../../types/domain';
import {
  CELL_AREA_HA,
  CELL_SIZE_M,
  DEFAULT_AGENT_SPAWNS,
  DEFAULT_IGNITIONS,
  DEFAULT_RESOURCE_CONFIGS,
  DEFAULT_SCENARIO_EVENTS,
  DEFAULT_WEATHER,
  DEMO_ENGINE_LABEL,
  DIAGONAL_CELL_M,
  GRID_SIZE,
  STEP_MINUTES,
  TOTAL_CELLS,
} from '../constants';
import { generateSyntheticTerrain } from '../terrain/terrainGenerator';
import { allocateAgents } from '../agents/agentAllocator';
import { findNearestRefillCell, findPathAStar } from '../agents/pathfinding';
import { clamp, cellIndex, isValidCoord } from '../../utils/math';
import { hashRandom, SeededRNG } from '../../utils/rng';
import { windAlignment } from '../../utils/wind';

const MOORE_OFFSETS = [
  { dr: -1, dc: 0, distM: CELL_SIZE_M },
  { dr: 1, dc: 0, distM: CELL_SIZE_M },
  { dr: 0, dc: -1, distM: CELL_SIZE_M },
  { dr: 0, dc: 1, distM: CELL_SIZE_M },
  { dr: -1, dc: -1, distM: DIAGONAL_CELL_M },
  { dr: -1, dc: 1, distM: DIAGONAL_CELL_M },
  { dr: 1, dc: -1, distM: DIAGONAL_CELL_M },
  { dr: 1, dc: 1, distM: DIAGONAL_CELL_M },
];

export function createDefaultConfig(overrides?: Partial<SimulationConfig>): SimulationConfig {
  return {
    id: overrides?.id ?? 'scn-highland-default',
    name: overrides?.name ?? 'Highland Ridge Baseline',
    seed: overrides?.seed ?? 202601,
    gridSize: 64,
    cellSizeM: 100,
    stepMinutes: 10,
    strategy: overrides?.strategy ?? 'predictive_optimised',
    ablationVariant: overrides?.ablationVariant ?? 'full_dynamic_replanning',
    initialWeather: overrides?.initialWeather
      ? { ...overrides.initialWeather }
      : { ...DEFAULT_WEATHER },
    initialIgnitions: overrides?.initialIgnitions
      ? overrides.initialIgnitions.map((p) => ({ ...p }))
      : DEFAULT_IGNITIONS.map((p) => ({ ...p })),
    resourceConfigs: overrides?.resourceConfigs
      ? overrides.resourceConfigs.map((r) => ({ ...r }))
      : DEFAULT_RESOURCE_CONFIGS.map((r) => ({ ...r })),
    agentSpawns: overrides?.agentSpawns
      ? overrides.agentSpawns.map((s) => ({ ...s, position: { ...s.position } }))
      : DEFAULT_AGENT_SPAWNS.map((s) => ({ ...s, position: { ...s.position } })),
    scenarioEvents: overrides?.scenarioEvents
      ? overrides.scenarioEvents.map((e) => ({ ...e, params: { ...e.params }, triggered: false }))
      : DEFAULT_SCENARIO_EVENTS.map((e) => ({ ...e, params: { ...e.params }, triggered: false })),
    maxSteps: overrides?.maxSteps ?? 48,
    movementRestricted: overrides?.movementRestricted ?? false,
    isSynthetic: true,
    datasetSourceLabel: 'Synthetic Highland Terrain (Demo)',
  };
}

function buildInitialAgents(config: SimulationConfig, cells: GridCell[]): Agent[] {
  return config.agentSpawns.map((spawn) => {
    const cfg =
      config.resourceConfigs.find((r) => r.id === spawn.configId) ?? config.resourceConfigs[0];
    // Ensure spawn sits on valid non-water cell for ground units
    let pos = { ...spawn.position };
    const spawnCell = cells[cellIndex(pos.row, pos.col)];
    if (!cfg.canCrossWater && spawnCell.vegetationType === 'water') {
      outer: for (let radius = 1; radius < 12; radius++) {
        for (let dr = -radius; dr <= radius; dr++) {
          for (let dc = -radius; dc <= radius; dc++) {
            const nr = pos.row + dr;
            const nc = pos.col + dc;
            if (isValidCoord(nr, nc) && cells[cellIndex(nr, nc)].vegetationType !== 'water') {
              pos = { row: nr, col: nc };
              break outer;
            }
          }
        }
      }
    }

    return {
      id: spawn.id,
      name: spawn.name,
      type: cfg.type,
      shortCode: cfg.shortCode,
      position: pos,
      basePosition: { ...pos },
      targetPosition: null,
      route: [],
      state: 'available',
      speedCellsPerStep: cfg.speedCellsPerStep,
      maxCapacity: cfg.maxCapacity,
      remainingCapacity: cfg.maxCapacity,
      consumptionPerStep: cfg.consumptionPerStep,
      suppressionPower: cfg.suppressionPower,
      suppressionRadiusCells: cfg.suppressionRadiusCells,
      cooldownSteps: cfg.cooldownSteps,
      remainingCooldownSteps: 0,
      assignedPriority: 0,
      travelDistanceM: 0,
      estimatedArrivalMin: null,
      currentTask: null,
      canCrossWater: cfg.canCrossWater,
      maxAccessibleSlopeDeg: cfg.maxAccessibleSlopeDeg,
      available: true,
      stepsActive: 0,
      cellsSuppressed: 0,
      resourcesConsumed: 0,
      constraintViolations: 0,
    };
  });
}

export function igniteCellInPlace(
  cell: GridCell,
  elapsedMin: number,
  initialIntensity = 0.62,
): boolean {
  if (cell.fireState === 'non_burnable' || cell.fireState === 'burned') {
    return false;
  }
  if (cell.vegetationType === 'water' || cell.vegetationType === 'rocky') {
    return false;
  }
  if (cell.remainingFuel <= 0) {
    return false;
  }
  cell.fireState = 'burning';
  cell.fireIntensity = Math.max(cell.fireIntensity, clamp(initialIntensity, 0.25, 1));
  cell.suppressionState = 'none';
  if (cell.ignitedAtMin === null) {
    cell.ignitedAtMin = elapsedMin;
  }
  return true;
}

export function computeMetrics(
  cells: GridCell[],
  agents: Agent[],
  step: number,
  elapsedMin: number,
  hasHadFire: boolean,
  containmentReachedMin: number | null,
): { metrics: SimulationMetrics; nextContainmentMin: number | null } {
  let activeFireCells = 0;
  let criticalFireCells = 0;
  let burnedCells = 0;
  let suppressedCells = 0;
  let unburnedBurnableCells = 0;
  let totalBurnableCells = 0;
  let intensitySum = 0;
  let highRiskCells = 0;

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.fireState !== 'non_burnable') {
      totalBurnableCells++;
      if (c.ignitionRisk >= 0.65 && c.fireState === 'unburned') highRiskCells++;
    }
    if (c.fireState === 'burning') {
      activeFireCells++;
      intensitySum += c.fireIntensity;
      if (c.fireIntensity >= 0.78) criticalFireCells++;
    } else if (c.fireState === 'burned') {
      burnedCells++;
    } else if (c.fireState === 'suppressed') {
      suppressedCells++;
    } else if (c.fireState === 'unburned') {
      unburnedBurnableCells++;
    }
  }

  const exposed = new Set<number>();
  if (activeFireCells) for (const c of cells) {
    if (c.fireState !== 'burning') continue;
    for (const {dr,dc} of MOORE_OFFSETS) {
      if (!isValidCoord(c.row+dr,c.col+dc)) continue;
      const index=cellIndex(c.row+dr,c.col+dc);
      const dst=cells[index];
      if(dst.fireState==='unburned' && dst.remainingFuel>0) exposed.add(index);
    }
  }
  let failedCapacity=0, cooldownCapacity=0;
  let availableUnits = 0;
  let assignedUnits = 0;
  let movingUnits = 0;
  let suppressingUnits = 0;
  let cooldownUnits = 0;
  let unavailableUnits = 0;
  let totalCapacityRemaining = 0;
  let totalMaxCapacity = 0;
  let resourcesConsumed = 0;
  let totalTravelDistanceM = 0;
  let totalStepsActive = 0;
  let constraintViolations = 0;

  for (const ag of agents) {
    if (!ag.available || ag.state === 'unavailable') unavailableUnits++;
    else if (ag.state === 'available') availableUnits++;
    else if (ag.state === 'assigned') assignedUnits++;
    else if (ag.state === 'moving' || ag.state === 'returning') movingUnits++;
    else if (ag.state === 'suppressing') suppressingUnits++;
    else if (ag.state === 'cooldown' || ag.state === 'refilling') cooldownUnits++;

    if(!ag.available || ag.state==='unavailable') failedCapacity+=ag.remainingCapacity;
    else if(['cooldown','returning','refilling'].includes(ag.state)) cooldownCapacity+=ag.remainingCapacity;
    totalCapacityRemaining += Math.max(0, ag.remainingCapacity);
    totalMaxCapacity += ag.maxCapacity;
    resourcesConsumed += ag.resourcesConsumed;
    totalTravelDistanceM += ag.travelDistanceM;
    totalStepsActive += ag.stepsActive;
    constraintViolations += ag.constraintViolations;
  }

  // Honest containment outcome classification: never label fuel exhaustion as successful containment
  let containmentOutcome: SimulationMetrics['containmentOutcome'] = 'no_fire';
  let nextContainmentMin = containmentReachedMin;

  if (!hasHadFire && activeFireCells === 0) {
    containmentOutcome = 'no_fire';
    nextContainmentMin = null;
  } else if (activeFireCells > 0) {
    nextContainmentMin = null;
    containmentOutcome = 'ongoing';
  } else if (suppressedCells > 0 && unburnedBurnableCells > 0) {
    containmentOutcome = 'contained';
    if (nextContainmentMin === null) nextContainmentMin = elapsedMin;
  } else if (unburnedBurnableCells === 0 || (burnedCells > 0 && suppressedCells === 0)) {
    containmentOutcome = 'exhausted_fuel';
    nextContainmentMin = null;
  } else {
    containmentOutcome = 'contained';
    if (nextContainmentMin === null) nextContainmentMin = elapsedMin;
  }

  const affectedCells = activeFireCells + burnedCells + suppressedCells;
  const utilisationDenom = Math.max(1, agents.length * Math.max(1, step));

  return {
    nextContainmentMin,
    metrics: {
      step,
      elapsedMin,
      activeFireCells,
      criticalFireCells,
      burnedCells,
      burnedAreaHa: burnedCells * CELL_AREA_HA,
      suppressedCells,
      affectedCells,
      affectedAreaHa: affectedCells * CELL_AREA_HA,
      unburnedBurnableCells,
      unaffectedBurnableAreaHa: unburnedBurnableCells * CELL_AREA_HA,
      totalBurnableCells,
      availableUnits,
      assignedUnits,
      movingUnits,
      suppressingUnits,
      cooldownUnits,
      unavailableUnits,
      totalCapacityRemaining: Number(totalCapacityRemaining.toFixed(1)),
      totalMaxCapacity: Number(totalMaxCapacity.toFixed(1)),
      resourcesConsumed: Number(resourcesConsumed.toFixed(1)),
      totalTravelDistanceKm: Number((totalTravelDistanceM / 1000).toFixed(2)),
      agentUtilisationPct:
        step === 0 ? 0 : Number(clamp((totalStepsActive / utilisationDenom) * 100, 0, 100).toFixed(1)),
      meanFireIntensity: activeFireCells > 0 ? Number((intensitySum / activeFireCells).toFixed(2)) : 0,
      highRiskCells,
      adjacentExposure:exposed.size,
      backgroundHigh:cells.filter(c=>c.fireState==='unburned' && (c.backgroundRisk??0)>=.65).length,
      failedCapacity:+failedCapacity.toFixed(2),
      cooldownCapacity:+cooldownCapacity.toFixed(2),
      deployableCapacity:+Math.max(0,totalCapacityRemaining-failedCapacity-cooldownCapacity).toFixed(2),
      containmentTimeMin: nextContainmentMin,
      containmentOutcome,
      constraintViolations,
    },
  };
}

export function buildSnapshot(state: SimulationState): SimulationSnapshot {
  const burningIndices: number[] = [];
  const burnedIndices: number[] = [];
  const suppressedIndices: number[] = [];

  for (let i = 0; i < state.cells.length; i++) {
    const fs = state.cells[i].fireState;
    if (fs === 'burning') burningIndices.push(i);
    else if (fs === 'burned') burnedIndices.push(i);
    else if (fs === 'suppressed') suppressedIndices.push(i);
  }

  return {
    step: state.step,
    elapsedMin: state.elapsedMin,
    metrics: { ...state.metrics },
    weather: { ...state.weather },
    burningIntensity:burningIndices.map(i=>state.cells[i].fireIntensity),
    burningIndices,
    burnedIndices,
    suppressedIndices,
    agents: state.agents.map((a) => ({
      id: a.id,
      row: a.position.row,
      col: a.position.col,
      state: a.state,
      remainingCapacity: a.remainingCapacity,
      remainingCooldownSteps: a.remainingCooldownSteps,
      targetRow: a.targetPosition?.row ?? null,
      targetCol: a.targetPosition?.col ?? null,
    })),
  };
}

export function createSimulationState(rawConfig?: Partial<SimulationConfig>): SimulationState {
  const config = createDefaultConfig(rawConfig);
  const { terrain, cells } = generateSyntheticTerrain(config.seed, config.initialWeather);
  const agents = buildInitialAgents(config, cells);

  let ignitedCount = 0;
  for (const pt of config.initialIgnitions) {
    if (isValidCoord(pt.row, pt.col)) {
      if (igniteCellInPlace(cells[cellIndex(pt.row, pt.col)], 0, 0.72)) {
        ignitedCount++;
      }
    }
  }

  // Recompute initial risk field & cell arrival time estimates
  const weather = { ...config.initialWeather };
  const hasHadFire = ignitedCount > 0;
  updatePredictedArrivalTimes(cells,weather);
  const { metrics, nextContainmentMin } = computeMetrics(cells, agents, 0, 0, hasHadFire, null);

  const initEvent: SimulationEvent = {
    id: `ev-init-${config.seed}`,
    step: 0,
    timestampMin: 0,
    category: 'system',
    severity: 'info',
    message: `Initialised 64 × 64 synthetic grid (seed ${config.seed}) with ${ignitedCount} active ignition point${ignitedCount === 1 ? '' : 's'}.`,
  };

  const state: SimulationState = {
    simulationId: `sim-${config.seed}-${config.strategy}`,
    scenarioId: config.id,
    config,
    terrain,
    cells,
    weather,
    agents,
    decisions: [],
    events: [initEvent],
    history: [],
    metrics,
    step: 0,
    elapsedMin: 0,
    isRunning: false,
    playbackSpeed: 1,
    dataSource: 'synthetic_demo',
    engineLabel: DEMO_ENGINE_LABEL,
    containmentReachedMin: nextContainmentMin,
    hasHadFire,
  };


  state.history = [buildSnapshot(state)];
  return state;
}

export function cloneSimulationState(state: SimulationState): SimulationState {
  return {
    ...state,
    config: {
      ...state.config,
      initialWeather: { ...state.config.initialWeather },
      initialIgnitions: state.config.initialIgnitions.map((p) => ({ ...p })),
      resourceConfigs: state.config.resourceConfigs.map((r) => ({ ...r })),
      agentSpawns: state.config.agentSpawns.map((s) => ({ ...s, position: { ...s.position } })),
      scenarioEvents: state.config.scenarioEvents.map((e) => ({ ...e, params: { ...e.params } })),
    },
    terrain: { ...state.terrain },
    cells: state.cells.map((c) => ({ ...c })),
    weather: { ...state.weather },
    agents: state.agents.map((a) => ({
      ...a,
      position: { ...a.position },
      basePosition: { ...a.basePosition },
      targetPosition: a.targetPosition ? { ...a.targetPosition } : null,
      route: a.route.map((p) => ({ ...p })),
      currentTask: a.currentTask
        ? { ...a.currentTask, targetCell: a.currentTask.targetCell ? { ...a.currentTask.targetCell } : null }
        : null,
    })),
    decisions: state.decisions.slice(),
    events: state.events.slice(),
    history: state.history.slice(),
    metrics: { ...state.metrics },
  };
}

/**
 * Computes ignition spread probability from a burning cell to a neighboring cell.
 * Uses wind alignment (FROM -> TOWARDS), slope elevation differential, vegetation moisture, and fuel load.
 */
export function spreadProbabilityBetween(
  src: GridCell,
  dst: GridCell,
  dr: number,
  dc: number,
  distM: number,
  weather: WeatherState,
): number {
  if (dst.fireState !== 'unburned' || dst.remainingFuel <= 0) return 0;

  // Slope factor (fire accelerates uphill, slows downhill)
  const deltaElev = dst.elevationM - src.elevationM;
  const slopeRatio = deltaElev / distM;
  const slopeFactor = clamp(1 + slopeRatio * 1.45, 0.42, 2.25);

  // Wind factor (uses meteorological FROM -> TOWARDS dot product)
  const align = windAlignment(dr, dc, weather.windFromDeg);
  const windNorm = clamp(weather.windSpeedKmh / 45, 0, 1.8);
  const windFactor = clamp(1 + align * windNorm * 1.18, 0.28, 2.9);

  // Environmental & fuel modulation
  const moisture = dst.fuelMoisture ?? weather.fuelMoisture;
  const moistureFactor = clamp(1.18 - moisture * 1.38, 0.14, 1.15);
  const tempFactor = clamp(0.6 + (weather.temperatureC - 10) / 40, 0.35, 1.55);
  const humidityFactor = clamp(1.25 - weather.humidityPct / 105, 0.28, 1.25);
  const fuelFactor = clamp(dst.vegetationDensity * 0.85 + 0.25, 0.25, 1.15);
  const distanceFactor = distM > 120 ? 0.78 : 1.0;
  const suppressionDamp = clamp(1 - dst.suppressionStrength * 0.75, 0.18, 1);

  const baseProb = 0.088 * src.fireIntensity;
  return clamp(
    baseProb *
      slopeFactor *
      windFactor *
      moistureFactor *
      tempFactor *
      humidityFactor *
      fuelFactor *
      distanceFactor *
      suppressionDamp,
    0,
    0.88,
  );
}

/** Update per-cell ignition risk and simple directional ETA estimates for threatened cells */
export function updatePredictedArrivalTimes(cells: GridCell[], weather: WeatherState): void {
  const burning: GridCell[] = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.fireState === 'burning') burning.push(c);
  }

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.fireState === 'non_burnable' || c.fireState === 'burned') {
      c.predictedArrivalMin = null;
      c.ignitionRisk = 0;
      continue;
    }

    const moisture = c.fuelMoisture ?? weather.fuelMoisture;
    const baseRisk = clamp(
      (1 - moisture) * 0.4 +
        (weather.temperatureC / 50) * 0.2 +
        (1 - weather.humidityPct / 100) * 0.18 +
        (c.slopeDeg / 45) * 0.1 +
        c.vegetationDensity * 0.12,
      0,
      1,
    );

    c.backgroundRisk = Number(baseRisk.toFixed(3));
    if (c.fireState === 'burning') {
      c.predictedArrivalMin = 0;
      c.ignitionRisk = 1;
      continue;
    }

    if (burning.length === 0) {
      c.predictedArrivalMin = null;
      c.ignitionRisk = Number(baseRisk.toFixed(3));
      continue;
    }

    let bestEta = Infinity;
    let proximityBoost = 0;

    for (let b = 0; b < burning.length; b++) {
      const src = burning[b];
      const dr = c.row - src.row;
      const dc = c.col - src.col;
      const distCells = Math.hypot(dr, dc);
      if (distCells > 26) continue;

      const align = windAlignment(dr, dc, weather.windFromDeg);
      const speedCellsPer10Min = clamp(
        0.48 + (weather.windSpeedKmh / 38) * (0.55 + align * 0.85) + (1 - moisture) * 0.45,
        0.16,
        2.4,
      );
      const etaMin = (distCells / speedCellsPer10Min) * STEP_MINUTES;
      if (etaMin < bestEta) bestEta = etaMin;

      if (distCells < 8) {
        const boost = ((8 - distCells) / 8) * clamp(0.65 + align * 0.45, 0.2, 1.1) * 0.52;
        if (boost > proximityBoost) proximityBoost = boost;
      }
    }

    c.predictedArrivalMin = bestEta <= 240 ? Math.round(bestEta / 5) * 5 : null;
    c.ignitionRisk = Number(clamp(baseRisk + proximityBoost, 0, 0.99).toFixed(3));
  }
}

function applyScheduledEvent(
  evt: ScenarioEvent,
  state: SimulationState,
): SimulationEvent | null {
  evt.triggered = true;
  const { weather, cells, agents, elapsedMin, step } = state;

  switch (evt.type) {
    case 'wind_reversal': {
      const nextDir = Number(evt.params.newWindFromDeg ?? (weather.windFromDeg + 180) % 360);
      const nextSpd = evt.params.newWindSpeedKmh !== undefined ? Number(evt.params.newWindSpeedKmh) : weather.windSpeedKmh;
      weather.windFromDeg = ((nextDir % 360) + 360) % 360;
      weather.windSpeedKmh = clamp(nextSpd, 0, 120);
      weather.lastUpdatedMin = elapsedMin;
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'scenario',
        severity: 'warning',
        message: `Scenario event: ${evt.label} — wind shifted FROM ${weather.windFromDeg}° at ${weather.windSpeedKmh} km/h.`,
      };
    }
    case 'wind_speed_increase': {
      const delta = Number(evt.params.deltaKmh ?? 18);
      weather.windSpeedKmh = clamp(weather.windSpeedKmh + delta, 0, 120);
      weather.lastUpdatedMin = elapsedMin;
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'scenario',
        severity: 'warning',
        message: `Scenario event: ${evt.label} — wind speed raised to ${weather.windSpeedKmh.toFixed(0)} km/h.`,
      };
    }
    case 'temperature_increase': {
      const delta = Number(evt.params.deltaC ?? 6);
      weather.temperatureC = clamp(weather.temperatureC + delta, -5, 55);
      weather.lastUpdatedMin = elapsedMin;
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'scenario',
        severity: 'warning',
        message: `Scenario event: ${evt.label} — temperature increased to ${weather.temperatureC.toFixed(1)} °C.`,
      };
    }
    case 'humidity_decrease': {
      const delta = Number(evt.params.deltaPct ?? 12);
      weather.humidityPct = clamp(weather.humidityPct - delta, 5, 100);
      weather.fuelMoisture = clamp(weather.fuelMoisture - delta / 180, 0.04, 0.9);
      weather.lastUpdatedMin = elapsedMin;
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'scenario',
        severity: 'warning',
        message: `Scenario event: ${evt.label} — humidity dropped to ${weather.humidityPct.toFixed(0)}%.`,
      };
    }
    case 'secondary_ignition': {
      const r = Number(evt.params.row ?? 24);
      const c = Number(evt.params.col ?? 42);
      if (isValidCoord(r, c)) {
        const ok = igniteCellInPlace(cells[cellIndex(r, c)], elapsedMin, 0.72);
        if (ok) state.hasHadFire = true;
        return {
          id: `ev-${step}-${evt.id}`,
          step,
          timestampMin: elapsedMin,
          category: 'fire',
          severity: 'critical',
          message: ok
            ? `Scenario event: ${evt.label} ignited at R${r} C${c}.`
            : `Scenario event: ${evt.label} target R${r} C${c} was non-burnable.`,
          coordinates: { row: r, col: c },
        };
      }
      return null;
    }
    case 'multiple_ignitions': {
      const coords = (evt.params.coordinates as Coordinates[]) ?? [
        { row: 18, col: 18 },
        { row: 44, col: 44 },
      ];
      let count = 0;
      for (const pt of coords) {
        if (isValidCoord(pt.row, pt.col) && igniteCellInPlace(cells[cellIndex(pt.row, pt.col)], elapsedMin, 0.7)) {
          count++;
        }
      }
      if (count > 0) state.hasHadFire = true;
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'fire',
        severity: 'critical',
        message: `Scenario event: ${evt.label} — ${count} new ignition points activated.`,
      };
    }
    case 'agent_failure': {
      const targetId = String(evt.params.agentId ?? agents[0]?.id ?? '');
      const ag = agents.find((a) => a.id === targetId);
      if (ag) {
        ag.available = false;
        ag.state = 'unavailable';
        ag.targetPosition = null;
        ag.route = [];
        ag.currentTask = null;
        return {
          id: `ev-${step}-${evt.id}`,
          step,
          timestampMin: elapsedMin,
          category: 'agent',
          severity: 'critical',
          message: `Scenario event: ${ag.name} (${ag.id}) went offline.`,
        };
      }
      return null;
    }
    case 'agent_restoration': {
      if (state.shift) return null;
      const targetId = String(evt.params.agentId ?? agents[0]?.id ?? '');
      const ag = agents.find((a) => a.id === targetId);
      if (ag) {
        ag.available = true;
        ag.state = 'available';
        return {
          id: `ev-${step}-${evt.id}`,
          step,
          timestampMin: elapsedMin,
          category: 'agent',
          severity: 'info',
          message: `Scenario event: ${ag.name} (${ag.id}) restored to active duty.`,
        };
      }
      return null;
    }
    case 'resource_depletion': {
      const ratio = clamp(Number(evt.params.depleteRatio ?? 0.35), 0.05, 1);
      for (const ag of agents) {
        ag.remainingCapacity = Number(Math.max(0, ag.remainingCapacity * (1 - ratio)).toFixed(1));
      }
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'agent',
        severity: 'warning',
        message: `Scenario event: ${evt.label} — remaining fleet capacity reduced by ${Math.round(ratio * 100)}%.`,
      };
    }
    case 'movement_restriction': {
      state.config.movementRestricted = Boolean(evt.params.active ?? true);
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'scenario',
        severity: 'warning',
        message: `Scenario event: Ground & fleet movement ${state.config.movementRestricted ? 'restricted to 60% speed' : 'restored to normal speed'}.`,
      };
    }
    case 'blocked_terrain': {
      const r0 = clamp(Number(evt.params.row ?? 30), 0, 61);
      const c0 = clamp(Number(evt.params.col ?? 30), 0, 61);
      for (let r = r0; r < r0 + 3; r++) {
        for (let c = c0; c < c0 + 3; c++) {
          cells[cellIndex(r, c)].blockedByEvent = true;
        }
      }
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'scenario',
        severity: 'warning',
        message: `Scenario event: Terrain sector R${r0}–${r0 + 2} / C${c0}–${c0 + 2} marked impassable.`,
      };
    }
    case 'missing_measurements': {
      const missing = Boolean(evt.params.missing ?? true);
      weather.missingMeasurements = missing;
      for (const cell of cells) {
        cell.temperatureC = missing ? null : weather.temperatureC;
        cell.humidityPct = missing ? null : weather.humidityPct;
        cell.windSpeedKmh = missing ? null : weather.windSpeedKmh;
        cell.windFromDeg = missing ? null : weather.windFromDeg;
        if (missing) cell.fuelMoisture = null;
        else if (cell.fuelMoisture === null) cell.fuelMoisture = weather.fuelMoisture;
      }
      return {
        id: `ev-${step}-${evt.id}`,
        step,
        timestampMin: elapsedMin,
        category: 'alert',
        severity: 'warning',
        message: missing
          ? 'Scenario event: Sensor feed interrupted — environmental cell measurements marked unavailable (null).'
          : 'Scenario event: Sensor telemetry restored.',
      };
    }
    default:
      return null;
  }
}

/**
 * Advances the simulation by EXACTLY ONE discrete step (10 virtual minutes).
 * Uses synchronous next-state buffers so newly ignited cells never cascade
 * within the same step due to array iteration order.
 */
export function advanceSimulationStep(prevState: SimulationState): SimulationState {
  const {state,newEvents} = prepareSpread(prevState);
  return finishStep(state, prevState, newEvents);
}

// Deterministic operations before the first spread draw. Always runs on a clone.
export function beginStep(prevState: SimulationState) {
  const state = cloneSimulationState(prevState);
  state.step += 1;
  state.elapsedMin += STEP_MINUTES; // Exactly 10 virtual minutes

  const newEvents: SimulationEvent[] = [];

  // 1. Trigger scheduled Hour-12 scenario events matching this timestamp
  for (const evt of state.config.scenarioEvents) {
    if (evt.enabled && !evt.triggered && evt.triggerAtMin <= state.elapsedMin) {
      const logEvt = applyScheduledEvent(evt, state);
      if (logEvt) newEvents.push(logEvt);
    }
  }

  return {state,newEvents};
}

export function completePlannedStep(state:SimulationState,prev:SimulationState,events:SimulationEvent[]){
  advanceAgents(state,events);
  return finishStep(state,prev,events);
}

export function prepareSpread(prevState: SimulationState) {
  const {state,newEvents}=beginStep(prevState);
  planDispatch(state, newEvents);
  advanceAgents(state, newEvents);
  return {state,newEvents};
}

export function planDispatch(state: SimulationState, newEvents: SimulationEvent[]) {
  if(state.config.strategy==='agni_predictive') throw Error('AGNI Predictive Allocation requires a live model batch');
  delete state.dispatch;
  const shift = state.shift;
  if (shift) updatePredictedArrivalTimes(state.cells, state.weather);
  const sector = shift?.adaptive ? (p: {row:number;col:number}) => {
    const dist = (q: typeof p) => Math.hypot(p.row-q.row,p.col-q.col);
    return shift.origins.every(q=>dist(q)>dist(shift.spot)) ? 1 : 0;
  } : undefined;
  // 2. Allocate firefighting agents (if strategy uses intervention)
  const { decisions } = allocateAgents(
    state.agents,
    state.cells,
    state.weather,
    state.config.strategy,
    state.config.ablationVariant,
    state.elapsedMin,
    state.config.movementRestricted, sector,
  );
  if (decisions.length > 0) {
    state.decisions = [...decisions, ...state.decisions].slice(0, 80);
    for (const d of decisions) {
      newEvents.push({
        id: `ev-alloc-${state.step}-${d.agentId}`,
        step: state.step,
        timestampMin: state.elapsedMin,
        category: 'agent',
        severity: 'info',
        message: `Assigned ${d.agentName} → R${d.targetCell.row} C${d.targetCell.col} (ETA ${d.estimatedTravelMin} min, risk ${Math.round(d.predictedRisk * 100)}%).`,
        coordinates: d.targetCell,
      });
    }
  }

}
function advanceAgents(state: SimulationState, newEvents: SimulationEvent[]) {
  // 3. Advance agent cooldowns, movement, refilling, and suppression operations
  for (const ag of state.agents) {
    if (!ag.available || ag.state === 'unavailable') continue;

    if(state.config.strategy==='agni_predictive' && ag.remainingCooldownSteps>0 && ['available','assigned','moving','suppressing'].includes(ag.state))ag.state='cooldown';
    if (ag.state === 'cooldown') {
      ag.remainingCooldownSteps = Math.max(0, ag.remainingCooldownSteps - 1);
      if (ag.remainingCooldownSteps === 0) {
        if (!state.shift && ag.remainingCapacity < ag.consumptionPerStep * 1.5) {
          const refillPos = findNearestRefillCell(ag, state.cells);
          ag.targetPosition = refillPos;
          ag.route = findPathAStar(ag.position, refillPos, state.cells, ag);
          ag.state = ag.route.length === 0 ? 'refilling' : 'returning';
          ag.currentTask = {
            type: 'refill',
            targetCell: refillPos,
            assignedAtMin: state.elapsedMin,
            priority: 0.4,
            estimatedArrivalMin: Math.ceil(ag.route.length / Math.max(1, ag.speedCellsPerStep)) * STEP_MINUTES,
          };
        } else {
          ag.state = 'available';
          ag.targetPosition = null;
          ag.currentTask = null;
        }
      }
      continue;
    }

    if (ag.state === 'refilling') {
      if (state.shift) continue;
      const cfg = state.config.resourceConfigs.find((r) => r.type === ag.type);
      const refillRate = cfg?.refillRatePerStep ?? 5;
      ag.remainingCapacity = Number(Math.min(ag.maxCapacity, ag.remainingCapacity + refillRate).toFixed(1));
      if (ag.remainingCapacity >= ag.maxCapacity - 0.1) {
        ag.remainingCapacity = ag.maxCapacity;
        ag.state = 'available';
        ag.targetPosition = null;
        ag.currentTask = null;
        newEvents.push({
          id: `ev-refill-${state.step}-${ag.id}`,
          step: state.step,
          timestampMin: state.elapsedMin,
          category: 'agent',
          severity: 'info',
          message: `${ag.name} completed refill (${ag.maxCapacity}/${ag.maxCapacity} units ready).`,
        });
      }
      continue;
    }

    if (ag.state === 'moving' || ag.state === 'returning') {
      ag.stepsActive++;
      const moveBudget = Math.max(
        1,
        state.config.movementRestricted ? Math.floor(ag.speedCellsPerStep * 0.6) : ag.speedCellsPerStep,
      );
      let stepsTaken = 0;
      while (stepsTaken < moveBudget && ag.route.length > 0) {
        const hop = ag.route[0];
        const distance = Math.hypot(hop.row-ag.position.row,hop.col-ag.position.col);
        if ((state.shift || state.config.strategy==='agni_predictive') && (stepsTaken + distance > moveBudget || distance > 1.415)) break;
        const nextPt = ag.route.shift()!;
        const stepDist = Math.hypot(nextPt.row - ag.position.row, nextPt.col - ag.position.col) * CELL_SIZE_M;
        ag.travelDistanceM += stepDist;
        ag.position = nextPt;
        stepsTaken += state.shift || state.config.strategy==='agni_predictive' ? distance : 1;
      }
      ag.estimatedArrivalMin = Math.ceil(ag.route.length / moveBudget) * STEP_MINUTES;

      if (ag.route.length === 0) {
        if (ag.state === 'returning') {
          ag.state = 'refilling';
        } else {
          ag.state = 'suppressing';
        }
      }
      continue;
    }

    if (ag.state === 'suppressing') {
      if (state.shift && !state.cells.some(c=>c.fireState==='burning' &&
          Math.hypot(c.row-ag.position.row,c.col-ag.position.col)<=ag.suppressionRadiusCells+0.35)) {
        ag.state='cooldown';
        ag.remainingCooldownSteps=ag.cooldownSteps;
        ag.targetPosition=null;
        ag.currentTask=null;
        continue;
      }
      ag.stepsActive++;
      if (ag.remainingCapacity <= 0.05) {
        ag.remainingCapacity = 0;
        ag.remainingCooldownSteps = ag.cooldownSteps;
        ag.state = 'cooldown';
        ag.targetPosition = null;
        ag.currentTask = null;
        continue;
      }

      const spend = Math.min(ag.remainingCapacity, ag.consumptionPerStep);
      ag.remainingCapacity = Number(Math.max(0, ag.remainingCapacity - spend).toFixed(2));
      ag.resourcesConsumed = Number((ag.resourcesConsumed + spend).toFixed(2));

      let suppressedHere = 0;
      const rad = ag.suppressionRadiusCells;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nr = ag.position.row + dr;
          const nc = ag.position.col + dc;
          if (!isValidCoord(nr, nc)) continue;
          const dist = Math.hypot(dr, dc);
          if (dist > rad + 0.35) continue;
          const cell = state.cells[cellIndex(nr, nc)];
          if (cell.fireState === 'unburned') {
            // Apply preventative wet line / retardant damping
            cell.suppressionStrength = clamp(cell.suppressionStrength + ag.suppressionPower * 0.4, 0, 1);
            if (cell.suppressionState === 'none') cell.suppressionState = 'retardant';
          } else if (cell.fireState === 'burning') {
            const eff = ag.suppressionPower * (dist === 0 ? 1.15 : 0.72) * (spend / ag.consumptionPerStep);
            cell.fireIntensity = Math.max(0, cell.fireIntensity - eff);
            cell.suppressionStrength = clamp(cell.suppressionStrength + eff * 0.65, 0, 1);
            cell.suppressionState = 'active';
            if (cell.fireIntensity <= 0.14) {
              cell.fireState = 'suppressed';
              cell.fireIntensity = 0;
              cell.suppressionState = 'contained';
              cell.suppressedAtMin = state.elapsedMin;
              ag.cellsSuppressed++;
              suppressedHere++;
            }
          }
        }
      }

      if (suppressedHere > 0) {
        newEvents.push({
          id: `ev-sup-${state.step}-${ag.id}`,
          step: state.step,
          timestampMin: state.elapsedMin,
          category: 'agent',
          severity: 'info',
          message: `${ag.name} suppressed ${suppressedHere} active fire cell${suppressedHere === 1 ? '' : 's'} near R${ag.position.row} C${ag.position.col}.`,
          coordinates: { ...ag.position },
        });
      }

      // Check if remaining burning cells exist within immediate radius; otherwise enter cooldown
      let localFireLeft = false;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nr = ag.position.row + dr;
          const nc = ag.position.col + dc;
          if (isValidCoord(nr, nc) && state.cells[cellIndex(nr, nc)].fireState === 'burning') {
            localFireLeft = true;
          }
        }
      }

      if (!localFireLeft || ag.remainingCapacity <= 0.05) {
        ag.remainingCooldownSteps = ag.cooldownSteps;
        ag.state = 'cooldown';
        ag.targetPosition = null;
        ag.currentTask = null;
      }
    }
  }

}

export function finishStep(state: SimulationState, prevState: SimulationState, newEvents: SimulationEvent[]) {
  // 4. Synchronous double-buffered wildfire propagation
  // Read strictly from `prevCells`, write into `nextFireState`, `nextIntensity`, `nextFuel`, `nextBurnMin`
  const prevCells = state.cells;
  const nextFireState = new Array<GridCell['fireState']>(TOTAL_CELLS);
  const nextIntensity = new Float32Array(TOTAL_CELLS);
  const nextFuel = new Float32Array(TOTAL_CELLS);
  const nextBurnMin = new Float32Array(TOTAL_CELLS);
  const newlyIgnitedIndices: number[] = [];

  for (let i = 0; i < TOTAL_CELLS; i++) {
    nextFireState[i] = prevCells[i].fireState;
    nextIntensity[i] = prevCells[i].fireIntensity;
    nextFuel[i] = prevCells[i].remainingFuel;
    nextBurnMin[i] = prevCells[i].burnDurationMin;
  }

  for (let i = 0; i < TOTAL_CELLS; i++) {
    const src = prevCells[i];
    if (src.fireState !== 'burning') continue;

    // Burn fuel inside this burning cell
    const burnRate = 6.5 + src.fireIntensity * 11.5;
    nextFuel[i] = Math.max(0, src.remainingFuel - burnRate);
    nextBurnMin[i] = src.burnDurationMin + STEP_MINUTES;

    // Ramp up then decay intensity naturally
    const fuelRatio = src.fuelLoad > 0 ? nextFuel[i] / src.fuelLoad : 0;
    if (nextFuel[i] <= 0.5) {
      nextFireState[i] = 'burned';
      nextIntensity[i] = 0;
    } else if (fuelRatio < 0.25) {
      nextIntensity[i] = Math.max(0.18, src.fireIntensity * 0.72);
    } else {
      const growth = clamp(0.06 + (state.weather.windSpeedKmh / 140), 0.04, 0.2);
      nextIntensity[i] = clamp(src.fireIntensity + growth, 0.2, 1);
    }

    // Attempt spread to 8 neighbors using matched keyed hash random
    for (const offset of MOORE_OFFSETS) {
      const nr = src.row + offset.dr;
      const nc = src.col + offset.dc;
      if (!isValidCoord(nr, nc)) continue;
      const nIdx = cellIndex(nr, nc);
      const dst = prevCells[nIdx];
      if (dst.fireState !== 'unburned' || nextFireState[nIdx] === 'burning') continue;

      const prob = spreadProbabilityBetween(src, dst, offset.dr, offset.dc, offset.distM, state.weather);
      // Keyed strictly by (seed, step, dst.row, dst.col, source salt) for fair matched strategy comparisons
      const roll = hashRandom(state.config.seed, state.step, dst.row, dst.col, i + 17);
      if (roll < prob) {
        nextFireState[nIdx] = 'burning';
        nextIntensity[nIdx] = clamp(0.38 + prob * 0.48, 0.35, 0.85);
        newlyIgnitedIndices.push(nIdx);
      }
    }
  }

  // Commit next-state buffers synchronously
  for (let i = 0; i < TOTAL_CELLS; i++) {
    const c = state.cells[i];
    c.fireState = nextFireState[i];
    c.fireIntensity = Number(nextIntensity[i].toFixed(3));
    c.remainingFuel = Number(nextFuel[i].toFixed(2));
    c.burnDurationMin = nextBurnMin[i];
    if (c.fireState === 'burning' && c.ignitedAtMin === null) {
      c.ignitedAtMin = state.elapsedMin;
      state.hasHadFire = true;
    }
  }

  if (newlyIgnitedIndices.length > 0) {
    newEvents.push({
      id: `ev-spread-${state.step}`,
      step: state.step,
      timestampMin: state.elapsedMin,
      category: 'fire',
      severity: newlyIgnitedIndices.length >= 10 ? 'critical' : 'warning',
      message: `Fire propagated to ${newlyIgnitedIndices.length} new cell${newlyIgnitedIndices.length === 1 ? '' : 's'} (+${newlyIgnitedIndices.length} ha).`,
    });
  }

  // 5. Update predicted risk & arrival times
  updatePredictedArrivalTimes(state.cells, state.weather);

  // Release only completed fire assignments after all agents have acted.
  if (!state.cells.some(c=>c.fireState==='burning')) {
    for (const a of state.agents) {
      if (!a.available || !['assigned','moving','suppressing'].includes(a.state) || a.currentTask?.type==='refill') continue;
      if(a.state==='suppressing') a.remainingCooldownSteps=Math.max(a.remainingCooldownSteps,a.cooldownSteps);
      a.state=a.remainingCooldownSteps>0?'cooldown':'available';
      a.currentTask=null;
      a.targetPosition=null;
      a.route=[];
      a.estimatedArrivalMin=0;
      a.assignedPriority=0;
    }
  }
  // 6. Compute metrics & alerts
  const { metrics, nextContainmentMin } = computeMetrics(
    state.cells,
    state.agents,
    state.step,
    state.elapsedMin,
    state.hasHadFire,
    state.containmentReachedMin,
  );
  state.containmentReachedMin = nextContainmentMin;
  state.metrics = metrics;

  if (metrics.containmentOutcome === 'contained' && prevState.metrics.containmentOutcome === 'ongoing') {
    newEvents.push({
      id: `ev-contained-${state.step}`,
      step: state.step,
      timestampMin: state.elapsedMin,
      category: 'system',
      severity: 'info',
      message: `Active fireline contained at T+${state.elapsedMin} min with ${metrics.unaffectedBurnableAreaHa} ha preserved.`,
    });
  } else if (metrics.containmentOutcome === 'exhausted_fuel' && prevState.metrics.containmentOutcome === 'ongoing') {
    newEvents.push({
      id: `ev-exhausted-${state.step}`,
      step: state.step,
      timestampMin: state.elapsedMin,
      category: 'alert',
      severity: 'warning',
      message: 'Fire ceased after exhausting available fuel (not classified as intervention containment).',
    });
  }

  if (metrics.availableUnits === 0 && metrics.activeFireCells > 5 && state.step % 3 === 0) {
    newEvents.push({
      id: `ev-shortage-${state.step}`,
      step: state.step,
      timestampMin: state.elapsedMin,
      category: 'alert',
      severity: 'warning',
      message: `Resource shortage: 0 units available while ${metrics.activeFireCells} fire cells remain active.`,
    });
  }

  // Bounded log & snapshot history
  state.events = [...newEvents, ...state.events].slice(0, 120);
  state.history = [...state.history, buildSnapshot(state)].slice(-96);

  return state;
}

/** Deterministic forward projection of fire spread without intervening agents */
export function computeForecastHorizons(state: SimulationState): ForecastHorizonResult[] {
  const horizons: Array<0 | 10 | 30 | 60 | 120> = [0, 10, 30, 60, 120];
  const results: ForecastHorizonResult[] = [];
  const sim = cloneSimulationState(state);
  sim.config.strategy = 'no_intervention';

  const capture = (horizonMin: 0 | 10 | 30 | 60 | 120): ForecastHorizonResult => {
    const burning: number[] = [];
    const burned: number[] = [];
    const riskMap = new Float32Array(TOTAL_CELLS);
    for (let i = 0; i < TOTAL_CELLS; i++) {
      const c = sim.cells[i];
      if (c.fireState === 'burning') burning.push(i);
      else if (c.fireState === 'burned') burned.push(i);
      riskMap[i] = c.ignitionRisk;
    }
    return {
      horizonMin,
      predictedBurningIndices: burning,
      predictedBurnedIndices: burned,
      predictedAreaHa: burning.length + burned.length,
      riskMap,
    };
  };

  results.push(capture(0));
  let cur = sim;
  let elapsedOffset = 0;
  for (let stepIdx = 1; stepIdx <= 12; stepIdx++) {
    cur = advanceSimulationStep(cur);
    elapsedOffset = stepIdx * STEP_MINUTES;
    if (horizons.includes(elapsedOffset as 0 | 10 | 30 | 60 | 120)) {
      results.push(capture(elapsedOffset as 0 | 10 | 30 | 60 | 120));
    }
  }
  return results;
}

/** Identifies highest-risk spatial clusters (4x4 macro-sectors) */
export function computeRiskZones(cells: GridCell[]): RiskZone[] {
  const zones: RiskZone[] = [];
  const sectorSize = 16; // 4 x 4 sectors covering 64 x 64
  for (let sr = 0; sr < 4; sr++) {
    for (let sc = 0; sc < 4; sc++) {
      let sumRisk = 0;
      let maxRisk = 0;
      let burnable = 0;
      let dryCount = 0;
      let steepCount = 0;
      let nearFire = 0;

      for (let r = sr * sectorSize; r < (sr + 1) * sectorSize; r++) {
        for (let c = sc * sectorSize; c < (sc + 1) * sectorSize; c++) {
          const cell = cells[cellIndex(r, c)];
          if (cell.fireState === 'non_burnable') continue;
          burnable++;
          sumRisk += cell.ignitionRisk;
          if (cell.ignitionRisk > maxRisk) maxRisk = cell.ignitionRisk;
          if (cell.vegetationType === 'dry_vegetation') dryCount++;
          if (cell.slopeDeg > 18) steepCount++;
          if (cell.predictedArrivalMin !== null && cell.predictedArrivalMin <= 60) nearFire++;
        }
      }

      if (burnable === 0) continue;
      const meanRisk = sumRisk / burnable;
      const classification: RiskZone['classification'] =
        maxRisk >= 0.85 ? 'critical' : meanRisk >= 0.56 ? 'high' : meanRisk >= 0.36 ? 'moderate' : 'low';

      const dominantFactor =
        nearFire > 8
          ? 'Active fire proximity'
          : dryCount > burnable * 0.25
            ? 'Low-moisture dry scrub'
            : steepCount > burnable * 0.3
              ? 'Steep upslope terrain'
              : 'Meteorological exposure';

      const rowNames = ['N', 'CN', 'CS', 'S'];
      const colNames = ['W', 'CW', 'CE', 'E'];
      zones.push({
        id: `Z-${sr}${sc}`,
        label: `Sector ${rowNames[sr]}-${colNames[sc]}`,
        center: { row: sr * sectorSize + 8, col: sc * sectorSize + 8 },
        cellCount: burnable,
        meanRisk: Number(meanRisk.toFixed(3)),
        maxRisk: Number(maxRisk.toFixed(3)),
        classification,
        dominantFactor,
      });
    }
  }

  return zones.sort((a, b) => b.meanRisk - a.meanRisk).slice(0, 8);
}

/** Builds arrival-time table for most urgently threatened unburned cells */
export function computeArrivalTimes(state: SimulationState): ArrivalTimeEntry[] {
  const entries: ArrivalTimeEntry[] = [];
  for (const c of state.cells) {
    if (c.fireState !== 'unburned' || c.predictedArrivalMin === null) continue;
    if (c.predictedArrivalMin > 120) continue;

    let nearestAgent: Agent | null = null;
    let bestEta = Infinity;
    for (const ag of state.agents) {
      if (!ag.available || ag.state === 'unavailable') continue;
      if (!ag.canCrossWater && c.slopeDeg > ag.maxAccessibleSlopeDeg + 6) continue;
      const dist = Math.hypot(ag.position.row - c.row, ag.position.col - c.col);
      const eta = Math.ceil(dist / Math.max(1, ag.speedCellsPerStep)) * STEP_MINUTES;
      if (eta < bestEta) {
        bestEta = eta;
        nearestAgent = ag;
      }
    }

    const riskClass: ArrivalTimeEntry['riskClass'] =
      c.predictedArrivalMin <= 20
        ? 'critical'
        : c.predictedArrivalMin <= 40
          ? 'high'
          : c.predictedArrivalMin <= 70
            ? 'moderate'
            : 'low';

    entries.push({
      cellId: c.id,
      coordinates: { row: c.row, col: c.col },
      forecastArrivalMin: c.predictedArrivalMin,
      riskScore: c.ignitionRisk,
      riskClass,
      availableResponseMin: c.predictedArrivalMin,
      nearestUnitId: nearestAgent?.id ?? null,
      nearestUnitName: nearestAgent?.name ?? null,
      unitEtaMin: nearestAgent ? bestEta : null,
      timeMarginMin: nearestAgent ? c.predictedArrivalMin - bestEta : null,
    });
  }

  entries.sort((a, b) => a.forecastArrivalMin - b.forecastArrivalMin || b.riskScore - a.riskScore);
  return entries.slice(0, 24);
}

/** Runs lightweight synthetic Monte Carlo frequency ensemble locally */
export function runSyntheticMonteCarlo(
  baseState: SimulationState,
  runs: number,
  horizonMin: number,
  tempDeltaC: number,
  windDeltaKmh: number,
  humidityDeltaPct: number,
  seed: number,
): MonteCarloResult {
  const safeRuns = clamp(Math.round(runs), 4, 40);
  const steps = clamp(Math.round(horizonMin / STEP_MINUTES), 1, 12);
  const rng = new SeededRNG(seed);
  const hitCounts = new Uint16Array(TOTAL_CELLS);
  const finalAreas: number[] = [];

  for (let r = 0; r < safeRuns; r++) {
    const trial = cloneSimulationState(baseState);
    trial.config.seed = seed + r * 313;
    trial.config.strategy = 'no_intervention';
    trial.weather.temperatureC = clamp(trial.weather.temperatureC + rng.range(-tempDeltaC, tempDeltaC), 5, 52);
    trial.weather.windSpeedKmh = clamp(trial.weather.windSpeedKmh + rng.range(-windDeltaKmh, windDeltaKmh), 0, 90);
    trial.weather.windFromDeg = ((trial.weather.windFromDeg + rng.range(-18, 18)) % 360 + 360) % 360;
    trial.weather.humidityPct = clamp(trial.weather.humidityPct + rng.range(-humidityDeltaPct, humidityDeltaPct), 5, 95);

    let cur = trial;
    for (let s = 0; s < steps; s++) {
      cur = advanceSimulationStep(cur);
    }

    let area = 0;
    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (cur.cells[i].fireState === 'burning' || cur.cells[i].fireState === 'burned') {
        hitCounts[i]++;
        area++;
      }
    }
    finalAreas.push(area);
  }

  const burnProbabilityMap = new Array<number>(TOTAL_CELLS);
  const disagreementMap = new Array<number>(TOTAL_CELLS);
  for (let i = 0; i < TOTAL_CELLS; i++) {
    const p = hitCounts[i] / safeRuns;
    burnProbabilityMap[i] = Number(p.toFixed(3));
    disagreementMap[i] = Number((4 * p * (1 - p)).toFixed(3));
  }

  finalAreas.sort((a, b) => a - b);
  const meanBurnedHa = finalAreas.reduce((s, v) => s + v, 0) / safeRuns;
  const variance = finalAreas.reduce((s, v) => s + (v - meanBurnedHa) ** 2, 0) / safeRuns;
  const stdBurnedHa = Math.sqrt(variance);
  const p90BurnedHa = finalAreas[Math.min(finalAreas.length - 1, Math.floor(safeRuns * 0.9))];

  // Build 6-bucket histogram
  const minA = finalAreas[0];
  const maxA = finalAreas[finalAreas.length - 1];
  const span = Math.max(1, maxA - minA);
  const buckets = 6;
  const areaDistribution = Array.from({ length: buckets }, (_, idx) => {
    const lo = Math.round(minA + (span * idx) / buckets);
    const hi = Math.round(minA + (span * (idx + 1)) / buckets);
    const count = finalAreas.filter((v) =>
      idx === buckets - 1 ? v >= lo && v <= hi : v >= lo && v < hi,
    ).length;
    return {
      bucket: `${lo}–${hi} ha`,
      count,
      frequencyPct: Number(((count / safeRuns) * 100).toFixed(1)),
    };
  });

  return {
    runs: safeRuns,
    horizonMin: steps * STEP_MINUTES,
    seed,
    tempDeltaC,
    windDeltaKmh,
    humidityDeltaPct,
    burnProbabilityMap,
    disagreementMap,
    areaDistribution,
    meanBurnedHa: Number(meanBurnedHa.toFixed(1)),
    stdBurnedHa: Number(stdBurnedHa.toFixed(1)),
    p90BurnedHa,
    isSyntheticFrequency: true,
    completedAt: new Date().toISOString(),
  };
}

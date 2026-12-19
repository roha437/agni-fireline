import type {
  Agent,
  Coordinates,
  ModelEvaluation,
  ModelRegistry,
  MonteCarloResult,
  SimulationConfig,
  SimulationEvent,
  SimulationState,
  StrategyComparison,
  TrainingConfiguration,
  TrainingJob,
  WeatherState,
} from '../types/domain';
import {DEFAULT_BACKEND_URL} from '../simulation/constants';
import {stepPolicy} from './dispatch';
import type { ISimulationService } from './simulationService';
import {

  cloneSimulationState,
  createSimulationState,
  igniteCellInPlace,
  runSyntheticMonteCarlo,
  updatePredictedArrivalTimes,
  computeMetrics,
} from '../simulation/engine/simulationEngine';
import {
  buildStrategyComparison,
  createStrategyArena,
  stepStrategyArena,
} from '../simulation/strategies/strategyRunner';
import { cellIndex, isValidCoord } from '../utils/math';

export class MockSimulationService implements ISimulationService {
  readonly mode = 'demo' as const;

  async createSimulation(config?: Partial<SimulationConfig>): Promise<SimulationState> {
    return createSimulationState(config);
  }

  async stepSimulation(state: SimulationState): Promise<SimulationState> {
    return stepPolicy(state,{url:DEFAULT_BACKEND_URL});
  }

  async resetSimulation(config: SimulationConfig): Promise<SimulationState> {
    return createSimulationState(config);
  }

  async updateWeather(
    state: SimulationState,
    patch: Partial<WeatherState>,
  ): Promise<SimulationState> {
    const next = cloneSimulationState(state);
    next.weather = {
      ...next.weather,
      ...patch,
      lastUpdatedMin: next.elapsedMin,
    };
    if (!next.weather.missingMeasurements) {
      for (const c of next.cells) {
        c.temperatureC = next.weather.temperatureC;
        c.humidityPct = next.weather.humidityPct;
        c.windSpeedKmh = next.weather.windSpeedKmh;
        c.windFromDeg = next.weather.windFromDeg;
        if (patch.fuelMoisture !== undefined && c.fireState !== 'non_burnable') {
          c.fuelMoisture = next.weather.fuelMoisture;
        }
      }
    }
    updatePredictedArrivalTimes(next.cells, next.weather);
    next.metrics=computeMetrics(next.cells,next.agents,next.step,next.elapsedMin,next.hasHadFire,next.containmentReachedMin).metrics;
    const weatherEvent: SimulationEvent = {
      id: `ev-weather-${Date.now()}`,
      step: next.step,
      timestampMin: next.elapsedMin,
      category: 'weather',
      severity: 'info',
      message: `Weather updated: ${next.weather.temperatureC.toFixed(1)}°C, RH ${next.weather.humidityPct.toFixed(0)}%, wind ${next.weather.windSpeedKmh.toFixed(0)} km/h FROM ${next.weather.windFromDeg}°.`,
    };
    next.events = [weatherEvent, ...next.events].slice(0, 120);
    return next;
  }

  async igniteCell(state: SimulationState, coords: Coordinates): Promise<SimulationState> {
    if (!isValidCoord(coords.row, coords.col)) return state;
    const next = cloneSimulationState(state);
    const cell = next.cells[cellIndex(coords.row, coords.col)];
    const ok = igniteCellInPlace(cell, next.elapsedMin, 0.72);
    if (ok) {
      next.hasHadFire = true;
      updatePredictedArrivalTimes(next.cells, next.weather);
      const res = computeMetrics(
        next.cells,
        next.agents,
        next.step,
        next.elapsedMin,
        next.hasHadFire,
        next.containmentReachedMin,
      );
      next.metrics = res.metrics;
      next.containmentReachedMin = res.nextContainmentMin;
      const ignEvent: SimulationEvent = {
        id: `ev-ign-${Date.now()}-${coords.row}-${coords.col}`,
        step: next.step,
        timestampMin: next.elapsedMin,
        category: 'fire',
        severity: 'warning',
        message: `Manual ignition point added at R${coords.row} C${coords.col} (${cell.vegetationType.replace('_', ' ')}).`,
        coordinates: coords,
      };
      next.events = [ignEvent, ...next.events].slice(0, 120);
    } else {
      const blockedEvent: SimulationEvent = {
        id: `ev-ign-blocked-${Date.now()}`,
        step: next.step,
        timestampMin: next.elapsedMin,
        category: 'alert',
        severity: 'info',
        message: `Cannot ignite R${coords.row} C${coords.col}: terrain is ${cell.fireState === 'burned' ? 'already burned' : 'non-burnable'}.`,
        coordinates: coords,
      };
      next.events = [blockedEvent, ...next.events].slice(0, 120);
    }
    return next;
  }

  async setAgentAvailability(
    state: SimulationState,
    agentId: string,
    available: boolean,
  ): Promise<SimulationState> {
    const next = cloneSimulationState(state);
    const ag = next.agents.find((a) => a.id === agentId);
    if (!ag) return state;
    ag.available = available;
    ag.state = available ? 'available' : 'unavailable';
    if (!available) {
      ag.targetPosition = null;
      ag.route = [];
      ag.currentTask = null;
    }
    const res = computeMetrics(
      next.cells,
      next.agents,
      next.step,
      next.elapsedMin,
      next.hasHadFire,
      next.containmentReachedMin,
    );
    next.metrics = res.metrics;
    const unitEvent: SimulationEvent = {
      id: `ev-unit-${Date.now()}-${agentId}`,
      step: next.step,
      timestampMin: next.elapsedMin,
      category: 'agent',
      severity: available ? 'info' : 'warning',
      message: available
        ? `Unit ${ag.name} (${ag.id}) restored to available status.`
        : `Unit failure simulated: ${ag.name} (${ag.id}) taken offline.`,
    };
    next.events = [unitEvent, ...next.events].slice(0, 120);
    return next;
  }

  async getAgents(state: SimulationState): Promise<Agent[]> {
    return state.agents;
  }

  async runMonteCarlo(
    state: SimulationState,
    params: {
      runs: number;
      horizonMin: number;
      tempDeltaC: number;
      windDeltaKmh: number;
      humidityDeltaPct: number;
      seed: number;
    },
  ): Promise<MonteCarloResult> {
    return runSyntheticMonteCarlo(
      state,
      params.runs,
      params.horizonMin,
      params.tempDeltaC,
      params.windDeltaKmh,
      params.humidityDeltaPct,
      params.seed,
    );
  }

  async runComparison(config: SimulationConfig, steps: number): Promise<StrategyComparison> {
    let arena = createStrategyArena(config);
    for (let i = 0; i < steps; i++) {
      arena = stepStrategyArena(arena);
    }
    return buildStrategyComparison(arena);
  }

  async startTraining(_config: TrainingConfiguration): Promise<TrainingJob> {
    throw new Error(
      'Model training requires the external Python FastAPI backend (disabled in Synthetic Demonstration mode).',
    );
  }

  async getModelRegistry(): Promise<ModelRegistry> {
    return {
      activeModelId: null,
      models: [
        {
          id: 'agni-fusion-proposed',
          name: 'AGNI-Fusion Hybrid',
          version: 'proposed-arch',
          modelType: 'agni_fusion',
          status: 'proposed',
          datasetSource: 'Pending official organiser datasets',
          createdAt: '2026-12-19T00:00:00Z',
          isValidated: false,
        },
      ],
      evaluations: {},
    };
  }

  async evaluateModel(_modelId: string): Promise<ModelEvaluation | null> {
    return null; // Never fabricate ML evaluation metrics
  }
}

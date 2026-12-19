import type {
  Agent,
  Coordinates,
  ModelEvaluation,
  ModelRegistry,
  MonteCarloResult,
  SimulationConfig,
  SimulationState,
  StrategyComparison,
  TrainingConfiguration,
  TrainingJob,
  WeatherState,
} from '../types/domain';
import type { ISimulationService } from './simulationService';
import { apiRequest } from './apiClient';

/**
 * External Python FastAPI implementation.
 * Connects strictly to the configured backend base URL and NEVER silently
 * falls back to local mock/synthetic simulation data.
 */
export class FastApiSimulationService implements ISimulationService {
  readonly mode = 'backend' as const;
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  createSimulation(config?: Partial<SimulationConfig>): Promise<SimulationState> {
    return apiRequest<SimulationState>(this.baseUrl, '/api/simulation/create', {
      method: 'POST',
      body: JSON.stringify({ config }),
    });
  }

  stepSimulation(state: SimulationState): Promise<SimulationState> {
    return apiRequest<SimulationState>(this.baseUrl, '/api/simulation/step', {
      method: 'POST',
      body: JSON.stringify({ simulationId: state.simulationId, steps: 1 }),
    });
  }

  resetSimulation(config: SimulationConfig): Promise<SimulationState> {
    return apiRequest<SimulationState>(this.baseUrl, '/api/simulation/reset', {
      method: 'POST',
      body: JSON.stringify({ config }),
    });
  }

  updateWeather(state: SimulationState, patch: Partial<WeatherState>): Promise<SimulationState> {
    return apiRequest<SimulationState>(this.baseUrl, '/api/simulation/weather', {
      method: 'POST',
      body: JSON.stringify({ simulationId: state.simulationId, weather: patch }),
    });
  }

  igniteCell(state: SimulationState, coords: Coordinates): Promise<SimulationState> {
    return apiRequest<SimulationState>(this.baseUrl, '/api/simulation/ignite', {
      method: 'POST',
      body: JSON.stringify({ simulationId: state.simulationId, ...coords }),
    });
  }

  async setAgentAvailability(
    state: SimulationState,
    agentId: string,
    available: boolean,
  ): Promise<SimulationState> {
    await apiRequest(this.baseUrl, `/api/agents/${encodeURIComponent(agentId)}/status`, {
      method: 'POST',
      body: JSON.stringify({ simulationId: state.simulationId, available }),
    });
    return apiRequest<SimulationState>(
      this.baseUrl,
      `/api/simulation/state?simulationId=${encodeURIComponent(state.simulationId)}`,
    );
  }

  getAgents(state: SimulationState): Promise<Agent[]> {
    return apiRequest<Agent[]>(
      this.baseUrl,
      `/api/agents?simulationId=${encodeURIComponent(state.simulationId)}`,
    );
  }

  runMonteCarlo(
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
    return apiRequest<MonteCarloResult>(this.baseUrl, '/api/predictions/monte-carlo', {
      method: 'POST',
      body: JSON.stringify({ simulationId: state.simulationId, ...params }),
      timeoutMs: 30000,
    });
  }

  runComparison(config: SimulationConfig, steps: number): Promise<StrategyComparison> {
    return apiRequest<StrategyComparison>(this.baseUrl, '/api/comparison/run', {
      method: 'POST',
      body: JSON.stringify({ config, steps }),
      timeoutMs: 30000,
    });
  }

  startTraining(config: TrainingConfiguration): Promise<TrainingJob> {
    return apiRequest<TrainingJob>(this.baseUrl, '/api/ml/train', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  }

  getModelRegistry(): Promise<ModelRegistry> {
    return apiRequest<ModelRegistry>(this.baseUrl, '/api/ml/models', { method: 'GET' });
  }

  evaluateModel(modelId: string): Promise<ModelEvaluation | null> {
    return apiRequest<ModelEvaluation | null>(this.baseUrl, '/api/ml/evaluate', {
      method: 'POST',
      body: JSON.stringify({ modelId }),
    });
  }
}

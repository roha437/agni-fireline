import type {
  Agent,
  Coordinates,
  EngineMode,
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

export interface ISimulationService {
  readonly mode: EngineMode;
  createSimulation(config?: Partial<SimulationConfig>): Promise<SimulationState>;
  stepSimulation(state: SimulationState): Promise<SimulationState>;
  resetSimulation(config: SimulationConfig): Promise<SimulationState>;
  updateWeather(state: SimulationState, patch: Partial<WeatherState>): Promise<SimulationState>;
  igniteCell(state: SimulationState, coords: Coordinates): Promise<SimulationState>;
  setAgentAvailability(state: SimulationState, agentId: string, available: boolean): Promise<SimulationState>;
  getAgents(state: SimulationState): Promise<Agent[]>;
  runMonteCarlo(
    state: SimulationState,
    params: { runs: number; horizonMin: number; tempDeltaC: number; windDeltaKmh: number; humidityDeltaPct: number; seed: number },
  ): Promise<MonteCarloResult>;
  runComparison(config: SimulationConfig, steps: number): Promise<StrategyComparison>;
  startTraining(config: TrainingConfiguration): Promise<TrainingJob>;
  getModelRegistry(): Promise<ModelRegistry>;
  evaluateModel(modelId: string): Promise<ModelEvaluation | null>;
}

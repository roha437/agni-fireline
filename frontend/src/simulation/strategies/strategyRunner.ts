import type {
  AblationResult,
  AblationVariant,
  SimulationConfig,
  SimulationState,
  StrategyComparison,
  StrategyId,
  StrategyRunSummary,
} from '../../types/domain';
import { STEP_MINUTES, STRATEGY_META } from '../constants';
import { advanceSimulationStep, createSimulationState } from '../engine/simulationEngine';
import { calculateImprovementPct } from '../../utils/math';

export interface StrategyArenaState {
  seed: number;
  step: number;
  elapsedMin: number;
  states: Record<StrategyId, SimulationState>;
}

/**
 * Creates four strictly isolated simulation states sharing identical terrain,
 * ignitions, initial weather, agent spawns, scenario events, and seed.
 * Mutating one strategy never affects another.
 */
export function createStrategyArena(baseConfig: SimulationConfig): StrategyArenaState {
  const strategies: StrategyId[] = ['no_intervention', 'baseline_nearest', 'predictive_optimised','agni_predictive'];
  const states = {} as Record<StrategyId, SimulationState>;

  for (const s of strategies) {
    states[s] = createSimulationState({
      ...baseConfig,
      id: `${baseConfig.id}-${s}`,
      strategy: s,
      ablationVariant: s === 'predictive_optimised' ? 'full_dynamic_replanning' : 'baseline_allocation',
      initialWeather: { ...baseConfig.initialWeather },
      initialIgnitions: baseConfig.initialIgnitions.map((p) => ({ ...p })),
      resourceConfigs: baseConfig.resourceConfigs.map((r) => ({ ...r })),
      agentSpawns: baseConfig.agentSpawns.map((sp) => ({ ...sp, position: { ...sp.position } })),
      scenarioEvents: baseConfig.scenarioEvents.map((e) => ({ ...e, params: { ...e.params }, triggered: false })),
    });
  }

  return {
    seed: baseConfig.seed,
    step: 0,
    elapsedMin: 0,
    states,
  };
}

export function stepStrategyArena(arena: StrategyArenaState,ml?:SimulationState): StrategyArenaState {
  const nextStates: Record<StrategyId, SimulationState> = {
    agni_predictive:ml??arena.states.agni_predictive,
    no_intervention: advanceSimulationStep(arena.states.no_intervention),
    baseline_nearest: advanceSimulationStep(arena.states.baseline_nearest),
    predictive_optimised: advanceSimulationStep(arena.states.predictive_optimised),
  };

  return {
    seed: arena.seed,
    step: arena.step + 1,
    elapsedMin: (arena.step + 1) * STEP_MINUTES,
    states: nextStates,
  };
}

export function buildStrategyComparison(
  arena: StrategyArenaState,
  baselineStrategy: StrategyId = 'baseline_nearest',
  optimisedStrategy: StrategyId = 'predictive_optimised',
): StrategyComparison {
  const summarize = (strategy: StrategyId): StrategyRunSummary => {
    const st = arena.states[strategy];
    return {
      strategy,
      label: STRATEGY_META[strategy].label,
      finalMetrics: { ...st.metrics },
      timeSeries: st.history.map((snap) => ({
        elapsedMin: snap.elapsedMin,
        burnedAreaHa: snap.metrics.burnedAreaHa,
        activeFireCells: snap.metrics.activeFireCells,
        affectedAreaHa: snap.metrics.affectedAreaHa,
        resourcesConsumed: snap.metrics.resourcesConsumed,
        travelDistanceKm: snap.metrics.totalTravelDistanceKm,
      })),
    };
  };

  const runs:StrategyComparison['runs'] = {
    ...([baselineStrategy,optimisedStrategy].includes('agni_predictive')?{agni_predictive:summarize('agni_predictive')}:{}),
    no_intervention: summarize('no_intervention'),
    baseline_nearest: summarize('baseline_nearest'),
    predictive_optimised: summarize('predictive_optimised'),
  };

  const base = runs[baselineStrategy]!.finalMetrics;
  const opt = runs[optimisedStrategy]!.finalMetrics;

  return {
    experimentSeed: arena.seed,
    horizonMin: arena.elapsedMin,
    baselineStrategy,
    optimisedStrategy,
    runs,
    improvements: {
      burnedAreaPct: calculateImprovementPct(base.burnedAreaHa, opt.burnedAreaHa),
      affectedAreaPct: calculateImprovementPct(base.affectedAreaHa, opt.affectedAreaHa),
      resourcesConsumedPct: calculateImprovementPct(base.resourcesConsumed, opt.resourcesConsumed),
      travelDistancePct: calculateImprovementPct(base.totalTravelDistanceKm, opt.totalTravelDistanceKm),
      containmentTimePct: calculateImprovementPct(base.containmentTimeMin, opt.containmentTimeMin),
    },
  };
}

export const ABLATION_LABELS: Record<AblationVariant, string> = {
  baseline_allocation: '1. Baseline allocation',
  prediction_only: '2. Prediction only',
  prediction_coordinated: '3. Prediction + coordinated allocation',
  full_dynamic_replanning: '4. Full dynamic replanning',
};

/** Runs measured ablation experiments sequentially on identical matched seeds */
export function runAblationStudy(
  baseConfig: SimulationConfig,
  steps = 18,
): AblationResult[] {
  const variants: AblationVariant[] = [
    'baseline_allocation',
    'prediction_only',
    'prediction_coordinated',
    'full_dynamic_replanning',
  ];

  return variants.map((variant) => {
    let sim = createSimulationState({
      ...baseConfig,
      strategy: variant === 'baseline_allocation' ? 'baseline_nearest' : 'predictive_optimised',
      ablationVariant: variant,
      initialWeather: { ...baseConfig.initialWeather },
      initialIgnitions: baseConfig.initialIgnitions.map((p) => ({ ...p })),
      scenarioEvents: baseConfig.scenarioEvents.map((e) => ({ ...e, params: { ...e.params }, triggered: false })),
    });
    for (let i = 0; i < steps; i++) {
      sim = advanceSimulationStep(sim);
    }
    return {
      variant,
      label: ABLATION_LABELS[variant],
      burnedAreaHa: sim.metrics.burnedAreaHa,
      affectedAreaHa: sim.metrics.affectedAreaHa,
      activeFireCells: sim.metrics.activeFireCells,
      resourcesConsumed: sim.metrics.resourcesConsumed,
      travelDistanceKm: sim.metrics.totalTravelDistanceKm,
      containmentTimeMin: sim.metrics.containmentTimeMin,
    };
  });
}

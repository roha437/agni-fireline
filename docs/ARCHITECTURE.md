# AGNI architecture

The [system diagram](../README.md#architecture) traces the local data paths. The browser owns the synthetic simulation clock. The Python service handles data quality, model training, registry access and batch inference.

## One ten-minute decision cycle

1. React reads the current immutable simulation reference from `frontend/src/store/useAgniStore.ts`. The store coordinates playback, manual changes and separate strategy arenas.
2. `frontend/src/simulation/engine/simulationEngine.ts` clones cells, agents and configuration and applies due scenario events. Local dispatch runs synchronously. For AGNI Predictive Allocation, `frontend/src/services/dispatch.ts` requests the exposed-cell batch before choosing actions. A failed request cannot commit a partial step.
3. Local or predictive agents select targets, validate paths, move within budget and apply suppression. The engine updates fuel and intensity and tests spread using keyed draws per seed, time, destination and source. It commits the buffered grid and computes cumulative metrics.
4. Canvas renders the resulting spatial state. The separate probability overlay uses `frontend/src/services/forecast.worker.ts`. Switching overlays never selects a planner.

## Information boundaries

| Path | Inputs and outputs | Boundary |
|---|---|---|
| Research | Node export from the same engine, grouped scenario partitions, Python models, local registry | Training targets are exposed-cell transitions. External import quality checks alone cannot train a field model. |
| Advisory layer | Shared exposure extractor, POST /api/ml/predict, one probability per eligible destination | Local policies can stage deterministic suppression on a clone. Prediction does not inspect future spread draws. |
| ML dispatch | Current pre-action features, model batch, connected components, greedy matching, A* | Scoring before action prevents circular dispatch. Policy changes can shift the input distribution. |
| Ensemble | Snapshot, user seed, member count, intervention assumption, persistent weather | One dedicated worker advances clones serially, retaining counters and area samples. It skips scheduled events. Physics mode freezes resources and excludes future suppression. ML continuation is unsupported. |
| Susceptibility | Present environmental conditions and fuel | Heuristic scores and thresholded clusters describe relative susceptibility without a time horizon. |

## Disruption and comparison

`frontend/src/simulation/windShift.ts` takes a running incident, applies a common reversal, speed change, failure and separate ignition, then forks before dispatch. The original and adaptive policies use separate states. The predictive branch derives from the shared disrupted snapshot. Post-shift refill and restoration are disabled. The comparison advances the branches together and measures changes relative to the common pre-shift metrics. Matching random inputs for corresponding edges permits different spread paths without a shared mutable random generator.

The general strategy arena in `frontend/src/simulation/strategies/strategyRunner.ts` instead constructs independent runs from the same initial configuration. Its names and policies differ from the three post-disruption study arms.

## Reproduction and resilience

The synthetic simulator and forecast worker keep running with the local frontend alone. The trained overlay, predictive planning and Python workflows need FastAPI and appropriate registry artifacts. Model activation is explicit. A worker result belongs to the generating snapshot and settings. A change of simulation state invalidates that result. Forecast jobs can be cancelled by terminating their worker.

For evidence, see [model validation](MODEL_EVALUATION.md), [forecast runtime](../reports/forecast-v1/runtime.json) and [dispatch study design](../reports/dispatch-v1/design.json). Performance timings depend on machine load. A larger map would require profiling worker transfer, component labelling, path search and per-cell updates.

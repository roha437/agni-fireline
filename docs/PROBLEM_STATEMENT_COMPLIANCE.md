# Mission 01 compliance review

Reviewed both pages of the locally available **Ooty Hacks 2026 — The Summit Expedition, Mission 01 — The Fireline**, filename `PS1_THE_FIRELINE.pdf`. Page 1 defines technical requirements. Page 2 defines operational constraints, evaluation criteria and deliverables. The local PDF is separate from this repository. The two pages do not specify Wind Shift, which is assessed separately using the participant's bonus brief. No separate organizer dataset specification was available.

**The mandatory organizer dataset requirement remains unmet.** No organizer core or historical datasets were received. All benchmark results are synthetic. Complete means implemented in the demonstrated software scope. It does not certify competition acceptance or operational accuracy.

Paths starting with `sim/` below are relative to `frontend/src/simulation/`, with the `sim/` prefix standing for that directory.

## Technical requirements and operational constraints

| Requirement | Status | Functionality and source | Supporting evidence | Remaining limitation |
|---|---|---|---|---|
| Mandatory utilization of core simulation datasets | Not implemented | Synthetic generation in backend/data/synthetic_generator.py and frontend terrain generator | [Source and schema](DATASET_DOCUMENTATION.md) | Obtain core files, reconcile fields and integrate into live execution. Supplementary data are optional. |
| Multi-source preprocessing, inconsistencies and spatial-temporal integration | Partially complete | backend/data/dataset_loader.py, preprocessing.py, validation.py handle CSV/JSON, unit conversion, deduplication, selected imputation, spatial joins and weather cadence | backend/tests/test_preprocessing.py, backend/tests/test_data_generation.py | Official schemas, units and integration unverified. Unresolved errors need review. |
| Predict ignition, propagation and vulnerable regions | Partially complete | sim/exposures.ts, backend/ml/predict.py, sim/ensemble.ts and sim/vulnerability.ts produce conditional ignition probabilities, future frequencies and clusters | [Held-out scores](MODEL_EVALUATION.md), frontend/src/services/propagation.test.ts, sim/ensemble.test.ts | Independent initial ignition is a heuristic index. No historical occurrence labels or field calibration. |
| Terrain, elevation, slope, density, moisture, wind and weather | Complete | sim/engine/simulationEngine.ts uses elevation differences, fuel, vegetation and weather for stochastic spread | sim/simulation.test.ts and frontend/src/services/propagation.test.ts | Simplified grid physics with synthetic terrain. |
| 64 × 64 grid, 100 m cells, 10-minute intervals | Complete | sim/constants.ts and sim/engine/simulationEngine.ts implement 4,096 one-hectare cells, 40.96 km² | sim/simulation.test.ts, sim/ensemble.test.ts | Fixed spatial resolution. |
| Multiple finite resources, movement limits, capacity and cooldown | Complete | sim/agents/pathfinding.ts, sim/agents/agentAllocator.ts and simulationEngine.ts control six units | frontend/src/services/dispatch.test.ts and [198 runs](../reports/dispatch-v1/runs.csv) | Simulated speeds and spending units. Zero recorded violations apply to monitored constraints. |
| Risk-based resource optimization | Complete | sim/agents/predictive.ts, sim/agents/agentAllocator.ts coordinate assignments across fronts | [Objective](RESOURCE_OPTIMIZATION.md), [results](WIND_SHIFT_RESULTS.md) | Greedy choices lack a global optimality guarantee. |
| Interactive progression, risk zones, unit movement and containment | Complete | frontend/src/components/simulation/FireMapCanvas.tsx, ForecastDashboard.tsx under frontend/src/components, LiveSimulationPage.tsx under frontend/src/pages | backend/tests/visual_check.py, [rendered examples](../reports/forecast-v1/screenshots/) | Synthetic coordinates lack georeferencing. |
| Identical starting conditions and quantitative comparison | Complete | sim/strategies/strategyRunner.ts, sim/windShift.ts, frontend/dispatch-benchmark.mjs | [Design](../reports/dispatch-v1/design.json), [statistics](../reports/dispatch-v1/summary.json) | Shared generator and fixed 120-minute post-event horizon. |
| Demonstrate reductions in spread, containment time and resource consumption | Partially complete | sim/comparison.ts measures additional losses, timing, spending and travel | [Historical and independent results](WIND_SHIFT_RESULTS.md) | Historical adaptive burned 53 vs 97 ha, spent 363.2 vs 377.2 units and averaged 61.9 vs 76.3 minutes among successes. Independent adaptive burned 472 vs 433 ha. Uncontained cases have no observed containment time. |
| Adaptation to changing conditions | Complete | sim/engine/simulationEngine.ts applies weather and failure events. sim/windShift.ts replans in place on cloned branches | [Variable weather results and failure traces](WIND_SHIFT_RESULTS.md) | No live weather feed. Forecast ensembles hold current weather fixed. |
| Offline core and software-only solution | Complete | TypeScript engine, local planner and frontend/src/services/ensemble.worker.ts execute locally | sim/simulation.test.ts, sim/ensemble.test.ts, frontend/src/services/dispatch.test.ts | Local dependencies must be installed. Learned predictions need the local Python service. |

## Expected deliverables

| Requirement | Status | Implementation and evidence | Remaining limitation |
|---|---|---|---|
| Functional decision support and interactive resource management | Complete | Live Simulation, Resource Management, Predictive Intelligence and Strategy Comparison in frontend/src/pages, backend/tests/visual_check.py | Intended for synthetic evaluation. |
| Reproducible preprocessing and predictive modelling | Partially complete | backend/export.cjs, backend/ml, [dataset guide](DATASET_DOCUMENTATION.md), [methodology](ML_METHODOLOGY.md), backend/tests/test_training.py | Reproducible synthetic pipeline only. |
| Quantitative baseline and optimized scenarios | Complete | frontend/dispatch-benchmark.mjs, backend/dispatch_stats.py, [raw outcomes](../reports/dispatch-v1/runs.csv) | Gains depend on the scenario and metric. |
| Source, technical documentation, assumptions and limitations | Complete | [README](../README.md), [architecture](ARCHITECTURE.md), [limitations](ASSUMPTIONS_AND_LIMITATIONS.md) | Exact external mapping awaits dataset specifications. |
| Functional understanding during live judging | Not verified | [Demo guide](DEMO_GUIDE.md) and software tests support preparation | Assessed by judges during evaluation. |

## Additional Wind Shift challenge

| Participant requirement | Status | Implementation and evidence | Remaining limitation |
|---|---|---|---|
| Reverse wind, increase speed, disable one unit permanently and add secondary ignition | Complete | sim/windShift.ts, sim/simulation.test.ts and frontend/src/services/dispatch.test.ts | Requires active fire, available units and a valid separate site. |
| Preserve damage, consumption, positions and incident clock without restarting | Complete | sim/windShift.ts, delayed-disruption dispatch tests and [case 410006](../reports/dispatch-v1/runs.csv) | Synthetic case had 5 ha burned and 11.9 units spent at minute 50. |
| Reassign, recalculate routes and compare identical disruptions | Complete | sim/agents, frontend/src/services/dispatch.ts, frontend/src/components/simulation/WindShift.tsx and [paired evidence](WIND_SHIFT_RESULTS.md) | Original, adaptive and ML policies have different trade-offs. |
| Refresh propagation risk and vulnerable regions | Complete | frontend/src/components/simulation/ForecastLayer.tsx refreshes branch batches. ForecastDashboard.tsx uses the retained live state for fresh forecasts and regions. backend/tests/visual_check.py exercises the interface. | Generate a new ensemble explicitly. Learned batches depend on local service availability. |

# AGNI Predictive Allocation

Use the synthetic engine with Python ML enabled. This is a simulator experiment. The default local policies still work offline. The probability overlay is a separate user choice.

## One decision

1. Clone the simulation and apply events due at the decision time. For an immediate Wind Shift use the disrupted snapshot before either local planner runs. Read the current fire, wind and suppression fields before moving or spending. No next-step draws are used.
2. Collect unique fuel-bearing unburned eight-neighbours of active cells. The shared extractor in frontend/src/simulation/exposures.ts constructs elevation, slope, aspect, wind components, speed and alignment, temperature, humidity, adjusted fuel, moisture, dryness, vegetation and neighbour density, active neighbour count, summed intensity, minimum distance, uphill gradient, downwind intensity, suppression, connectivity, moisture gradient, newly ignited neighbour count and combined simulator spread probability. The API selects the stored feature list.
3. POST one batch to /api/ml/predict with exposure true and rows. The benchmark pins the active model ID. Live runs use the active model per request. Check model identity, a ten-minute horizon, row count and finite probabilities in [0,1]. Reject the pure physics model. An empty exposure set needs no prediction and is marked accordingly. A failed request pauses progress. Live users can explicitly select Use local optimised. Late replies for replaced snapshots are discarded.
4. Allocate with the rule in RESOURCE_OPTIMIZATION.md, record the model version, per-target inputs, decisions and timing, then execute movement, suppression and stochastic propagation. An immediate replan spends nothing and advances no clock.

## Interpretation

The exposed-cell probabilities estimate synthetic ignition under the training distribution. Training examples reflect actions under the simulator's generating policies. Advisory forecasts for local strategies can use simulated local actions. Dispatch deliberately uses the pre-action snapshot to avoid feeding its own decision into its predictors. This creates a distribution shift. Existing suppression reflects previous actions. A probability is neither a confidence interval nor a causal estimate of hectares saved by sending a particular agent.

The evaluated model was agni_fusion 2-d901a371. The benchmark did not train, select or activate a new model. For reproducibility retain the model identified in reports/dispatch-v1/design.json. The UI reports each batch's actual identity, which can change after model activation.


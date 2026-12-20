# Scope and limitations

AGNI is a synthetic research prototype. No official data, measured ignition labels, calibrated physical spread solver or real-world validation are available. Never use the predictions for emergency response.

The classifier handles adjacent ten-minute spread only. It has no lightning, spotting, long-range plume, arrival-time, perimeter or final burned-area model. Spatial IoU and forecast-area errors are unavailable. Rules learned from simulator outcomes share biases with the simulator. Neighbor trials use a working independence assumption. The two benchmarks have different prevalence and weather. Repeated test inspection or tuning against those reports would waste the holdout.

Reversals, gusts and resource failures are represented. Failure scenarios also use a different dispatch policy, so failure effects cannot be isolated. The full paired Wind Shift challenge is tested as an integration case. It is not a dedicated independent validation stratum. The eight CSV scenario templates remain separate from the training exporter. Official imports support quality inspection and preprocessing only.

Keep the TypeScript demonstration engine enabled. Python simulation and optimization routes remain pending. Run one localhost API worker. Job state is in memory and disappears on restart. Only trusted local joblib artifacts should be loaded. Cache and report files accumulate with new seeds and source versions. Activation is explicit and shared across clients on the same server. Very fast playback can supersede a request before it finishes. Pause for a stable inspection.

The first implementation supports grouped cross-validation through legacy mode. The calibrated protocol uses four separate scenario holdouts. Calibration sample size and the small number of independent test scenarios limit precision. A threshold tuned for F1 does not specify an acceptable operational false-alarm cost.

## Part 4A dispatch evaluation

Only AGNI Predictive Allocation requests learned scores for dispatch. The synthetic training distribution reflects earlier policies and uses simulator physics as a predictor. Pre-action exposure scoring can shift that distribution. Area shares assume equal attribution among exposing sources. They cannot estimate the causal effect of suppressing one source. Travel ranking approximates distance before routing. Greedy assignments can prematurely disperse resources, especially as components split. One-step scores omit burnout deadlines. Small groups, shared scenario templates, a fixed horizon and joint containment filtering limit interpretation. New seeds test simulator robustness only. Independent results do not support replacing local dispatch with ML as a default.

## Forecasts and compliance

No organizer core dataset or independent historical ignition labels were provided. The mandatory data requirement is open. Environmental susceptibility is a weighted, uncalibrated index. The model estimates ten-minute spread to adjacent cells. The ensemble varies only simulator spread draws under fixed weather and optional local intervention. It omits future scheduled events, unseen ignitions, evolving weather and model error. Physics forecasts freeze future agent actions. There is no multi-step learned dispatch continuation. The 20-world spatial test measures simulator agreement only. See [uncertainty](FORECAST_UNCERTAINTY.md) and [compliance](PROBLEM_STATEMENT_COMPLIANCE.md).

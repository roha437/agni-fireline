# Wind Shift / paired simulation benchmark

## Protocol

From the repository root in PowerShell, run the following command with the existing frontend dependencies.

~~~powershell
node --import ./frontend/node_modules/tsx/dist/loader.mjs frontend/wind-benchmark.mjs
~~~

The command regenerates [JSON](../reports/wind-shift.json) and [CSV](../reports/wind-shift.csv). No outcomes are filtered by performance. Seeds 202601 through 202624 are assigned in blocks of six to standard weather, hot/dry/windy, extra initial ignitions and varying wind/humidity. All receive the full combined challenge at minute 10. The wind reverses and gains 12 km/h, a working resource fails permanently and the engine selects a separate ignition. These scenarios measure performance under a combined disruption. They cannot isolate the effect of an individual failure, spot or reversal.

Both branches use a clone of the same live state, six initial resources, the same keyed spread draws for corresponding edges, no post-shift refill and 12 subsequent ten-minute intervals. The original continues the existing predictive strategy. Adaptive uses the existing two-region replanning policy. Neither consumes ML forecasts. The benchmark checks matching cells and weather, the failed unit and the resource budget. The UI can stop at both branches finishing. The benchmark advances to minute 130 for all pairs. Pre-shift cumulative measurements are subtracted from the final values. The spot itself counts toward additional affected area.

## Results

Mean and population standard deviation across matched pairs. Lower is better on each listed measure. W/T/L compares adaptive with original. The sample counts are 24 except containment, which uses only the 18 pairs where both policies contained within the horizon.

| Measure | Original mean (SD) | Adaptive mean (SD) | W/T/L | Unresolved |
|---|---:|---:|---:|---:|
| Burned ha | 4.04 (4.88) | 2.21 (2.97) | 13/9/2 | 0 |
| Affected ha | 13.25 (9.92) | 9.00 (7.47) | 16/8/0 | 0 |
| Units spent | 15.72 (5.95) | 15.13 (6.31) | 11/6/7 | 0 |
| Travel km | 12.26 (3.59) | 9.22 (2.55) | 15/4/5 | 0 |
| Minutes to containment after disruption | 73.89 (22.64) | 60.56 (15.08) | 9/6/3 | 6 |
| New constraint violations | 0 (0) | 0 (0) | 0/24/0 | 0 |
| Dispatch only, ms | 5.38 (3.12) | 6.23 (5.16) | 7/0/17 | 0 |

Original contained 19 of 24 and adaptive contained 21 of 24. Five original and three adaptive branches were still active. Conditioning the timing comparison on completed pairs can bias it. The legacy firstReplanMs includes internal cloning and adaptive planning and averaged 28.03 ms (SD 9.37). Dispatch-only timings exclude cloning. Timings depend on hardware, load and execution order. These synthetic comparisons do not demonstrate field effectiveness.

## Reporting rules

The exported highRiskCells is preserved for compatibility. It counts unburned cells with rounded heuristic score at least 0.65. Its environmental component uses 0.4 times dryness, 0.2 times Celsius temperature divided by 50, 0.18 times relative humidity deficit, 0.1 times slope divided by 45 and 0.12 times vegetation density, clipped to [0,1]. The heuristic adds a local proximity and wind boost while sources exist. backgroundHigh counts the threshold before proximity. adjacentExposure counts distinct fueled unburned eight-neighbors of active sources. Exposure is zero after containment regardless of susceptibility.

Physical capacity includes all remaining inventory. Failed capacity includes unavailable units. Held capacity covers operational units cooling down, returning or refilling. Deployable inventory is remaining capacity on all other operational units, including busy units. These are abstract units. Consumption remains cumulative. After the final spread buffer commits, completed fire assignments release and a suppressing unit retains its cooldown. Completed actions, consumption and distance stay recorded. No original history files are modified.

In the seed 202601 reference, both policies contained at minute 60, added zero burned hectares and two affected hectares and spent 11.2 units. Travel was 9.10 vs 7.15 km after disruption (12.66 vs 10.71 overall). The 1.95 km reduction is 21.43% relative to the original post-shift distance. AG-01 retained 14 unavailable units. Physical inventory was 132.8. Immediately at containment 94.8 units were held in cooldown and 24 deployable. After cooldown those same remaining inventories give 118.8 deployable. A zero baseline has no percentage denominator. Equal values are ties, positive original-minus-adaptive differences are savings, and negative ones are regressions.

## Display conventions

The coordinate origin is northwest. Each grid square is 100 m per side, 1 ha. Terrain texture, interpolated contour crossings, agent tweens and smoke are display effects only. Smoke is decorative and has no predictive meaning. A forecast diamond marks an eligible cell. Fire fills only currently burning cells and the white circle marks the secondary ignition location. Meteorological wind FROM is converted to flow by adding 180 degrees modulo 360. Visual randomness uses a separate local state. The map can operate offline.

Stored time series are limited by the existing 96-snapshot history. Replay restores recorded fire footprints, intensity, resource positions and weather. Some per-cell fuel and moisture details are not archived at each step. Use the live inspector for current fuel diagnostics. Reports shows the most recent paired comparison for this browser session separately from saved reports and model evaluation. Print to PDF via the browser. Calibration curves use recorded holdout frequency bins only.

## Captured interface

- [Mission Control](../reports/screenshots/mission-control.png)
- Live simulation at [1366 x 768](../reports/screenshots/live-1366.png), [1536 x 864](../reports/screenshots/live-1536.png) and [1920 x 1080](../reports/screenshots/live-1920.png)
- [Focused fire front](../reports/screenshots/active-fire.png) and [next-step model probabilities](../reports/screenshots/ml-probability.png)
- [Presentation](../reports/screenshots/presentation.png)
- [Paired response](../reports/screenshots/wind-shift.png) and [containment results](../reports/screenshots/containment.png)
- [Reports and model diagnostics](../reports/screenshots/reports.png)

The screenshots use reduced motion and an isolated browser profile. The visual check uses saved model activation from the local registry. The separate browser smoke test trains in a temporary registry and does not replace that saved model.

## Part 4A matched dispatch study v1

From the repository root with the existing active Fusion model and dependencies, run the following with a fresh output directory name. The launcher refuses an existing directory. Historical reports remain the regression input.

~~~powershell
.\.venv\Scripts\python.exe -m backend.dispatch_benchmark dispatch-repeat
~~~

Evidence lives in reports/dispatch-v1. design.json records the inputs, model and exclusion list. runs.csv and runs.json contain individual results. summary.json includes overall and category means, medians, population SD, totals and paired comparisons. traces.json records the two failure cases. A continues the original optimised policy, B is adaptive and C uses AGNI Predictive Allocation. See ML_ASSISTED_DISPATCH.md and RESOURCE_OPTIMIZATION.md.

All 24 historical and 42 independent scenarios were eligible. They had active fire, working resources and feasible separate ignition sites. Historical A and B incremental burned, affected, resource, travel, containment and violation outcomes matched the archive. Independent seeds 410001 through 410042 fall outside the version 2 training generator range. Seven cases per category vary the failed unit across AG-01 through AG-06, disruption time across 10, 20, 30, 50 or 60 min, gust across 5, 8, 12, 15, 20 or 25 km/h and new fires between one and two. Variable winds turn again 30 and 70 minutes after disruption. The suite was fixed before measuring results. No subsequent policy tuning used these cases.

A common pre-shift simulation advances to disruption. Each branch receives identical terrain, agents, active cells, reversal, gust, failure and new fires before its own planning. Spread draws use the same key of scenario seed, absolute step, destination coordinates and source index plus 17. Skipping an edge cannot shift another edge's draw. The benchmark follows every branch for 120 more minutes. Additional area includes the new spots in affected area. Resource and travel differences subtract the pre-shift totals. Eight independent scenarios had both prior burn and spend. At minute 50 on 410006, 5 ha and 11.9 units were already lost. Checks cover monotonic burned cells and capacity, initial positions, movement budget and failed status.

| Suite | Policy | Burned total / extra ha | Affected total / extra ha | Extra units | Extra km | Contained | Mean min if contained | Mean coverage |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Regression | A | 97 / 97 | 420 / 318 | 377.2 | 294.32 | 19/24 | 76.3 | 76.8% |
| Regression | B | 53 / 53 | 318 / 216 | 363.2 | 221.27 | 21/24 | 61.9 | 85.0% |
| Regression | C | 121 / 121 | 473 / 371 | 659.6 | 213.52 | 18/24 | 88.3 | 89.6% |
| Independent | A | 481 / 433 | 1329 / 861 | 786 | 535.31 | 21/42 | 80.5 | 67.6% |
| Independent | B | 520 / 472 | 1367 / 899 | 767 | 497.04 | 23/42 | 78.3 | 69.7% |
| Independent | C | 564 / 516 | 1477 / 1009 | 1115.3 | 397.71 | 21/42 | 80.5 | 78.0% |

Every branch recorded zero additional violations. Failed capacity is the disabled inventory, separate from spending. Coverage averages the fraction of active components with a ready unit targeting a still-burning member, sampled at disruption and after active steps. It measures assignments, not effective suppression. Uncontained runs count as failures and have null time. Timing deltas only use jointly contained pairs, so they are subject to selection bias.

| Additional burn by category (ha) | A | B | C |
|---|---:|---:|---:|
| Historical normal | 5 | 3 | 13 |
| Historical dry and windy | 9 | 10 | 50 |
| Historical multi-ignition | 67 | 39 | 39 |
| Historical variable wind | 16 | 1 | 19 |
| Independent normal | 22 | 22 | 30 |
| Independent extreme dry | 45 | 77 | 101 |
| Independent strong wind | 34 | 37 | 47 |
| Independent variable wind | 18 | 7 | 20 |
| Independent multiple | 164 | 162 | 158 |
| Independent delayed | 150 | 167 | 160 |

C versus B on extra burned area had 2 wins, 4 ties and 18 losses on regression, averaging +2.83 ha (95% interval +1.54 to +4.38). Independent C versus B had 12/7/23 and +1.05 ha (-0.76 to +2.86). Independent C versus A had 15/5/22 and +1.98 ha (+0.09 to +4.57). B versus A had 14/11/17 and +0.93 ha (-0.38 to +2.52). Intervals use 2,000 percentile resamples of paired scenario differences with RNG seed 41. Positive deltas mean a larger raw value for the first named policy. Wins prefer higher containment and coverage, otherwise smaller values. Inventory, prior conditions and ML usage counts are diagnostics only. No multiplicity adjustment or field generalization is implied.

Average independent replans took 5.01 / 5.19 / 19.80 ms for A/B/C. C included 3.64 ms server inference and 0.66 ms matching on average. Regression replans took 5.62 / 5.47 / 25.13 ms. C includes feature creation, local HTTP and processing. Server timing includes frame construction and prediction. A and B measure the whole local planner including arrival estimates. All exclude cloning, agent execution, propagation and rendering. Means weight runs equally, averaging initial and active decisions within a run. Inference excludes skipped calls. Fixed execution order and machine load affect latency.

### Investigation of adaptive losses

Trace keys combine seed and policy. Cell index equals 64 times row plus column. The first frame is pre-shift and the second is the immediate replan. A positive spent field indicates a suppression attempt. Compare successive front lists, targets, ETA, positions, cumulative travel and capacity.

- 202603. At minute 10 A assigned AG-06 to 2329 and B redirected it to spot 1450. At minute 40 both spent 3.5 units. A suppressed at R36 C25 while B worked at R22 C42. B lost original cells 2329, 2392 and 2457 that tick. A eventually lost the spot alone. Reserving a unit for the isolated region appears to have delayed action at the original cluster. C lost four cells.
- 202611. A and B shared early targets and both lost 2521 by minute 50. At minute 60 A spent 3.5 through AG-06 at R35 C25. B used AG-06 at R38 C23 and AG-05 at R37 C22, leaving northern cells 2265 and 2266 burning. Both subsequently burned out under B. C lost seven cells. The later spatial tradeoff is consistent with different reinforcement priorities.

Neither trace establishes a constraint violation. No seed-specific exception was added. The regression tests check assignment stability, duplicate targeting, capacity, failed-unit lockout and independent replay. Higher coverage and less travel did not yield better overall damage or resource outcomes for C.

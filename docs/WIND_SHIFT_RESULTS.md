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

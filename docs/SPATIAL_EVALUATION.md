# Spatial forecast evaluation v1

[Metrics](../reports/forecast-v1/metrics.json) | [Per-scenario CSV](../reports/forecast-v1/evaluation.csv) | [Frozen realizations and design](../reports/forecast-v1/realizations.json)

## Protocol

Use 26 synthetic worlds seeded 610001 through 610026. The first six are development and the last 20 are evaluation. Each case varies wind direction, wind speed and humidity deterministically. Alternating cases add two starting sites. Each member starts at the same instant, using persistent weather, no scheduled events and no intervention. A 30-member ensemble uses seed 730001 plus the zero-based case index. The separate realization uses key 930001 plus the same index. The runner checks separation from the member keys and generates outcomes after forecasting.

Pool only fuel-bearing, initially unburned cells reachable through an eight-neighbour burnable path in at most 1, 3 or 6 steps. This removes distant easy negatives and already affected cells. Spatial IoU measures newly affected intersection divided by union. Empty union is undefined. Precision, recall, F1 and skill with zero denominators are undefined. PR-AUC is average precision and omitted without positives. Brier skill is relative to assigning zero spread probability. Neighbour predicts one for currently adjacent burnable cells and zero elsewhere. The active Fusion model is evaluated only at ten minutes using pre-action exposures. All metrics here concern simulated spread.

Choose the first maximum pooled development IoU per method and horizon over 0.01, 0.03, 0.05, 0.10, 0.15, 0.20, 0.30, 0.40, 0.50. The binary references use 0.50. The ensemble selected 0.05, 0.30 and 0.20. Fusion selected 0.05. The interactive region slider is independent.

| Minutes | Hits / eligible (actual positives) | Ensemble Brier | Zero Brier | Neighbour Brier | Skill | Ensemble IoU | Neighbour IoU | F1 | Average precision |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 22 / 419 | .0499 | .0525 | .9475 | .050 | .0821 | .0525 | .1518 | .0849 |
| 30 | 87 / 2017 | .0315 | .0431 | .1676 | .269 | .2390 | .1991 | .3858 | .3815 |
| 60 | 187 / 6415 | .0193 | .0292 | .0505 | .340 | .3279 | .3032 | .4939 | .4775 |

Zero spread had IoU zero at all three pooled horizons. Fusion scored .0478 Brier, .0870 IoU and .1493 average precision at ten minutes, ahead of the ensemble there. The eligible area and positive prevalence change by horizon. Falling Brier scores do not imply longer forecasts are easier for the same cells.

| Minutes | Burned MAE ha | Affected MAE ha | Matched arrivals | Arrival MAE min | Missed / false arrivals | Burn P10-P90 coverage |
|---|---:|---:|---:|---:|---:|---:|
| 10 | 0 | .763 | 22 | 0 | 0 / 296 | 100% |
| 30 | 0 | 1.512 | 85 | 6.59 | 2 / 492 | 100% |
| 60 | .547 | 3.193 | 182 | 12.87 | 5 / 883 | 95% |

Arrival pairs require at least one ensemble hit and observed ignition. A false arrival means at least one member reached a cell absent in the single realization, even below the classification cutoff. Ten-minute timing error is structurally zero when both arrivals fall in the first interval. Mean wall time for the entire three-horizon ensemble was 1474 ms per evaluation scenario. Burned errors use expected area against the realization. Interval coverage measures the fraction of scenarios inside the inclusive burned-area range. Early zero losses and small sample size limit its interpretation.

## Reproduce in a fresh evidence directory

From the project root with the trusted active model and local dependencies installed, choose an unused directory. The original run used TypeScript compiled to JavaScript inside the workspace because the sandbox blocked the tsx launcher's user lookup. The commands below use the same source directly via tsx.

~~~powershell
New-Item -ItemType Directory reports/forecast-repeat
Push-Location frontend
node --import tsx spatial-eval.mjs ../reports/forecast-repeat/realizations.json
Pop-Location
.\.venv\Scripts\python.exe -m backend.forecast_eval reports/forecast-repeat
~~~

Timings vary. Models are loaded from the local active registry. No official data or real wildfire observations were used. One realization per world, shared generator assumptions and spatial dependence limit generalization.


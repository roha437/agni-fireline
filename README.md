# AGNI | Wildfire Intelligence and Autonomous Containment

**Ooty Hacks 2026 · Mission 01, The Fireline**

How should six firefighting units respond when the wind reverses, a unit fails and another fire starts? AGNI lets a judge interrupt a running incident, compare two responses from the same damaged landscape and inspect why individual units moved. It measures what burned, how quickly fires were contained and what the response cost.

AGNI is a local research simulator. All reported incidents are synthetic. The organizers' core datasets were unavailable. See [requirements and gaps](docs/PROBLEM_STATEMENT_COMPLIANCE.md).

## Run locally on Windows

Use Python 3.12 and Node.js 24. From a fresh checkout in PowerShell, install the dependencies once. Skip installation on an already configured demo machine.

~~~powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci
~~~

From the repository root, start the local API in one terminal.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn backend.agni_api:app --host 127.0.0.1 --port 8000
~~~

Start the frontend in a second terminal.

~~~powershell
npm.cmd --prefix frontend run dev
~~~

Open [AGNI](http://127.0.0.1:3000). Keep synthetic simulation enabled. Check [API health](http://127.0.0.1:8000/api/health) and [active model](http://127.0.0.1:8000/api/ml/models). No cloud service or API key is required. The simulation, local planners and ensemble run offline after installation.

The demo machine uses a local registry under `models/runs`. A source checkout may lack these artifacts. Keep the existing trusted registry for the demo. On a fresh installation, use [AI Research Lab training and activation](docs/DEMO_GUIDE.md) if no learned model is available. ML dispatch pauses when a required prediction fails. Choose local dispatch explicitly to continue.

## Three things to try

1. **Predictive Intelligence** — Run 30 futures, switch between +10, +30 and +60 minutes, then inspect a region. With the initial synthetic scene, forecast seed 417 and no future suppression, the [measured example](reports/forecast-v1/runtime.json) gave 11.13 ha expected affected and 5.13 ha expected burned at +60 minutes. The middle 80% burned-area range was 3–7 ha. This describes variability among simulated futures.
2. **Live Simulation** — Advance once with Predictive Optimised. Trigger Wind Shift with the default +12 km/h. The wind reverses, one resource remains offline and a secondary ignition appears. Run both branches. Compare additional losses and travel while retaining prior damage, resource spending and movement history.
3. **Strategy Comparison** — Choose 2-way and compare a local planner with AGNI Predictive Allocation. Inspect its probability, coverage, cost and travel reasoning. Switching the map overlay leaves dispatch policy unchanged.

## Architecture

~~~mermaid
flowchart LR
  UI[React and Zustand] --> Engine[TypeScript simulator]
  Engine --> Map[Canvas maps and metrics]
  Engine --> Local[Local planners and A*]
  Engine -->|Snapshot| Worker[Ensemble worker]
  Worker -->|Aggregate horizons| UI
  Engine -->|Exposed cells| API[FastAPI prediction]
  Registry[Local model registry] --> API
  API -->|Next-step probabilities| UI
  API -->|Optional ML targeting| Dispatch[Predictive allocator]
  Dispatch --> Engine
  Engine --> Export[Node scenario export]
  Export --> Train[Python training and evaluation]
  Train --> Registry
  Tables[CSV or JSON imports] --> QA[pandas quality checks and preprocessing]
~~~

React, TypeScript, Vite, Zustand and Canvas provide the interface. FastAPI serves local inference and data workflows. NumPy, pandas, scikit-learn and XGBoost support experiments. See [architecture and state flow](docs/ARCHITECTURE.md).

### Data and predictive intelligence

- The [import pipeline](docs/DATASET_DOCUMENTATION.md) checks five tables, converts supported units, removes exact duplicates, fills selected gaps and joins spatial identifiers. Weather is aligned to ten-minute intervals. External tables support inspection and preprocessing. The reported models use separate simulator exports.
- **Environmental ignition susceptibility** is a heuristic index of conditions conducive to ignition. Independent historical starts and surveyed negative observations were unavailable. The index has no calibrated event probability.
- **Next-step propagation** estimates ignition of exposed unburned neighbours within ten minutes. Seeded terrain and weather scenarios supply supervised outcomes. Entire scenarios split 50/10/20/20 across training, calibration, validation and test. Features describe fuel, moisture, elevation, wind alignment, active neighbours and suppression. Logistic regression, random forest, histogram gradient boosting and XGBoost compete using validation Brier score. Raw, sigmoid and eligible isotonic probabilities are compared. The reported experiments used no bootstrap augmentation.
- **AGNI-Fusion** blends a learned estimate with physics using a validation-fitted weight. The 50-scenario winner combined 78.01% physics and 21.99% logistic regression. Test Brier was 0.075175 against 0.082518 for training prevalence, with average precision 0.2685. Physics alone won the separate 100-scenario experiment. See [methodology](docs/ML_METHODOLOGY.md) and [model results](docs/MODEL_EVALUATION.md).
- **Multi-horizon forecasts** replay the existing simulator on independently seeded clones with persistent weather. The worker aggregates first ignition, active fire, affected and burned frequencies, arrival conditional on ignition and area percentiles. Future intervention is optional for supported local policies.

### Fire dynamics and coordination

The 64 × 64 grid covers 40.96 km². Each 100 m cell spans one hectare. Every ten minutes, local slope, wind alignment, vegetation, moisture, atmospheric conditions, intensity and suppression influence stochastic spread to eight neighbours. Simultaneous updates prevent cascades through newly ignited cells within an interval.

Agents obey movement, terrain, capacity, suppression radius and cooldown limits. A* checks routes. Wind Shift compares original planning, adaptive two-region allocation and optional ML-assisted matching across connected fronts. The latter balances threatened area, intensity, coverage, travel, affordable suppression, resource cost and assignment retention. See [objective and constraints](docs/RESOURCE_OPTIMIZATION.md).

## Measured response trade-offs

The [matched dispatch study](docs/WIND_SHIFT_RESULTS.md) ran three policies for 120 minutes after each of 66 disruptions. All 198 runs recorded zero additional constraint violations. Area, resource and travel figures below are incremental totals.

| Suite | Policy | Burned ha | Affected ha | Contained | Units spent | Travel km |
|---|---|---:|---:|---:|---:|---:|
| Historical | Original | 97 | 318 | 19/24 | 377.2 | 294.32 |
| Historical | Adaptive | 53 | 216 | 21/24 | 363.2 | 221.27 |
| Historical | ML | 121 | 371 | 18/24 | 659.6 | 213.52 |
| Independent | Original | 433 | 861 | 21/42 | 786.0 | 535.31 |
| Independent | Adaptive | 472 | 899 | 23/42 | 767.0 | 497.04 |
| Independent | ML | 516 | 1009 | 21/42 | 1115.3 | 397.71 |

On independent cases, adaptive contained the most fires and spent the fewest units. Original lost the least area. ML covered the most fronts (78.0%) and travelled least, but incurred the most damage and spending. [Per-run evidence](reports/dispatch-v1/runs.csv) includes failed inventory, timing and unresolved containment.

## Verify

Run from the repository root. Browser checks use the production build and local Microsoft Edge. The smoke test uses an isolated temporary model registry.

~~~powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -v
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m backend.tests.browser_smoke
.\.venv\Scripts\python.exe -m backend.tests.visual_check
~~~

## Scientific limits and next steps

The simulator supplies the labels and part of the predictor. Agreement with its rules cannot establish field accuracy. New data would require spatial registration, time alignment, independent ignition labels, validation on held-out incidents and operational review. Future dispatch studies should estimate the benefit of suppression before burnout and test policies on fresh scenarios. See [limitations](docs/ASSUMPTIONS_AND_LIMITATIONS.md) and [AI disclosure](docs/AI_DISCLOSURE.md).

## Forecast evidence and demo materials

The [spatial study](docs/SPATIAL_EVALUATION.md) used six development and twenty held-out synthetic worlds. Ensemble Brier scores were 0.0499, 0.0315 and 0.0193 at 10, 30 and 60 minutes. Corresponding IoU was 0.082, 0.239 and 0.328 on new affected cells. Fusion scored 0.0478 Brier at 10 minutes. Candidate sets change across horizons. The [forecast guide](docs/MULTI_HORIZON_FORECASTING.md) explains worker isolation and assumptions. See [susceptibility](docs/INITIAL_IGNITION.md), [uncertainty](docs/FORECAST_UNCERTAINTY.md), [presentation and Q&A](docs/JUDGE_PRESENTATION.md) and [demo screenshots](reports/final-demo/).

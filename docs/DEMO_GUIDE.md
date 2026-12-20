# Windows demo

Use the existing environment and frontend dependencies. Stop any old AGNI servers in their own terminals with Ctrl+C. From the repository root start the backend in one PowerShell window.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn backend.agni_api:app --host 127.0.0.1 --port 8000
~~~

Start the frontend in another.

~~~powershell
npm.cmd --prefix frontend run dev
~~~

1. Open http://127.0.0.1:3000 and keep the local synthetic simulation enabled. Settings should point to http://127.0.0.1:8000.
2. Open AI Research Lab. Confirm Python ML connected. On Synthetic Generator use synthetic-42, Generate CSV bundle, Inspect quality and Preprocess. The existing offline generator is separate.
3. Open Model Training. Use all, compare, grid, F1, 50 scenarios, 12 steps and seed 202642. Leave bootstrap unchecked for replication. Start training and inspect the job log. Use 100 scenarios and 202643 for the larger experiment. Models are saved only after successful completion.
4. Open Evaluation. Select agni_fusion with 50 scenarios. Inspect validation ranking, Evaluate & inspect importance, Predict saved example, then Export JSON. The AGNI-Fusion tab shows the learned blend. Select Activate for map. Models are never automatically activated. The 100-scenario winner is physics and can be activated separately.
5. Open Live Simulation. Turn on ML probability. Read the active version, time and exposed count. Select a colored neighbor to inspect its probability. Unshaded cells are ineligible. Advance one step, change weather or ignite a new cell and watch the batch refresh.
6. While the local fire is active after one step, select Trigger Wind Shift. Choose ML probability in the comparison. Step both branches. Check the shared reversal, gust, new spot, disabled unit, preserved consumption and burned area. Export JSON before keeping the adapted run.
7. To demonstrate graceful failure, stop the backend and step again. The model status reports an error while the TypeScript simulation continues. Restart FastAPI and toggle the layer to refresh.

## Verification

~~~powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
(Invoke-RestMethod http://127.0.0.1:8000/api/ml/models).models | Select-Object name,version,id
.\.venv\Scripts\python.exe -m pytest backend/tests -v
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m backend.tests.browser_smoke
~~~

The optional smoke test uses installed Microsoft Edge headlessly, a temporary profile, an ephemeral loopback server and a separate model registry. It submits the default 50-scenario experiment, waits for completion, activates the winner, requests a prediction and checks the live and paired forecast statuses. Cached simulation data can be reused. The real registry remains unchanged.

## Presentation controls

In Live Simulation, Present enters the full display. Exit presentation restores navigation. Inspector toggles the environment editor. Guide opens a short manual walkthrough. Use Focus fire to frame a small fire, Home to fit, arrows and Enter to inspect grid cells, and the Cell grid button to show boundaries. Wind flow controls arrows and particles. Forecast diamonds use blue below 5%, amber from 5% up to 15% and red at or above 15%. Predictions are advisory.

The comparison shares one zoom and pan state. Wheel or drag either map and select Fit both to reset. Select None, Heuristic risk or ML probability. Export CSV or JSON before Keep adapted run & exit. Reports & History displays the last paired comparison, separate model evidence, and time series after Save current report. See [benchmark and definitions](WIND_SHIFT_RESULTS.md).

To regenerate the screenshots after building, activate an existing version 2 model and run the following command with Edge installed.

~~~powershell
.\.venv\Scripts\python.exe -m backend.tests.visual_check
~~~

## Part 4A dispatch demo

Use the startup commands above. Skip training. Keep synthetic mode and verify the active model is agni_fusion 2-d901a371. In Live Simulation select AGNI Predictive Allocation and Next step. Expand its summary to see actual targets, next-step peak neighbour probabilities, ETA, costs and selection reasons. Toggle the advisory layer separately. Stop Python to see dispatch pause on a required batch. Select Use local optimised to proceed offline.

For the original challenge use Predictive Optimised, step once and trigger Wind Shift with defaults. For a matched predictive comparison open Stress, choose adaptive or original versus AGNI Predictive, select a failure, gust and one to four new fires. Zero means current time. A future minute simulates intermediate steps. Leave the first site blank or enter zero-based row,col at least 16 cells from burning cells. Close Stress and trigger. White rings mark spots and amber marks the failed unit. Run or step both, export and keep the right branch. Strategy Comparison also supports AGNI in 2-way mode.

For repeatable delayed losses inspect seed 410006 in reports/dispatch-v1/runs.csv and reproduce with the benchmark command in WIND_SHIFT_RESULTS.md. The default live ignition pattern can be contained before a delayed shift.

## Final judging route

Start with a fresh browser profile, the local synthetic engine, seed 202601, Predictive Optimised and T+0. Skip training. Confirm the active model in the lab.

1. Open Predictive Intelligence, Full screen, physics without future suppression, seed 417 and 30 futures. Run once. Compare +10, +30 and +60. At +60 use Inspect peak cell, then switch to Arrival time and Uncertainty. Show the separate environmental index and the ML next-step layer.
2. Return to Live Simulation. Click Next step once, Focus fire and ML probability. Keep the default +12 km/h and local comparison. Trigger Wind Shift. Select ML probability in the dialog and Compare shift risk. The verified 10-pair synthetic outlook moved from 12.2 to 16.3 expected affected hectares at +60, with 20 new cells crossing the 20% threshold. It used both snapshots at minute 10. This is a combined event under frozen future intervention.
3. Run both, inspect containment and resource differences, export, then Keep adapted run. On historical 202601 both local policies contained in 50 additional minutes with zero extra burnout. Use the independent totals to discuss differences across many incidents.
4. Open Strategy Comparison, 2-way, select D / AGNI ML and Step +10 min. Inspect a decision. Show Reports and the independent benchmark. For an offline backup choose the local planner and 10-member physics forecast. See the [timed script](JUDGE_PRESENTATION.md) and [rendered fallback](../reports/final-demo/).

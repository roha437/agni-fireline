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

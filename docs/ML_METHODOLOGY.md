# Ten-minute propagation experiment

~~~powershell
.\.venv\Scripts\python.exe -m backend.ml.train
.\.venv\Scripts\python.exe -m pytest backend/tests -v
npm.cmd --prefix frontend test
.\.venv\Scripts\python.exe -m uvicorn backend.agni_api:app --host 127.0.0.1 --port 8000
~~~

The CLI runs the grid experiment. NumPy samples 15 distinct simulation seeds from master seed 42. Node loads the existing TypeScript engine with esbuild. Each run has its own terrain, static weather, three burnable starting sites and up to 12 no-intervention steps. Temperature ranges from 25 to 41 C, humidity 12 to 50 percent, wind 5 to 54 km/h and base moisture 0.09 to 0.32. Training generates fresh runs in memory independently of the CSV demonstration presets.

Each row is a currently unburned cell with fuel and at least one burning eight-neighbor. The label is whether it burns next step under the engine's seeded stochastic spread draws. Neither imposed ignitions nor heuristic risk scores are targets. Current intensity and eligibility come from each frame. Terrain and unburned fuel characteristics stay fixed in these runs.

## Predictors

* slope and aspect are terrain degrees. uphill is the maximum destination minus source elevation divided by edge distance.
* windEast and windSouth are speed times negative sine and cosine respectively of the FROM angle in radians, with south positive. windAlignment is the largest dot product of unit flow and source-to-target directions.
* temperature and humidity use Celsius and percent. moisture is fuel moisture fraction, dryness its complement and fuel the remaining load times dryness.
* density is local vegetation fraction and neighborDensity averages surrounding cells excluding the destination.
* activeCount counts burning neighbors, intensity sums their current intensities and distance is nearest burning center distance in metres.

## Selection

The default split holds out floor(N/5) seeds each for validation and test. Group K-fold instead combines the first two partitions for development, fits fold-local transformations and refits on development. Test seeds remain separate. Optional positive bootstrap resampling to parity occurs only inside fit. Balanced weighting uses inverse class frequency or the negative/positive ratio in XGBoost.

Compare standardized logistic regression, random forest and CPU XGBoost by lowest mean validation Brier score. Grid adds a second regularization or tree depth. Random search samples one alternative per family. Holdout mode refits the winner on training alone. The registry stores candidate validation results and the selected model's in-sample and test metrics. Only the winner receives a test evaluation. Logistic importance is absolute standardized coefficient magnitude, tree importance uses the estimator's native values.

## HTTP interface

Open http://127.0.0.1:8000/docs for request types and constraints. All routes below use /api. Errors include code, message and UTC timestamp.

* GET health lists capabilities. POST data/synthetic/generate accepts {"seed":42}. GET data/quality takes datasetId as query parameter. POST data/preprocess accepts {"datasetId":"synthetic-42"}. All return DatasetQuality plus before, after and table counts.
* POST ml/train accepts {} or TrainingConfiguration with datasetId synthetic, targetVariable propagation, modelType all or a supported family, group_holdout or group_kfold, optional scenarios, steps and augment. Empty selectedFeatures means all. POST data/augment submits the same job with training bootstrap enabled. Unsupported targets, splits and sources return 422.
* GET ml/training/{jobId} and POST ml/training/{jobId}/cancel return TrainingJob. Progress counts finished scenario exports, candidate fits and final evaluation/save. Cancellation takes effect between work units before saving. Completed jobs add modelId.
* GET ml/models returns ModelRegistry including features, example input, groups, counts and candidates. POST ml/models/activate and POST ml/evaluate take {"modelId":"ID"} and return registry and saved test ModelEvaluation respectively. GET ml/compare lists saved test evaluations. GET ml/feature-importance takes optional modelId and returns feature/importance pairs.
* POST ml/predict accepts optional modelId (defaults to active) and rows, an array of exact feature dictionaries. Response includes modelId, datasetSource and probabilities in input order. Use only eligible rows with the documented units.

~~~powershell
$api = 'http://127.0.0.1:8000/api/ml'
$m = (Invoke-RestMethod "$api/models").models[0]
$body = @{modelId=$m.id; rows=@($m.example)} | ConvertTo-Json -Depth 5
Invoke-RestMethod "$api/predict" -Method Post -ContentType application/json -Body $body
~~~

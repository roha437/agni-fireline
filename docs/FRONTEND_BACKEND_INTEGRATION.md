# Local Python ML with TypeScript simulation

React keeps its existing navigation, local tick loop and simulation service. AI Research Lab uses the configured backend URL independently. Keep demo mode on. The Python server accepts localhost and 127.0.0.1 frontend origins on port 3000. Run a single worker on 127.0.0.1:8000. See /docs for Pydantic limits. Errors carry code, message and timestamp.

## API extensions

- GET /api/health returns trainingAvailable, dataAvailable, simulationAvailable and initialIgnition. Simulation remains local.
- POST /api/data/synthetic/generate takes {"seed":42}. GET /api/data/quality?datasetId=synthetic-42 previews cleaning. POST /api/data/preprocess takes {"datasetId":"synthetic-42"}. All return DatasetQuality with before, after and table statistics. The CSV bundle is independent of the labelled experiments.
- POST /api/ml/train accepts the following example. POST /api/data/augment submits the same job with training-only positive resampling.

~~~json
{
  "experiment":"calibrated",
  "modelType":"all",
  "datasetId":"synthetic",
  "targetVariable":"propagation",
  "validationMethod":"group_holdout",
  "scenarios":50,
  "steps":12,
  "randomSeed":202642,
  "selectedFeatures":[],
  "compareWeights":true,
  "classWeights":"none",
  "searchStrategy":"grid",
  "thresholdPolicy":"f1",
  "hyperparameters":{"maxDepth":5,"nEstimators":60,"regularization":1,"learningRate":0.08,"subsample":0.9}
}
~~~

Supported families are all, logistic_regression, random_forest, xgboost, hist_gradient, agni_fusion and physics. Empty selectedFeatures selects all ML columns. For a specified weight use compareWeights false and classWeights balanced or none. TrainingJob includes jobId, status, progressPct, elapsedSec, logs, trainingSamples, validationSamples and modelId on success. Progress counts completed exports, candidate fits and final evaluation/save, so it is not a time estimate. GET /api/ml/training/{jobId} polls status. POST /api/ml/training/{jobId}/cancel cancels between work units before saving. A browser session remembers the last job for each URL.

- GET /api/ml/models returns activeModelId, models and evaluations. Version 2 metadata adds groups, scenarioConfigs, sourceHash, counts, candidates, thresholds, thresholdMetrics, selection, example and features. POST /api/ml/models/activate and POST /api/ml/evaluate take {"modelId":"ID"} and return the registry or saved test metrics. GET /api/ml/compare lists test evaluations. GET /api/ml/feature-importance?modelId=ID returns an array or null. JSON export downloads the selected metadata with measurements and provenance.
- POST /api/ml/predict takes rows (1-4096 dictionaries of finite numbers) and optional modelId. Exact feature keys are required by default. With exposure true, the worker sends all shared predictors and the server selects the saved model's required subset. Response fields include modelId, name, version, datasetSource, horizonMin and probabilities in input order. Omitted modelId requires explicit activation. Legacy artifacts support exact example prediction only.

## Live behavior

A dedicated worker receives the current grid, agents, weather and configuration, leaving history and logs behind. It computes features and submits one request per exposed batch. Changes to the live state invalidate the displayed results. Abort signals, sequence numbers and state identity checks prevent superseded results from appearing. The canvas uses an internal -1 sentinel for unscored cells and preserves scored zero. Display bands are fixed visual guides at 5% and 15%, separate from fitted thresholds. The inspector labels heuristic risk separately.

The ML layer disables conflicting heuristic overlays. Backend errors, missing models, replay and unavailable inputs display status without heuristic substitution. Return to live mode or toggle the layer to retry. Wind Shift can show advisory forecasts for both branches. Neither allocation path consumes model output.

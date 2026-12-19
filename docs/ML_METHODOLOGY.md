# Propagation research protocol

## Audit of the first experiment

The first experiment used three starting fires per seed, constant weather, no intervention and the TypeScript engine's stochastic ten-minute outcomes. It retained all exposed unburned destinations and sampled no remote negatives. Training contained 242 positives in 3,885 exposures. Train, validation and test seeds were separate. The optional bootstrap duplicated positives only during fitting. The major probability problem was balancing rare positives without correcting the fitted probabilities. Selection used validation Brier but the decision cutoff stayed at 0.5. The first test is now development evidence.

The original Python extractor relied on static initial cells plus current fire intensity and weather. That approximation did not model changing suppression. The old prediction endpoint relied on callers supplying correctly engineered features. Legacy jobs and the original model remain available for reproduction and exact input predictions. Live exposure batches require the shared version 2 pipeline.

## New experimental unit

An observation is one unburned fueled destination next to at least one of eight currently burning neighbors. Each destination appears once per interval even with multiple sources. Exhausted, suppressed, already burning and distant cells are excluded. The target is the destination entering burning state ten minutes later through ordinary propagation. All positive and negative exposures are retained. Imposed ignitions only initialize the runs. No initial ignition classifier exists.

Both browser and Node import frontend/src/simulation/exposures.ts. It uses the same cloned deterministic preparation as advanceSimulationStep. This handles known scheduled weather, dispatch and agent operations before computing exposure. Unannounced changes require a refresh. Scheduled new ignitions or sensor loss pause the overlay for the crossing interval. Outcomes are collected in backend/export.cjs only after feature extraction. Neither hashes, seeds, coordinates, labels, future draws, future fire masks, heuristic risk nor predicted arrival times are predictors.

Whole simulated worlds share one partition each. Independent terrain seeds reduce spatial leakage but common generator templates remain a source of dependence. Repeated cell observations within a run stay together. New seeds are sampled without replacement from [2^30,2^31), outside the old range. For multiples of ten the split is 50% training, 10% calibration, 20% validation, 20% test. Separate master seeds 202642 and 202643 yielded disjoint sets. Neither test set enters calibration, model fitting, threshold choice or blending.

## Features

- elevation in metres, slope and downslope compass aspect in degrees. uphill is maximum destination minus source elevation divided by separation.
- windSpeed is km/h. windEast and windSouth multiply speed by negative sine and positive cosine of meteorological FROM bearing. windAlignment is maximum directional cosine toward the destination. downwind sums positive cosine times source intensity.
- temperature in Celsius, humidity in percent, moisture as fraction, dryness as complement, fuel as remaining load times dryness, density as local vegetation fraction.
- neighborDensity averages adjacent densities. connectivity is the fraction of neighbors with remaining fuel. moistureGradient subtracts adjacent mean moisture from local moisture.
- activeCount counts surviving adjacent sources after deterministic suppression. intensity sums their current intensities. newFront counts those ignited at the current clock time. distance is minimum center separation in metres. With no surviving source, distance, alignment and uphill use zero alongside activeCount zero. suppression is destination damping strength.
- physics comes from the engine edge rule and is excluded from learned inputs. See AGNI_FUSION.md.

## Selection

The CLI compares all four statistical families, unweighted and balanced, with two parameter settings each. Grid searches regularization 1 and 0.25 for standardized logistic regression or depth 5 and 3 for trees. Defaults use 60 estimators, learning rate 0.08, XGBoost subsample 0.9 and L2 penalty 1. Random mode substitutes a seeded alternative. HistGradientBoosting disables internal early stopping. Native thread pools are limited to two during fitting. Optional bootstrap resamples only training positives to parity. No bootstrap was used for the reports.

A logistic sigmoid is fitted on clipped logits of calibration predictions. Isotonic regression requires at least 1,000 calibration exposures and 50 of each class. Raw scores compete equally. Minimum validation Brier chooses the ML branch. The all-family search then compares that branch, physics and the validation-fitted blend. Constant training prevalence is a reference. A user-requested single family restricts selection. The winner stays fitted on the original training partition.

Thresholds maximize validation F1, F2 or F0.5 (precision-oriented), preferring higher thresholds on ties. API thresholdPolicy selects f1, f2 or precision. Validation candidate classification uses 0.5 for comparison. The test uses the selected policy. PR-AUC uses average precision. Brier skill is one minus mean squared probability error divided by the error of training prevalence on the same split. Reliability bins are equal width 0.1 and empty bins are omitted. Undefined metrics return null. Scenario uncertainty is a percentile interval for equal-scenario mean Brier from 2,000 seeded bootstrap resamples of whole test scenarios.

## Reproduction

Run from the repository root with the existing Python environment and Node dependencies. Each command saves a new experiment ID. Replaying the reports is replication, not a new independent test.

~~~powershell
.\.venv\Scripts\python.exe -m backend.ml.train
.\.venv\Scripts\python.exe -c "from backend.ml.train import Config,train; print(train(Config(scenarios=100,randomSeed=202643,searchStrategy='grid'))['id'])"
.\.venv\Scripts\python.exe -c "from backend.ml.train import Config,train; print(train(Config(experiment='legacy',scenarios=15,randomSeed=42,searchStrategy='grid'))['id'])"
~~~

The pipeline uses NumPy, pandas, scikit-learn, XGBoost, joblib and threadpoolctl. The browser and Node share TypeScript simulator code. See backend/requirements.txt, frontend/package-lock.json and DEMO_GUIDE.md.

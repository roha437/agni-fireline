# Synthetic benchmark, master seed 42

Run 73fb5ed172e04e6f9afeef0c1447e435 used 9 training scenarios (242 positives in 3,885 exposures), 3 validation (130 in 1,642) and 3 test (85 in 1,214). All used balanced weights with no augmentation.

| Candidate | Validation Brier |
|---|---:|
| Logistic regularization 1 | 0.28076 |
| Logistic regularization 0.25 | 0.28150 |
| Forest depth 5 | 0.20667 |
| Forest depth 3 | 0.23290 |
| XGBoost depth 5 | 0.17063 |
| XGBoost depth 3 | 0.22389 |

XGBoost with 60 trees, depth 5, learning rate 0.08, subsample 0.9 and L2 penalty 1 won on validation. Final fit took 0.0872 seconds. Batch inference averaged 0.00316 ms per row excluding export and HTTP. Timings vary.

At threshold 0.5 the test confusion matrix was [[859,270],[53,32]] with actual rows and predicted columns in negative, positive order. Accuracy 0.73394, precision 0.10596, recall 0.37647, F1 0.16537, ROC-AUC 0.66040, PR-AUC (average precision) 0.10132, Brier 0.15658 and log loss 0.46799. Undefined metrics return null. Spatial forecasts were not evaluated.

A constant probability equal to training prevalence would score approximately 0.0652 Brier on this test set. The weighted model ranks some exposures above chance but produces poor probability estimates and many false alarms. Evaluate calibration on independent development scenarios before interpreting scores as frequencies. Three test scenarios cannot establish generalization.

## Part 2 independent experiments

The original results above are development evidence. Two new experiments used different master seeds, distinct terrain seeds and four disjoint scenario partitions. The [50-scenario report](../reports/experiment-d901a3711c7f45f89729a06efea89a7e.json) and [100-scenario report](../reports/experiment-b34211421fcf4a81a3163c80d15d456e.json) contain all candidate settings, validation scores, reliability bins, per-scenario errors and the locked test result. The second run used the same search procedure. Only the selected configuration in each run received a test evaluation.

| Sample count (positives) | 50 runs | 100 runs |
|---|---:|---:|
| Training | 7,646 (560) | 18,090 (1,185) |
| Calibration | 1,214 (80) | 3,050 (199) |
| Validation | 3,560 (241) | 5,963 (413) |
| Test | 4,248 (384) | 8,031 (505) |
| Total | 16,668 (1,265) | 35,134 (2,302) |

### Best validation Brier by family

| Model | 50 runs | 100 runs |
|---|---:|---:|
| Training prevalence | 0.063145 | 0.064478 |
| Logistic regression | 0.059764 | 0.060063 |
| Random forest | 0.060073 | 0.060715 |
| XGBoost | 0.060102 | 0.060477 |
| Histogram gradient boosting | 0.060078 | 0.060213 |
| Physics | 0.059395 | 0.058719 |
| AGNI-Fusion | 0.059363 | 0.058719 |

In the second experiment raw balanced XGBoost predicted mean probability 37.83% against validation prevalence 6.93%. Its Brier score was 0.178768. Sigmoid reduced this to 0.060967 and isotonic to 0.060903. Unweighted raw XGBoost scored 0.060477. This supports a substantial class-weighting distortion. It does not isolate the cause of every previous error.

Across the unweighted ML candidates the best raw, sigmoid and isotonic Brier scores were 0.059764, 0.059924 and 0.060026 in the first run, then 0.060097, 0.060063 and 0.060213 in the second. Post-hoc calibration did not consistently improve unweighted candidates.

### Locked test results

| Metric | 50 / Fusion | 100 / Physics |
|---|---:|---:|
| Test prevalence | 9.04% | 6.29% |
| Accuracy | 77.68% | 88.52% |
| Balanced accuracy | 67.09% | 59.88% |
| Precision | 21.22% | 19.83% |
| Recall | 54.17% | 27.13% |
| F1 | 0.3050 | 0.2291 |
| F2 | 0.4134 | 0.2527 |
| ROC-AUC | 0.7428 | 0.7339 |
| Average precision | 0.2685 | 0.1773 |
| Brier | 0.075175 | 0.055804 |
| Training prevalence reference | 0.082518 | 0.058934 |
| Brier skill | 8.90% | 5.31% |
| Log loss | 0.26915 | 0.21239 |
| False-positive rate | 19.98% | 7.36% |
| False-negative rate | 45.83% | 72.87% |
| Confusion matrix | [[3092,772],[176,208]] | [[6972,554],[368,137]] |
| Validation F1 cutoff | 0.12606 | 0.14480 |
| Validation F2 cutoff | 0.09167 | 0.08540 |
| Validation F0.5 cutoff | 0.12606 | 0.24737 |
| Macro Brier (95% scenario bootstrap) | 0.05663 (0.03718-0.07465) | 0.05004 (0.04313-0.05626) |

The 50-run winner used unweighted logistic regression blended with physics. Its ML fit took 0.0143 s. Batch scoring took 0.000459 ms/row. The 100-run winner used physics alone with no training duration or learned importance. Retrieving its precomputed probabilities took 0.000014 ms/row. These timings exclude feature extraction, dispatch, export and HTTP. Full experiment wall times were 2.97 and 28.43 seconds respectively with different cache conditions.

The 100-run blend selected alpha 1.0. Physics is the simpler tied winner. The 50-run advantage of Fusion on validation was small. The results do not establish that the blend generalizes better. Absolute scores cannot be compared directly across runs because environments, test prevalence and thresholds differ. The high missed-event rate is a limitation even where accuracy looks strong.

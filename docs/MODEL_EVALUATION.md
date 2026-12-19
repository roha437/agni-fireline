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

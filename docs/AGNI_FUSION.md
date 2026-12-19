# AGNI-Fusion

For each current destination, the engine stages deterministic events, dispatch, movement and suppression on a clone. For each remaining burning neighbor, spreadProbabilityBetween supplies the edge probability. The engine uses source intensity before the fuel buffer is committed, including the last spread opportunity for a source burning out this step. A newly ignited destination cannot spread again during the same interval.

The baseline assumes independent uniform edge trials, an approximation to the simulator's keyed pseudo-random draws. The probability of one or more ignitions is one minus the product of (1 - edge probability) over all sources. A destination with no surviving source gets zero physics probability. The estimator never inspects the draws.

Let P be the physics vector and M the selected ML probability vector. The final probability is M + alpha times (P - M). Over validation scenarios, minimize squared error by clipping dot(P - M, y - M) / dot(P - M, P - M) to [0,1]. Identical components use zero. Equal validation scores prefer the standalone physics baseline in the all-model comparison.

In the first run the learned component was an unweighted logistic regression using environmental and fire-front features. Its weight was 21.99%. Physics supplied the other 78.01%. The validation advantage was about 0.000032 Brier. In the second run alpha reached 1.0, eliminating the learned contribution. There is no demonstrated consistent advantage over the generating mechanism.

The interface displays the selected model, branch and weight. Feature importance describes only the learned branch. Standardized logistic coefficients are absolute values. Tree ensembles use native importance where available. These values do not establish causal effects. A physics-only model has no learned importance or training duration.

All forecasts are advisory. Neither strategy reads them, and the two Wind Shift branches retain their matched engine inputs. This experiment measures agreement with synthetic rules and has no field validation.

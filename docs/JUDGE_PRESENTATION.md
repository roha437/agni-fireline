# AGNI judge presentation

## 30-second pitch

What happens when the wind reverses, a crew goes offline and a second fire starts at once? AGNI lets us replay that decision from the same instant, with the same damage and remaining resources. Six autonomous units plan routes while a physics simulator and a learned model estimate spread. I can show where the strategies disagree, what they cost, and why the policy that travelled least still lost more hectares in synthetic testing.

## Ten slides

| Slide | On screen | Point to make |
|---|---|---|
| 1. AGNI — Wildfire Intelligence and Autonomous Containment | Mission Control and the synthetic label | Ask what changes when a plan fails halfway through a fire. |
| 2. The wildfire problem | Fire, exposed neighbours and a distant unit | Wind, terrain and travel delay make a locally attractive target costly elsewhere. |
| 3. Proposed solution | Observe → forecast → assign → simulate → compare | One snapshot supports both prediction and a controlled policy experiment. |
| 4. System architecture | React and Zustand → TypeScript engine → canvas and worker. The client also calls FastAPI → local registry → trained model. | The core and physics ensemble can run offline. |
| 5. Data and learning | Synthetic simulator worlds → exposed cells → scenario partitions → validation blend → held-out scoring | The 50-world Fusion experiment combined 78.01% physics with 21.99% logistic regression. |
| 6. Physics and six agents | 64 × 64 grid, 100 m cells, ten-minute steps, A* routes | Movement, radius, cooldown and inventory constrain suppression. |
| 7. Forecasts and regions | Current and +10/+30/+60 maps, cluster inspector, burned-area percentiles | Explain ignition frequency, conditional arrival and the separate environmental index. |
| 8. Wind Shift | Paired maps at the same clock time | Reverse wind, increase speed, lose a unit and add a spot fire together. |
| 9. Results and limits | Show the independent results table below | More front coverage did not ensure less damage. All outcomes are simulated. |
| 10. Live demo and next steps | Seed 202601, then the delayed-loss evidence | Invite judges to change the assumptions. Next steps include historical incident validation and better timing of suppression. |

## Three-minute spoken script

**0:00–0:35 · Slides 1–3**

Imagine that a fire is already moving when the wind reverses. A unit becomes unavailable and a separate ignition appears. Do you send the fastest remaining resource to that spot or keep it on the original front? Both choices can look reasonable. I built AGNI to let us test that decision. It keeps track of fuel, time, crew positions and what has already been spent. We can compare plans from that exact moment.

**0:35–1:10 · Slides 4–5**

The browser runs the simulation. A worker explores alternative futures while the interface remains interactive. A local Python service supplies trained ten-minute probabilities. No official incident dataset was supplied, so I used synthetic worlds and kept entire scenarios together when splitting the data. One experiment blended a physical spread estimate with logistic regression. In another experiment the best blend put all its weight on physics. That makes sense here because the simulator generated the outcomes.

**1:10–1:50 · Slides 6–7**

Each cell represents one hectare. Every ten minutes the engine considers nearby fuels, wind, slope and fire intensity. Units travel along feasible paths and spend limited capacity. The experimental allocator scores threats, rewards covering a new front and considers the cost of changing an assignment. Those decisions change subsequent fire behaviour. That feedback is what makes AGNI a decision experiment.

On the forecast page, a diamond shows a possible future ignition. Select a cell to see how many simulated futures reached it. Arrival time averages only those that did. The environmental layer answers a different question about conditions that favour ignition. I have no independent occurrence labels to calibrate that score.

**1:50–2:35 · Slides 8–9**

Wind Shift applies all four disruptions together. The two branches share the same starting damage and use matching random inputs for corresponding spread opportunities. The comparison isolates the choice of response under a combined shock.

Across 42 fresh synthetic scenarios, original dispatch lost 433 additional hectares, adaptive lost 472 and predictive lost 516. Adaptive contained 23 fires within the horizon. The other policies each contained 21. The predictive policy travelled least and covered more fronts, yet spent the most resources. Getting a unit assigned to a front is different from getting enough suppression there before burnout.

**2:35–3:00 · Slide 10**

I’ll now show one repeatable run, then switch to the full evidence so you can judge the trade-offs. The next research question is whether accounting for time to burnout improves containment on new scenarios. Real deployment would also require observed incidents, local calibration, field testing and human oversight. Today AGNI is a reproducible synthetic test environment.

## Five-minute live demonstration

Before judging, use a fresh browser profile with the standard settings. Start both services using [the demo guide](DEMO_GUIDE.md). Open http://127.0.0.1:3000 and verify synthetic mode, default seed 202601, Predictive Optimised and T+0. Check that AI Research Lab shows an active Fusion model. Leave training and model activation untouched. Open the [dispatch CSV](../reports/dispatch-v1/runs.csv) and [runtime measurements](../reports/forecast-v1/runtime.json) in reserve.

| Time | Action and narration |
|---|---|
| 0:00–0:30 | Show Mission Control. Identify the 40.96 km² synthetic terrain, cell size, clock and six resources. Keep the live simulation paused. |
| 0:30–1:30 | Open Predictive Intelligence. Select physics without future suppression, 30 futures, seed 417 and Run forecast. Switch between +10, +30 and +60 without rerunning. At +60 open a region and Inspect peak cell. Show Arrival time and Uncertainty. On the default T+0 snapshot the saved 30-member run had 11.13 ha expected affected and 5.13 ha expected burned, with burned P10/median/P90 of 3/5/7 ha. Compare only if inputs match. |
| 1:30–2:00 | Select Environmental ignition susceptibility. Explain that this index has no forecast horizon. Return to Live Simulation, click Next step once, Focus fire and ML probability. Point out the actual model version and exposed cells. Keep local dispatch selected. |
| 2:00–3:20 | At T+10 open Stress. Choose Original vs adaptive (local), minute 0 meaning now, AG-01, blank location, one new fire, +12 km/h. Close Stress and Trigger Wind Shift. Show wind FROM 225° changing to 45° and 24 to 36 km/h, disabled AG-01, white spot ring and prior counters. Select ML probability for both maps. Click Step both once and then Run both. Explain why the overlay does not select the dispatch policy. |
| 3:20–4:00 | Read the measured differences. Export JSON, then Keep adapted run & exit. Show Resource Management and the unit states. Open the CSV for seed 410006 to show a separate delayed disruption with 5 ha already burned and 11.9 units already consumed at minute 50. The first demonstration starts with zero prior losses. |
| 4:00–4:35 | Open Strategy Comparison, choose 2-way and select AGNI ML against a local policy. Step +10 min. Expand the dispatch summary and explain one actual assignment, ETA and attempt cost. This arena starts a separate matched experiment. |
| 4:35–5:00 | Show the independent table below. Explain the trade-off and invite a choice of failure or forecast assumption for a second run. |

**Backup.** If Python disconnects, keep Predictive Optimised, switch off the ML overlay and run the local Wind Shift pair. If already using predictive dispatch, explicitly select the local alternative. Cancel slow forecasts, choose 10 futures and rerun. If needed, use [saved forecast images](../reports/forecast-v1/screenshots/) and [prior Wind Shift images](../reports/dispatch-v1/screenshots/) and identify them as recorded evidence. Never present cached values as a new run.

## Evidence card

The 42 independent scenarios each ran for 120 minutes after disruption. Areas, travel and spending below are sums of post-disruption changes. Coverage is mean assignment coverage across runs.

| Policy | Extra burn ha | Extra affected ha | Contained | Travel km | Units spent | Coverage |
|---|---:|---:|---:|---:|---:|---:|
| Original | 433 | 861 | 21/42 | 535.31 | 786 | 67.6% |
| Adaptive | 472 | 899 | 23/42 | 497.04 | 767 | 69.7% |
| Predictive | 516 | 1009 | 21/42 | 397.71 | 1115.3 | 78.0% |

All 198 recorded runs across both suites had zero recorded additional violations. On historical seed 202601, both local policies contained after 50 minutes and added zero burned hectares. The fixed-horizon CSV records 9.10 versus 7.15 km. The interactive comparison can stop earlier. This example illustrates the workflow. It cannot establish policy superiority. See [full methods and adverse cases](WIND_SHIFT_RESULTS.md).

## 25 questions judges may ask

1. **What makes this more than a map?** Agent actions consume inventory and alter the next spread calculation. Matched branches measure downstream consequences.
2. **Where did the data come from?** The local simulator generated synthetic terrain, weather, fire interactions and outcomes. No official incident dataset was supplied.
3. **What is the ML target?** Whether an exposed, eligible destination ignites during the next ten-minute interval.
4. **Why no trained initial ignition probability?** Scenario start coordinates supply no independently observed positive and negative exposure windows. The environmental score is heuristic.
5. **What drives that index?** Moisture deficit, humidity deficit, heat, remaining fuel, density and wind carry 35%, 20%, 15%, 15%, 10% and 5% respectively.
6. **How is leakage reduced?** Whole simulated worlds stay in one partition. Feature extraction excludes future outcomes and random draws.
7. **What were the partitions?** The version 2 experiments allocated 50% of worlds to fitting, 10% to calibration, 20% to validation and 20% to testing.
8. **Which algorithms were compared?** Logistic regression, random forest, histogram gradient boosting, XGBoost, physics and a validation-weighted fusion.
9. **How does Fusion work?** It combines learned and physics probabilities with a validation-fitted weight between zero and one that minimizes squared error.
10. **What was the model score?** The 50-world Fusion experiment reported held-out Brier 0.075175 and average precision 0.2685 at 9.04% prevalence. See [model evaluation](MODEL_EVALUATION.md).
11. **Why not emphasize accuracy?** Ignitions are uncommon. Predicting no ignition frequently looks accurate while missing every positive.
12. **How do multiple sources combine?** The physics estimate subtracts the product of edge survival probabilities from one under an independence approximation.
13. **Can fire jump several cells in one tick?** A newly ignited cell spreads only from the following tick. Separate scenario ignitions are explicit events.
14. **Is +60 a learned prediction?** It comes from six simulator steps per ensemble member. Direct model output covers ten minutes.
15. **What does 6 out of 30 mean?** Twenty percent of sampled futures ignited that cell by the chosen horizon under the selected assumptions.
16. **Is the percentile band a confidence interval?** It describes simulated outcome variability. It does not bound real-world error.
17. **How are regions formed?** Eight-connected eligible cells above a configurable threshold form a region. Summed scores rank regions. For probabilities the sum gives expected newly ignited hectares in that region.
18. **How do you avoid changing live state?** A worker uses independent copies and derived stream keys. A changed source snapshot invalidates the result.
19. **How is a target chosen autonomously?** Predictive matching considers expected exposed area, intensity, uncovered fronts, travel, power, cost and retention. It checks feasible routes before assignment.
20. **Why A*?** It finds a path respecting the unit's traversal rules. The engine still enforces per-step movement and suppression radius.
21. **What happens to a failed unit?** Wind Shift clears its task and route, excludes it from dispatch, locks restoration and separates its capacity from deployable inventory.
22. **How is comparison fair?** The branches clone the same disrupted state. Spread randomness is keyed by scenario, step, destination and source, independent of call order.
23. **Why did predictive dispatch lose more area?** Exposure risk does not measure the effect of sending a unit. Greedy coverage can spread effort too thinly and omit burnout deadlines. These are hypotheses for further testing.
24. **How would it scale?** Profile larger grids first. Limit spread updates to active boundaries, tile with shared edge cells, cache routes where valid and bound worker concurrency. These are proposed improvements.
25. **What is required for field use?** Georeferenced fuels, terrain, weather and incident histories, spatial and temporal holdouts, calibrated uncertainty, external validation, reliable communications and responder review before any operational use.

## Verified numbers to keep at hand

In the paired dialog click **Compare shift risk** at minute 10. Ten matched synthetic futures on each side showed 12.2 to 16.3 expected affected hectares at +60 under frozen future suppression. Twenty additional cells crossed the 20% ignition-frequency threshold. This is one demonstration of a combined disruption. The two local policies tied on additional burnout in historical 202601.

Separate [held-out spatial evidence](SPATIAL_EVALUATION.md) includes 20 synthetic scenarios. At +60 minutes, the ensemble achieved 0.328 IoU versus 0.303 for the neighbourhood baseline, with 3.19 ha mean absolute affected-area error. Conditional arrival error was 12.87 minutes over 182 paired cells. The one-step model had the lower ten-minute Brier score. No independent ignition or real incident validation is available.

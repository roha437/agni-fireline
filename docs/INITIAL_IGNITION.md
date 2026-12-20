# Environmental ignition susceptibility - heuristic

No independent ignition occurrence survey was supplied. Existing ignition rows specify starting conditions. Manually placed fires, model-generated spread outcomes and apparently quiet unsurveyed cells cannot serve as independent historical ignition labels.

For currently unburned fuel-bearing cells, clip each parenthesized factor to [0,1] and sum its weighted contribution.

    0.35 (1 - fuel moisture fraction)
  + 0.20 (1 - relative humidity / 100)
  + 0.15 ((temperature C - 5) / 40)
  + 0.15 (remaining fuel / 100)
  + 0.10 (vegetation density)
  + 0.05 (wind speed km/h / 60)

Weights and category boundaries are design assumptions. Low is below 0.45, moderate starts at 0.45, high at 0.65 and critical at 0.80. Low cells have no diamond. Missing required measurements exclude the cell. The inspector shows weighted contributions. The score has no time horizon. There are no observed ignition sources, human activity or lightning data in this calculation. Elevation and slope influence simulated spread separately.

The region slider initially groups cells scoring at least 0.72 by eight-neighbour connectivity. Environmental clusters can be far from active fire. The ML layer only includes adjacent exposures. Ensemble clusters use by-horizon ignition frequencies. The initial probability display cutoff for clusters is 0.10 and can be changed independently of evaluation thresholds. Regions rank by summed value, which represents expected newly affected hectares only for probability layers. Distance is straight-line to the nearest burning cell. Nearby means an available unit within 1 km of any cluster cell. Region arrival weights conditional cell means by ignition frequency. Contributor labels summarize environmental inputs and do not attribute a model decision.

See [observation import](DATASET_DOCUMENTATION.md) for future historical records. A learned independent ignition model would require a defined observation interval, measured at-risk negatives, reliable ignition-cause labels, pre-event covariates, incident or spatial holdouts, calibration and external testing.


# What the forecast range means

Each member follows one synthetic spread realization with the same starting conditions and persistent weather. For an initially unburned fuel-bearing cell, support is the number of members that first ignite the cell by the selected horizon. Divide by member count for cumulative frequency. This frequency cannot decrease over time. Zero and one are finite sample outcomes. A zero support cell has no estimated arrival. Ineligible cells are masked in the dashboard and represented by zero support in arrays.

Active, burned and ever affected are separate fractions of all members. Affected includes burning, burned and suppressed cells. Existing damage remains in area totals. Conditional arrival averages the elapsed minutes to first ignition among members that reach a cell. Earlier horizons can yield smaller conditional means because later arrivals are excluded.

The uncertainty layer shows the empirical binary variance p(1-p), with maximum 0.25 at p=0.5. It describes disagreement between simulated outcomes. It does not measure the sampling error of the estimated frequency or uncertainty in the simulator physics. Area bars are sorted individual burned-area totals. P10, median and P90 use linear interpolation at index (N-1)q. They describe the middle 80% of the simulated distribution, not a confidence interval.

| Horizon | Expected affected ha | Expected burned ha | Burned P10 / median / P90 ha |
|---|---:|---:|---|
| 10 min | 4.33 | 0 | 0 / 0 / 0 |
| 30 min | 7.20 | 0 | 0 / 0 / 0 |
| 60 min | 11.13 | 5.13 | 3 / 5 / 7 |

Source is the 30-member [runtime run](../reports/forecast-v1/runtime.json) on default scenario 202601 at minute zero, seed 417, no future suppression. These values are scenario-specific.


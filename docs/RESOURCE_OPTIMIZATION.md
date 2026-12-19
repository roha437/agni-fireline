# Resource optimization

A is the original predictive_optimised planner with its normal dynamic reassignment. B uses the existing full dynamic two-region heuristic. It reserves coverage using distances to original fires and the first secondary ignition. Extra spots do not create extra heuristic sectors. C is AGNI Predictive Allocation.

## Greedy matching for C

Recompute eight-connected components of burning cells each decision. Front numbers are local to a snapshot. Each burning target i receives an area share E in hectares. Sum p(j)/n(j) over exposed adjacent destinations j, where n counts adjacent burning sources and a cell covers one hectare. This splits overlapping exposure equally. The displayed peak is max p(j), separate from E. No exposure gives zero area share and no peak.

For each ready agent and unclaimed target maximize

    0.34 E/(1+E) + 0.12 I + 0.19 U + 0.15/(1+T)
    + 0.08 P + 0.04 (1-C/R) + 0.08 H

- I is current normalized intensity. U is one until this component receives its first assignment in this batch.
- T is the positive part of Euclidean cell distance minus radius and the engine's 0.35-cell tolerance, divided by the effective step movement budget. This is a lower bound, not the displayed ETA.
- R is remaining capacity. C is the lesser of R and a full attempt cost. P is suppression power scaled by the affordable fraction of that attempt.
- H is one for retaining the previous target. This bonus discourages small changes. It does not guarantee stability when another unit wins a target.

The weights sum to one and are design choices fixed before evaluation. Scores are dimensionless priorities. First maximum in deterministic traversal order wins. Check traversability and A* reachability, remove rejected edges and repeat. Stop the route at suppression range. ETA accumulates whole ten-minute movement budgets including diagonal travel. Suppression can start on a subsequent tick after arrival. Assign at most one target per agent and one agent per cell. Large fronts can receive several agents on distinct cells. With six units this avoids solving a global routing problem at each tick. It can leave capable units idle on a single-cell front. The objective omits fuel burnout deadlines, overlapping suppression footprints, the value of concentrating effort and downstream effects.

Failed, unavailable, returning, refilling, cooldown and depleted agents cannot bid. Remaining capacity must exceed 0.1 units. The engine enforces radius, spending, cooldown and route movement. Movement restrictions use 60 percent of speed rounded down with a one-cell minimum. A shift disables refilling and restoration. The normal simulation retains its existing physical refill rules. The benchmark compares all policies under the same post-shift movement budget.


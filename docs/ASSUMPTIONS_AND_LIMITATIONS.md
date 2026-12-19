# Scope

AGNI is a synthetic research prototype. No official data, measured ignition labels, calibrated spread solver or real-world validation are available. Never use these predictions for emergency response.

Initial ignition awaits suitable data. This model covers adjacent spread only, without changing weather, spotting, suppression or resource failure. Rows share spatial and temporal dependence. The eight scenario templates are inputs for later integration. Official table imports currently support cleaning only. Reconcile units, identifiers, missingness, coordinate reference system and time alignment with the organiser before training on those data.

Use a single local worker. Jobs are in memory and disappear on restart. Trusted local joblib files and metadata persist under models/runs. Only load artifacts you trust. The registry requires explicit activation for default predictions. Repeated selection using saved test comparisons would compromise the holdout.

The existing React demonstration remains unchanged. Its AI Lab ignition defaults need a propagation option and polling integration. Python simulation, optimization and live prediction overlays remain pending. Keep demo mode enabled for the live map and Wind Shift.

# Forecasting with the AGNI simulator

Open Predictive Intelligence, pause playback and choose a run size, assumption and unsigned 32-bit seed. Run forecast once and switch between +10, +30 and +60. Current shows the observed simulator state. Future diamonds occupy actual grid cells. Focus fire, pan, zoom, select a cell or inspect the peak of a ranked cluster. Export JSON includes the frame arrays, snapshot minute, scenario and forecast seeds, settings, weather, elapsed computation time, generation time and selected region analysis. Retain the original simulation configuration and actions for replay.

## State and assumptions

The dashboard sends a snapshot to one dedicated worker. Each member clones the supplied cells, agents, terrain and current weather. Simulation history and future scheduled events are excluded. The ensemble seed and member index generate deterministic 32-bit keys that skip the live seed. The simulator hashes each key with absolute step, destination and source. It never reads the future live realization.

Physics mode uses the existing beginStep and finishStep functions, skips new agent operations, freezes resources and retains existing suppression effects. Local continuation runs advanceSimulationStep with the selected local policy. ML dispatch continuation is unsupported and rejected. Neither mode assumes future weather changes. The optional ML next-step layer independently calls the active one-step model. It is refreshed when the registry label changes. Changing the overlay does not change dispatch or physics.

The worker retains one trajectory at a time. It accumulates counts at steps 1, 3 and 6. Termination cancels work, including on navigation. State or setting replacement invalidates the result even at the same minute. Worker identity and the source snapshot are checked before accepting replies. While live playback is running, pause before requesting a stable forecast.

## Wind Shift

Compare shift risk in the paired dialog runs 10 matched physics members on each side of the fixed trigger snapshot with seed 417. A new threatened hectare means an initially eligible destination reaches at least 20% forward ignition frequency after the disruption and was below 20% before it. The secondary ignition is already active and contributes to affected area. The comparison spans the whole disruption. With future operations frozen, it does not measure the consequence of losing a unit. Use the paired dispatch outcomes for that operational comparison. After exiting, generate a fresh outlook from the retained state.

## Performance

[Runtime evidence](../reports/forecast-v1/runtime.json) records a sequential Node run on default scenario 202601, seed 417. Elapsed seconds for 10, 30 and 100 members were 0.52, 1.66 and 3.68. The highest process peak RSS in this sequence was 208640 KiB, about 204 MiB. Process RSS includes JavaScript and tooling. This is not a browser memory measurement. Browser load and active local planning can change runtime. Use 10 for a quick demo. The default is 30.


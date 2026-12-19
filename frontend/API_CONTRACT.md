# AGNI — Backend API Contract (`Python FastAPI`)

This contract specifies the proposed REST & WebSocket interface between the **AGNI React/TypeScript frontend** and the external **Python FastAPI** scientific simulation, ML, and optimisation backend.

All schemas align directly with `src/types/domain.ts`.

---

## 1. Conventions & Units

| Dimension | Convention / Unit | Notes |
| --- | --- | --- |
| Grid dimensions | `64 × 64` (`4,096` cells) | `index = row * 64 + col` |
| Spatial resolution | `100 m` edge (`1 ha/cell`) | Total area: `6.4 km × 6.4 km = 40.96 km²` |
| Coordinate system | Zero-based `(row, col)` | `row 0` = North, `col 0` = West |
| Simulation step | `10` virtual minutes | Playback speed affects UI cadence only |
| Temperature | Degrees Celsius (`°C`) | Converted in UI if user chooses `°F` |
| Relative humidity | Percentage (`0..100`) | `%` |
| Fuel moisture | Fraction (`0..1`) | Displayed as `%` in UI |
| Wind speed | `km/h` | Converted in UI if user chooses `m/s` |
| Wind direction | Meteorological **FROM** `[0, 360)` | `0°` = blowing FROM North TOWARDS South |
| Elevation / slope / aspect | `m` / `deg [0, 90)` / `deg [0, 360)` | Aspect points downslope |
| Probabilities / risk | Dimensionless `[0, 1]` | Never return values outside `[0, 1]` |
| Missing values | `null` | Never fabricate missing telemetry as `0` |

### Status Enumerations
- **FireState**: `"unburned" | "burning" | "burned" | "suppressed" | "non_burnable"`
- **AgentState**: `"available" | "assigned" | "moving" | "suppressing" | "cooldown" | "returning" | "refilling" | "unavailable"`
- **StrategyId**: `"no_intervention" | "baseline_nearest" | "predictive_optimised"`
- **ContainmentOutcome**: `"ongoing" | "contained" | "exhausted_fuel" | "no_fire"`

---

## 2. Error Response Format

All non-2xx responses must return JSON matching `ApiErrorPayload`:

```json
{
  "code": "SIMULATION_NOT_FOUND",
  "message": "Simulation ID sim-202601 was not found.",
  "details": "Optional technical trace for debugging.",
  "timestamp": "2026-12-19T09:51:00Z"
}
```

---

## 3. Proposed REST Endpoints

Base URL default: `http://127.0.0.1:8000` (configured via `VITE_API_BASE_URL`).

### System
- **`GET /api/health`**
  - Response `200`: `{ "status": "ok", "version": "1.0.0", "engine": "fastapi-python" }`

### Simulation
- **`POST /api/simulation/create`** — Body: `{ "config": SimulationConfig }` → Returns `SimulationState`
- **`GET /api/simulation/state?simulationId=...`** → Returns `SimulationState`
- **`POST /api/simulation/step`** — Body: `{ "simulationId": "sim-1", "steps": 1 }` → Advances exactly `steps × 10` virtual minutes, returns `SimulationState`
- **`POST /api/simulation/reset`** — Body: `{ "config": SimulationConfig }` → Returns fresh `SimulationState`
- **`POST /api/simulation/weather`** — Body: `{ "simulationId": "sim-1", "weather": Partial<WeatherState> }` → Returns updated `SimulationState`
- **`POST /api/simulation/ignite`** — Body: `{ "simulationId": "sim-1", "row": 32, "col": 28 }` → Returns updated `SimulationState`
- **`POST /api/simulation/events`** — Body: `{ "simulationId": "sim-1", "event": ScenarioEvent }` → Schedules or triggers Hour-12 modular event

### Agents
- **`GET /api/agents?simulationId=...`** → Returns `Agent[]`
- **`GET /api/agents/{id}?simulationId=...`** → Returns `Agent`
- **`POST /api/agents/{id}/status`** — Body: `{ "simulationId": "sim-1", "available": false }` → Returns updated `Agent`

### Prediction
- **`GET /api/predictions?simulationId=...`** → Returns `{ "riskZones": RiskZone[], "horizons": ForecastHorizonResult[] }`
- **`POST /api/predictions/forecast`** — Body: `{ "simulationId": "sim-1", "horizonsMin": [0, 10, 30, 60, 120] }`
- **`POST /api/predictions/monte-carlo`** — Body: `{ "simulationId": "sim-1", "runs": 20, "horizonMin": 60, "tempDeltaC": 3, "windDeltaKmh": 8, "humidityDeltaPct": 8, "seed": 202601 }` → Returns `MonteCarloResult`

### Optimisation
- **`POST /api/optimization/run`** — Body: `{ "simulationId": "sim-1", "strategy": "predictive_optimised" }` → Returns `{ "decisions": AgentDecision[] }`
- **`GET /api/optimization/decisions?simulationId=...`** → Returns `AgentDecision[]`

### Comparison
- **`POST /api/comparison/run`** — Body: `{ "config": SimulationConfig, "steps": 24 }` → Returns `StrategyComparison`
- **`GET /api/metrics?simulationId=...`** → Returns `SimulationMetrics`

### Data
- **`POST /api/data/upload`** — Multipart file upload (CSV, JSON, GeoTIFF, NetCDF, Parquet, XLSX)
- **`GET /api/data/quality?datasetId=...`** → Returns `DatasetQuality`
- **`POST /api/data/preprocess`** — Applies non-destructive cleaning & feature engineering plan
- **`POST /api/data/augment`** — Training-fold-only augmentation
- **`POST /api/data/synthetic/generate`** — Server-side bulk synthetic scenario generation

### Machine Learning
- **`POST /api/ml/train`** — Body: `TrainingConfiguration` → Returns `TrainingJob`
- **`GET /api/ml/training/{jobId}`** → Returns `TrainingJob`
- **`POST /api/ml/training/{jobId}/cancel`** → Cancels active job
- **`POST /api/ml/evaluate`** — Body: `{ "modelId": "..." }` → Returns `ModelEvaluation`
- **`GET /api/ml/models`** → Returns `ModelRegistry`
- **`POST /api/ml/models/activate`** — Body: `{ "modelId": "..." }`
- **`GET /api/ml/feature-importance?modelId=...`** → Returns `Array<{ feature: string, importance: number }>`
- **`GET /api/ml/compare`** → Returns `ModelEvaluation[]`

### Reports
- **`GET /api/reports`** → Returns `Report[]`
- **`GET /api/reports/{id}`** → Returns `Report`

---

## 4. Optional WebSocket Stream

Endpoint: `ws://127.0.0.1:8000/ws/simulation?simulationId={id}`

Server message envelope:
```json
{
  "type": "step_completed",
  "simulationId": "sim-202601",
  "step": 12,
  "elapsedMin": 120,
  "payload": { "metrics": {}, "events": [] }
}
```

Frontend supports HTTP polling fallback if WebSocket is unavailable.

---

## 5. Strict No-Silent-Fallback Policy

When `VITE_DEMO_MODE=false` (Python Backend Mode), connection failures or HTTP errors surface explicitly in the top error banner and Settings diagnostics. The frontend never silently switches to the local synthetic demonstration engine.

## Implemented local propagation extension (v0.3)

Keep React in demo mode for simulation. The AI Research Lab connects independently using settings.backendUrl. GET /api/health advertises trainingAvailable, dataAvailable, simulationAvailable and initialIgnition. See [integration details](../docs/FRONTEND_BACKEND_INTEGRATION.md) for body fields, registry extensions and live worker behavior. Simulation routes above remain proposals.

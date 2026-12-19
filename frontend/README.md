# AGNI — Autonomous Geospatial Network Intelligence

**Wildfire Simulation & Containment Intelligence**  
*Predict. Coordinate. Contain.*  
Built for **Ooty Hacks 2026 — The Summit Expedition (Mission 01 – The Fireline)**.

> **Disclaimer:** AGNI is a research and hackathon simulation prototype. Synthetic demonstration outputs are unvalidated and must never be used for real-world emergency dispatch or safety decisions.

---

## Quick Start (Windows 11 · Node.js 24)

1. Install dependencies (works offline after installation; fonts are locally bundled via `@fontsource`):
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env` if connecting to the optional Python FastAPI backend:
   ```powershell
   copy .env.example .env
   ```
3. Run the development server:
   ```powershell
   npm run dev
   ```
4. Build and preview production bundle:
   ```powershell
   npm run build
   npm run preview
   ```
5. Run automated simulation unit tests:
   ```powershell
   npm test
   ```

---

## Operating Modes

- **Synthetic Demonstration Mode (`VITE_DEMO_MODE=true`, default):** Runs 100% locally and offline using a deterministic, double-buffered TypeScript simulation engine. Always labelled *"Synthetic demonstration — unvalidated simulation"*.
- **Python FastAPI Backend Mode (`VITE_DEMO_MODE=false`):** Connects strictly to `VITE_API_BASE_URL` (default `http://127.0.0.1:8000`). **Never silently falls back** to mock/synthetic mode on connection errors.

See [`API_CONTRACT.md`](./API_CONTRACT.md) for the complete REST & WebSocket specification.

---

## Architecture Status

### Completed Frontend Functionality
- Glacier Blue design system (`#0A1F44`, `#0D3E7C`, `#1579E6`, `#5BAFF9`, `#B9DEFF`, `#EAF6FF`) with locally bundled Manrope & JetBrains Mono fonts.
- All 9 workspaces: Mission Control, Live Simulation, Predictive Intelligence, Autonomous Resource Management, Strategy Comparison, Data Intelligence, AI Research Lab (5 tabs), Reports & History (printable PDF layout), and Settings.
- High-DPI HTML Canvas 64 × 64 (4,096 cell, 1 ha/cell, 40.96 km²) map renderer with cached terrain hillshading, elevation contours, zoom/pan, scale bar, 13 overlays, accessible distinct agent marker shapes, A* route lines, and cell inspection drawer.
- Persistent global simulation state across page navigation with single centralized tick loop and `localStorage` persistence for settings, saved scenarios, and reports.
- Modular Hour-12 scenario event editor supporting immediate trigger and future-scheduled disruptions (wind shifts, spot ignitions, agent failures, blocked terrain, sensor dropouts).

### Temporary Local Demonstration Engine
- Seeded procedural highland terrain generator (synthetic, not a real Ooty survey).
- Double-buffered 8-neighbor fire propagation heuristic with wind FROM → TOWARDS alignment, elevation slope differential, moisture, and fuel exhaustion.
- Grid-based A* pathfinding, non-negative capacity clamping, cooldown enforcement, and transparent decision rationales.
- Local synthetic Monte Carlo frequency runner and CSV/JSON dataset parser/preview.

### Pending External Python FastAPI Integration
- Official organiser core datasets & calibrated physics-based spread solver (e.g., Rothermel/BEHAVE).
- Real ML model training, fine-tuning, hyperparameter search, and evaluation metrics (ROC-AUC, PR-AUC, Brier score, spatial IoU) — UI shows honest empty states and never fabricates ML scores.
- AGNI-Fusion hybrid model learned blending weights.
- Binary/geospatial file ingestion (GeoTIFF, NetCDF, Parquet, XLSX).

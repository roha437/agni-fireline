import {stepPolicy} from '../services/dispatch';
const pending=new WeakSet<object>();
import { create } from 'zustand';
import type {
  BackendStatus,
  Coordinates,
  DatasetQuality,
  DatasetSummary,
  EngineMode,
  MapLayerKey,
  MonteCarloResult,
  PageId,
  Report,
  Scenario,
  ScenarioEvent,
  SimulationConfig,
  SimulationEvent,
  SimulationState,
  StrategyId,
  SyntheticScenarioRecord,
  WeatherState,
} from '../types/domain';
import {
  DEFAULT_BACKEND_URL,
  SIMULATION_ASSUMPTIONS,
  SIMULATION_LIMITATIONS,
} from '../simulation/constants';
import {

  cloneSimulationState,
  computeMetrics,
  createDefaultConfig,
  createSimulationState,
  igniteCellInPlace,
  updatePredictedArrivalTimes,
} from '../simulation/engine/simulationEngine';
import {
  createStrategyArena,
  stepStrategyArena,
  type StrategyArenaState,
} from '../simulation/strategies/strategyRunner';
import { testBackendHealth } from '../services/apiClient';
import { FastApiSimulationService } from '../services/fastApiSimulationService';
import { cellIndex, isValidCoord } from '../utils/math';

export interface AppSettings {
  backendUrl: string;
  demoMode: boolean;
  tempUnit: 'C' | 'F';
  windUnit: 'km/h' | 'm/s';
  reducedMotion: boolean;
  showGridByDefault: boolean;
  defaultStrategy: StrategyId;
  defaultSeed: number;
  defaultPlaybackSpeed: 0.5 | 1 | 2 | 5 | 10;
}

const DEFAULT_SETTINGS: AppSettings = {
  backendUrl:
    (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
    DEFAULT_BACKEND_URL,
  demoMode:
    typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string> }).env?.VITE_DEMO_MODE === 'false'
      ? false
      : true,
  tempUnit: 'C',
  windUnit: 'km/h',
  reducedMotion: false,
  showGridByDefault: false,
  defaultStrategy: 'predictive_optimised',
  defaultSeed: 202601,
  defaultPlaybackSpeed: 1,
};

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage quota ignored gracefully
  }
}

const INITIAL_SETTINGS = loadJsonStorage<AppSettings>('agni.settings.v1', DEFAULT_SETTINGS);

function buildInitialState(settings: AppSettings): SimulationState {
  const cfg = createDefaultConfig({
    seed: settings.defaultSeed,
    strategy: settings.defaultStrategy,
  });
  const base = createSimulationState(cfg);
  base.playbackSpeed = settings.defaultPlaybackSpeed;
  return base;
}

const INITIAL_SIM = buildInitialState(INITIAL_SETTINGS);

function prependEvent(events: SimulationEvent[], entry: SimulationEvent): SimulationEvent[] {
  return [entry, ...events].slice(0, 120);
}

interface AgniStore {
  // Navigation & shell UI
  activePage: PageId;
  sidebarCollapsed: boolean;
  notificationsOpen: boolean;
  setActivePage: (page: PageId) => void;
  toggleSidebar: () => void;
  setNotificationsOpen: (open: boolean) => void;

  // Settings & backend status
  settings: AppSettings;
  engineMode: EngineMode;
  backendStatus: BackendStatus;
  backendMessage: string;
  backendLatencyMs: number | null;
  lastError: string | null;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetSettings: () => void;
  checkBackendConnection: () => Promise<void>;
  clearError: () => void;

  // Persistent primary simulation state
  simulation: SimulationState;
  replayStepIndex: number | null; // null = live
  selectedCell: Coordinates | null;
  highlightedAgentId: string | null;
  mapBaseLayer: 'terrain' | 'elevation' | 'slope' | 'vegetation' | 'fuel' | 'moisture';
  mapOverlays: Partial<Record<MapLayerKey, boolean>>;
  ignitionMode: boolean;

  setSelectedCell: (coords: Coordinates | null) => void;
  setHighlightedAgentId: (id: string | null) => void;
  setMapBaseLayer: (layer: 'terrain' | 'elevation' | 'slope' | 'vegetation' | 'fuel' | 'moisture') => void;
  toggleMapOverlay: (key: MapLayerKey) => void;
  setIgnitionMode: (active: boolean) => void;

  startSimulation: () => void;
  pauseSimulation: () => void;
  stepSimulation: () => Promise<void>;
  resetSimulation: (configOverride?: Partial<SimulationConfig>) => Promise<void>;
  setPlaybackSpeed: (speed: 0.5 | 1 | 2 | 5 | 10) => void;
  setReplayStepIndex: (idx: number | null) => void;
  updateWeather: (patch: Partial<WeatherState>) => void;
  igniteAt: (coords: Coordinates) => void;
  clearIgnitionsBeforeStart: () => void;
  setStrategy: (strategy: StrategyId) => void;
  setAgentAvailability: (agentId: string, available: boolean) => void;
  recalculateAllocation: () => void;

  // Hour-12 modular scenario events
  toggleScenarioEvent: (eventId: string) => void;
  addScenarioEvent: (event: Omit<ScenarioEvent, 'id' | 'triggered'>) => void;
  triggerScenarioEventNow: (eventId: string) => void;
  removeScenarioEvent: (eventId: string) => void;

  // Synchronised Strategy Comparison Arena
  arena: StrategyArenaState;
  arenaRunning: boolean;
  setArenaRunning: (running: boolean) => void;
  stepArena: (ml?:boolean) => void;
  resetArena: () => void;

  // Predictive Intelligence
  monteCarloResult: MonteCarloResult | null;
  setMonteCarloResult: (result: MonteCarloResult | null) => void;

  // Data Intelligence & AI Lab
  datasets: DatasetSummary[];
  datasetQualities: Record<string, DatasetQuality>;
  addDataset: (summary: DatasetSummary, quality: DatasetQuality) => void;
  updateColumnMapping: (datasetId: string, columnName: string, mappedField: string) => void;
  removeDataset: (datasetId: string) => void;
  generatedScenarios: SyntheticScenarioRecord[];
  setGeneratedScenarios: (records: SyntheticScenarioRecord[]) => void;

  // Saved Scenarios & Reports (localStorage persisted)
  savedScenarios: Scenario[];
  reports: Report[];
  saveCurrentScenario: (name: string, description?: string) => void;
  loadScenario: (scenarioId: string) => void;
  deleteScenario: (scenarioId: string) => void;
  saveCurrentReport: (title?: string) => Report;
  deleteReport: (reportId: string) => void;
}

export const useAgniStore = create<AgniStore>((set, get) => ({
  activePage: 'mission-control',
  sidebarCollapsed: false,
  notificationsOpen: false,
  setActivePage: (activePage) => set({ activePage }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setNotificationsOpen: (notificationsOpen) => set({ notificationsOpen }),

  settings: INITIAL_SETTINGS,
  engineMode: INITIAL_SETTINGS.demoMode ? 'demo' : 'backend',
  backendStatus: 'disconnected',
  backendMessage: INITIAL_SETTINGS.demoMode
    ? 'Offline synthetic demonstration mode active.'
    : 'Not connected — run connection test.',
  backendLatencyMs: null,
  lastError: null,

  updateSettings: (patch) =>
    set((s) => {
      const nextSettings = { ...s.settings, ...patch };
      saveJsonStorage('agni.settings.v1', nextSettings);
      const nextMode: EngineMode = nextSettings.demoMode ? 'demo' : 'backend';
      return {
        settings: nextSettings,
        engineMode: nextMode,
        backendMessage:
          nextMode === 'demo'
            ? 'Offline synthetic demonstration mode active.'
            : s.backendStatus === 'connected'
              ? s.backendMessage
              : 'Backend mode enabled — awaiting FastAPI connection.',
      };
    }),

  resetSettings: () => {
    saveJsonStorage('agni.settings.v1', DEFAULT_SETTINGS);
    set({
      settings: DEFAULT_SETTINGS,
      engineMode: DEFAULT_SETTINGS.demoMode ? 'demo' : 'backend',
      backendStatus: 'disconnected',
      backendMessage: 'Offline synthetic demonstration mode active.',
      backendLatencyMs: null,
    });
  },

  checkBackendConnection: async () => {
    const { settings } = get();
    set({ backendStatus: 'connecting', backendMessage: 'Probing /api/health...' });
    const res = await testBackendHealth(settings.backendUrl);
    if (res.ok) {
      set({
        backendStatus: 'connected',
        backendLatencyMs: res.latencyMs,
        backendMessage: res.version ? `${res.message} · v${res.version}` : res.message,
      });
    } else {
      set({
        backendStatus: 'disconnected',
        backendLatencyMs: null,
        backendMessage: `Disconnected: ${res.message}`,
      });
    }
  },

  clearError: () => set({ lastError: null }),

  simulation: INITIAL_SIM,
  replayStepIndex: null,
  selectedCell: null,
  highlightedAgentId: null,
  mapBaseLayer: 'terrain',
  mapOverlays: {
    fire: true,
    risk: false,
    predicted_spread: false,
    arrival_time: false,
    agents: true,
    routes: true,
    containment: true,
  },
  ignitionMode: false,

  setSelectedCell: (selectedCell) => set({ selectedCell }),
  setHighlightedAgentId: (highlightedAgentId) => set({ highlightedAgentId }),
  setMapBaseLayer: (mapBaseLayer) => set({ mapBaseLayer }),
  toggleMapOverlay: (key) =>
    set((s) => ({
      mapOverlays: { ...s.mapOverlays, [key]: !s.mapOverlays[key] },
    })),
  setIgnitionMode: (ignitionMode) => set({ ignitionMode }),

  startSimulation: () =>
    set((s) => ({
      replayStepIndex: null,
      simulation: { ...s.simulation, isRunning: true },
    })),

  pauseSimulation: () =>
    set((s) => ({
      simulation: { ...s.simulation, isRunning: false },
    })),

  stepSimulation: async () => {
    const { engineMode, settings, simulation } = get();
    if (engineMode === 'backend') {
      try {
        const api = new FastApiSimulationService(settings.backendUrl);
        const next = await api.stepSimulation(simulation);
        set({ simulation: next, backendStatus: 'connected', lastError: null, replayStepIndex: null });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Backend step request failed.';
        set({
          backendStatus: 'error',
          backendMessage: msg,
          lastError: msg,
          simulation: { ...simulation, isRunning: false },
        });
      }
      return;
    }

    if(pending.has(simulation))return;
    pending.add(simulation);
    const current=()=>get().simulation===simulation && get().settings.backendUrl===settings.backendUrl;
    let next:SimulationState;
    try{
      next=await stepPolicy(simulation,{url:settings.backendUrl,current});
      if(!current())return;
    }catch(e){
      if(current())set({simulation:{...simulation,isRunning:false},lastError:'Dispatch unavailable. '+String(e)});
      return;
    }finally{pending.delete(simulation)}
    next.isRunning = simulation.isRunning;
    next.playbackSpeed = simulation.playbackSpeed;
    set({ simulation: next, replayStepIndex: null,lastError:null });
  },

  resetSimulation: async (configOverride) => {
    const { simulation, settings, engineMode } = get();
    const nextConfig: SimulationConfig = {
      ...simulation.config,
      ...configOverride,
      initialWeather: configOverride?.initialWeather
        ? { ...configOverride.initialWeather }
        : { ...simulation.config.initialWeather },
      initialIgnitions: configOverride?.initialIgnitions
        ? configOverride.initialIgnitions.map((p) => ({ ...p }))
        : simulation.config.initialIgnitions.map((p) => ({ ...p })),
      scenarioEvents: configOverride?.scenarioEvents
        ? configOverride.scenarioEvents.map((e) => ({ ...e, triggered: false }))
        : simulation.config.scenarioEvents.map((e) => ({ ...e, triggered: false })),
    };

    if (engineMode === 'backend') {
      try {
        const api = new FastApiSimulationService(settings.backendUrl);
        const next = await api.resetSimulation(nextConfig);
        set({ simulation: next, backendStatus: 'connected', replayStepIndex: null, lastError: null });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Backend reset request failed.';
        set({ backendStatus: 'error', backendMessage: msg, lastError: msg });
      }
      return;
    }

    const fresh = createSimulationState(nextConfig);
    fresh.playbackSpeed = simulation.playbackSpeed;
    set({
      simulation: fresh,
      replayStepIndex: null,
      monteCarloResult: null,
    });
  },

  setPlaybackSpeed: (speed) =>
    set((s) => ({
      simulation: { ...s.simulation, playbackSpeed: speed },
    })),

  setReplayStepIndex: (replayStepIndex) =>
    set((s) => ({
      replayStepIndex,
      simulation: replayStepIndex !== null ? { ...s.simulation, isRunning: false } : s.simulation,
    })),

  updateWeather: (patch) =>
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      next.weather = { ...next.weather, ...patch, lastUpdatedMin: next.elapsedMin };
      if (!next.weather.missingMeasurements) {
        for (const c of next.cells) {
          c.temperatureC = next.weather.temperatureC;
          c.humidityPct = next.weather.humidityPct;
          c.windSpeedKmh = next.weather.windSpeedKmh;
          c.windFromDeg = next.weather.windFromDeg;
          if (patch.fuelMoisture !== undefined && c.fireState !== 'non_burnable') {
            c.fuelMoisture = next.weather.fuelMoisture;
          }
        }
      }
      updatePredictedArrivalTimes(next.cells, next.weather);
      next.metrics=computeMetrics(next.cells,next.agents,next.step,next.elapsedMin,next.hasHadFire,next.containmentReachedMin).metrics;
      next.events = prependEvent(next.events, {
        id: `ev-w-${Date.now()}`,
        step: next.step,
        timestampMin: next.elapsedMin,
        category: 'weather',
        severity: 'info',
        message: `Environment updated: ${next.weather.temperatureC.toFixed(1)}°C, RH ${next.weather.humidityPct.toFixed(0)}%, wind ${next.weather.windSpeedKmh.toFixed(0)} km/h FROM ${next.weather.windFromDeg}°.`,
      });
      return { simulation: next };
    }),

  igniteAt: (coords) =>
    set((s) => {
      if (!isValidCoord(coords.row, coords.col)) return s;
      const next = cloneSimulationState(s.simulation);
      const cell = next.cells[cellIndex(coords.row, coords.col)];
      const ok = igniteCellInPlace(cell, next.elapsedMin, 0.72);
      if (ok) {
        next.hasHadFire = true;
        if (next.step === 0) {
          next.config.initialIgnitions = [...next.config.initialIgnitions, coords];
        }
        updatePredictedArrivalTimes(next.cells, next.weather);
        const res = computeMetrics(
          next.cells,
          next.agents,
          next.step,
          next.elapsedMin,
          next.hasHadFire,
          next.containmentReachedMin,
        );
        next.metrics = res.metrics;
        next.containmentReachedMin = res.nextContainmentMin;
        next.events = prependEvent(next.events, {
          id: `ev-ign-${Date.now()}-${coords.row}-${coords.col}`,
          step: next.step,
          timestampMin: next.elapsedMin,
          category: 'fire',
          severity: 'warning',
          message: `Manual ignition placed at R${coords.row} C${coords.col}.`,
          coordinates: coords,
        });
      } else {
        next.events = prependEvent(next.events, {
          id: `ev-ign-skip-${Date.now()}`,
          step: next.step,
          timestampMin: next.elapsedMin,
          category: 'alert',
          severity: 'info',
          message: `Cell R${coords.row} C${coords.col} cannot ignite (${cell.fireState === 'burned' ? 'burned' : 'non-burnable'}).`,
          coordinates: coords,
        });
      }
      return { simulation: next };
    }),

  clearIgnitionsBeforeStart: () =>
    set((s) => {
      if (s.simulation.step > 0) return s;
      const next = cloneSimulationState(s.simulation);
      next.config.initialIgnitions = [];
      for (const c of next.cells) {
        if (c.fireState === 'burning') {
          c.fireState = 'unburned';
          c.fireIntensity = 0;
          c.ignitedAtMin = null;
        }
      }
      next.hasHadFire = false;
      updatePredictedArrivalTimes(next.cells, next.weather);
      const res = computeMetrics(next.cells, next.agents, 0, 0, false, null);
      next.metrics = res.metrics;
      next.containmentReachedMin = null;
      next.events = prependEvent(next.events, {
        id: `ev-clear-ign-${Date.now()}`,
        step: 0,
        timestampMin: 0,
        category: 'system',
        severity: 'info',
        message: 'Cleared all ignition points before simulation start.',
      });
      return { simulation: next };
    }),

  setStrategy: (strategy) =>
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      next.config.strategy = strategy;
      delete next.dispatch;
      if(next.shift)next.shift.adaptive=false;
      next.events = prependEvent(next.events, {
        id: `ev-strat-${Date.now()}`,
        step: next.step,
        timestampMin: next.elapsedMin,
        category: 'system',
        severity: 'info',
        message: `Intervention strategy changed to ${strategy.replace(/_/g, ' ')}.`,
      });
      return { simulation: next,lastError:null };
    }),

  setAgentAvailability: (agentId, available) =>
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      const ag = next.agents.find((a) => a.id === agentId);
      if (!ag || (next.shift && available)) return s;
      ag.available = available;
      ag.state = available ? 'available' : 'unavailable';
      if (!available) {
        ag.targetPosition = null;
        ag.route = [];
        ag.currentTask = null;
      }
      const res = computeMetrics(
        next.cells,
        next.agents,
        next.step,
        next.elapsedMin,
        next.hasHadFire,
        next.containmentReachedMin,
      );
      next.metrics = res.metrics;
      next.events = prependEvent(next.events, {
        id: `ev-ag-${Date.now()}-${agentId}`,
        step: next.step,
        timestampMin: next.elapsedMin,
        category: 'agent',
        severity: available ? 'info' : 'warning',
        message: available
          ? `${ag.name} (${ag.id}) restored to service.`
          : `Simulated unit failure: ${ag.name} (${ag.id}) marked unavailable.`,
      });
      return { simulation: next };
    }),

  recalculateAllocation: () =>
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      // Clear current moving routes so allocator freshly plans routes next tick
      for (const ag of next.agents) {
        if (ag.state === 'moving' || ag.state === 'assigned') {
          ag.state = 'available';
          ag.targetPosition = null;
          ag.route = [];
          ag.currentTask = null;
        }
      }
      next.events = prependEvent(next.events, {
        id: `ev-realloc-${Date.now()}`,
        step: next.step,
        timestampMin: next.elapsedMin,
        category: 'agent',
        severity: 'info',
        message: 'Agent allocation queues cleared for fresh optimisation on the next simulation step.',
      });
      return { simulation: next };
    }),

  toggleScenarioEvent: (eventId) =>
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      const evt = next.config.scenarioEvents.find((e) => e.id === eventId);
      if (evt) {
        evt.enabled = !evt.enabled;
        next.events = prependEvent(next.events, {
          id: `ev-sevt-toggle-${Date.now()}`,
          step: next.step,
          timestampMin: next.elapsedMin,
          category: 'scenario',
          severity: 'info',
          message: `Scenario event "${evt.label}" ${evt.enabled ? 'enabled' : 'disabled'}.`,
        });
      }
      return { simulation: next };
    }),

  addScenarioEvent: (event) =>
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      next.config.scenarioEvents.push({
        ...event,
        id: `sevt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        triggered: false,
      });
      next.events = prependEvent(next.events, {
        id: `ev-sevt-add-${Date.now()}`,
        step: next.step,
        timestampMin: next.elapsedMin,
        category: 'scenario',
        severity: 'info',
        message: `Scheduled scenario event "${event.label}" for T+${event.triggerAtMin} min.`,
      });
      return { simulation: next };
    }),

  triggerScenarioEventNow: (eventId) => {
    if(!get().simulation.config.scenarioEvents.some(e=>e.id===eventId))return;
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      const evt = next.config.scenarioEvents.find((e) => e.id === eventId);
      if (!evt) return s;
      evt.enabled = true;
      evt.triggered = false;
      evt.triggerAtMin = next.elapsedMin;
      // Execute on next step immediately by marking due & advancing
      return {simulation:next};
    });
    void get().stepSimulation();
  },

  removeScenarioEvent: (eventId) =>
    set((s) => {
      const next = cloneSimulationState(s.simulation);
      next.config.scenarioEvents = next.config.scenarioEvents.filter((e) => e.id !== eventId);
      return { simulation: next };
    }),

  arena: createStrategyArena(INITIAL_SIM.config),
  arenaRunning: false,
  setArenaRunning: (arenaRunning) => set({ arenaRunning }),
  stepArena: async (ml=false) => {
    const {arena,settings}=get();
    if(pending.has(arena))return;
    pending.add(arena);
    const current=()=>arena===get().arena;
    try{
      const next=ml?await stepPolicy(arena.states.agni_predictive,{url:settings.backendUrl,current}):undefined;
      if(current())set({arena:stepStrategyArena(arena,next),lastError:null});
    }catch(e){
      if(current())set({arenaRunning:false,lastError:'Dispatch unavailable. Choose a local strategy or reconnect. '+String(e)});
    }finally{pending.delete(arena)}
  },
  resetArena: () =>
    set((s) => ({
      arenaRunning: false,
      arena: createStrategyArena(s.simulation.config),
    })),

  monteCarloResult: null,
  setMonteCarloResult: (monteCarloResult) => set({ monteCarloResult }),

  datasets: [],
  datasetQualities: {},
  addDataset: (summary, quality) =>
    set((s) => ({
      datasets: [summary, ...s.datasets],
      datasetQualities: { ...s.datasetQualities, [summary.id]: { ...quality, datasetId: summary.id } },
    })),
  updateColumnMapping: (datasetId, columnName, mappedField) =>
    set((s) => {
      const nextDs = s.datasets.map((d) => {
        if (d.id !== datasetId) return d;
        return {
          ...d,
          columns: d.columns.map((c) => (c.name === columnName ? { ...c, mappedField } : c)),
        };
      });
      const updated = nextDs.find((d) => d.id === datasetId);
      const nextQualities = { ...s.datasetQualities };
      if (updated && nextQualities[datasetId]) {
        const mapped = updated.columns.filter((c) => c.mappedField.length > 0).length;
        nextQualities[datasetId] = {
          ...nextQualities[datasetId],
          schemaMappedPct: updated.columnCount > 0 ? Math.round((mapped / updated.columnCount) * 100) : 0,
        };
      }
      return { datasets: nextDs, datasetQualities: nextQualities };
    }),
  removeDataset: (datasetId) =>
    set((s) => {
      const q = { ...s.datasetQualities };
      delete q[datasetId];
      return {
        datasets: s.datasets.filter((d) => d.id !== datasetId),
        datasetQualities: q,
      };
    }),
  generatedScenarios: [],
  setGeneratedScenarios: (generatedScenarios) => set({ generatedScenarios }),

  savedScenarios: loadJsonStorage<Scenario[]>('agni.scenarios.v1', []),
  reports: loadJsonStorage<Report[]>('agni.reports.v1', []),

  saveCurrentScenario: (name, description = '') => {
    const { simulation, savedScenarios } = get();
    const scenario: Scenario = {
      id: `scn-${Date.now()}`,
      name: name.trim() || simulation.config.name,
      description,
      createdAt: new Date().toISOString(),
      isSynthetic: simulation.config.isSynthetic,
      config: {
        ...simulation.config,
        name: name.trim() || simulation.config.name,
        initialWeather: { ...simulation.weather },
      },
    };
    const nextList = [scenario, ...savedScenarios].slice(0, 25);
    saveJsonStorage('agni.scenarios.v1', nextList);
    set({ savedScenarios: nextList });
  },

  loadScenario: (scenarioId) => {
    const { savedScenarios, simulation } = get();
    const found = savedScenarios.find((s) => s.id === scenarioId);
    if (!found) return;
    const fresh = createSimulationState(found.config);
    fresh.playbackSpeed = simulation.playbackSpeed;
    set({ simulation: fresh, replayStepIndex: null, activePage: 'live-simulation' });
  },

  deleteScenario: (scenarioId) => {
    const nextList = get().savedScenarios.filter((s) => s.id !== scenarioId);
    saveJsonStorage('agni.scenarios.v1', nextList);
    set({ savedScenarios: nextList });
  },

  saveCurrentReport: (title) => {
    const { simulation, reports } = get();
    const typeCounts = new Map<string, { count: number; totalCapacity: number }>();
    for (const ag of simulation.agents) {
      const prev = typeCounts.get(ag.type) ?? { count: 0, totalCapacity: 0 };
      typeCounts.set(ag.type, {
        count: prev.count + 1,
        totalCapacity: prev.totalCapacity + ag.maxCapacity,
      });
    }

    const report: Report = {
      id: `rep-${Date.now()}`,
      scenarioName: title?.trim() || simulation.config.name,
      createdAt: new Date().toISOString(),
      engineLabel: simulation.engineLabel,
      dataSourceStatus: simulation.dataSource,
      datasetIdentifiers: [simulation.config.datasetSourceLabel, simulation.terrain.id],
      randomSeed: simulation.config.seed,
      initialWeather: { ...simulation.config.initialWeather },
      ignitionCoordinates: simulation.config.initialIgnitions.map((p) => ({ ...p })),
      resourceSummary: Array.from(typeCounts.entries()).map(([type, v]) => ({
        type,
        count: v.count,
        totalCapacity: v.totalCapacity,
      })),
      strategy: simulation.config.strategy,
      metrics: { ...simulation.metrics },
      timeSeries: simulation.history.map((snap) => ({
        elapsedMin: snap.elapsedMin,
        burnedAreaHa: snap.metrics.burnedAreaHa,
        activeFireCells: snap.metrics.activeFireCells,
        resourcesConsumed: snap.metrics.resourcesConsumed,
        affectedAreaHa:snap.metrics.affectedAreaHa,travelKm:snap.metrics.totalTravelDistanceKm,
        windFrom:snap.weather.windFromDeg,speedKmh:snap.weather.windSpeedKmh,
        humidity:snap.weather.humidityPct,tempC:snap.weather.temperatureC,
      })),
      decisionCount: simulation.decisions.length,
      sampleDecisions: simulation.decisions.slice(0, 12),
      modelVersion: null,
      assumptions: SIMULATION_ASSUMPTIONS,
      limitations: SIMULATION_LIMITATIONS,
      configSnapshot: { ...simulation.config },
    };

    const nextReports = [report, ...reports].slice(0, 30);
    saveJsonStorage('agni.reports.v1', nextReports);
    set({ reports: nextReports });
    return report;
  },

  deleteReport: (reportId) => {
    const nextReports = get().reports.filter((r) => r.id !== reportId);
    saveJsonStorage('agni.reports.v1', nextReports);
    set({ reports: nextReports });
  },
}));

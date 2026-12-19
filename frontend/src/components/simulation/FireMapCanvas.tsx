import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Flame,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { Coordinates, MapLayerKey, SimulationState } from '../../types/domain';
import {
  buildBaseTerrainCanvas,
  renderSimulationMap,
  screenToGridCell,
} from '../../simulation/rendering/mapRenderer';
import { ENV_COLORS } from '../../simulation/constants';
import { formatCoordLabel } from '../../utils/math';

interface FireMapCanvasProps {
  state: SimulationState;
  baseLayer?: 'terrain' | 'elevation' | 'slope' | 'vegetation' | 'fuel' | 'moisture';
  overlays?: Partial<Record<MapLayerKey, boolean>>;
  showGrid?: boolean;
  showControls?: boolean;
  showLegend?: boolean;
  compact?: boolean;
  selectedCell?: Coordinates | null;
  highlightedAgentId?: string | null;
  ignitionMode?: boolean;
  predictedOverlayIndices?: number[];
  probabilityHeatmap?: number[] | null;
  reducedMotion?: boolean;
  label?: string;
  onCellClick?: (coords: Coordinates) => void;
  onBaseLayerChange?: (layer: 'terrain' | 'elevation' | 'slope' | 'vegetation' | 'fuel' | 'moisture') => void;
  onToggleOverlay?: (key: MapLayerKey) => void;
  testId?: string;
}

const BASE_LAYER_OPTIONS: Array<{ key: 'terrain' | 'elevation' | 'slope' | 'vegetation' | 'fuel' | 'moisture'; label: string }> = [
  { key: 'terrain', label: 'Natural terrain' },
  { key: 'elevation', label: 'Elevation' },
  { key: 'slope', label: 'Slope' },
  { key: 'vegetation', label: 'Vegetation' },
  { key: 'fuel', label: 'Fuel load' },
  { key: 'moisture', label: 'Moisture' },
];

const OVERLAY_OPTIONS: Array<{ key: MapLayerKey; label: string }> = [
  { key: 'fire', label: 'Active fire' },
  { key: 'risk', label: 'Ignition risk' },
  { key: 'predicted_spread', label: 'Predicted spread' },
  { key: 'arrival_time', label: 'Arrival time' },
  { key: 'agents', label: 'Agent positions' },
  { key: 'routes', label: 'Agent routes' },
  { key: 'containment', label: 'Containment ops' },
];

export function FireMapCanvas({
  state,
  baseLayer = 'terrain',
  overlays = { fire: true, agents: true, routes: true, containment: true },
  showGrid = false,
  showControls = true,
  showLegend = true,
  compact = false,
  selectedCell = null,
  highlightedAgentId = null,
  ignitionMode = false,
  predictedOverlayIndices,
  probabilityHeatmap = null,
  reducedMotion = false,
  label,
  onCellClick,
  onBaseLayerChange,
  onToggleOverlay,
  testId = 'fire-map-canvas',
}: FireMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: compact ? 360 : 720, height: compact ? 300 : 520 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState<Coordinates | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(!compact);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
    moved: false,
  });

  // Cache offscreen base terrain raster — rebuild only when seed, baseLayer, or terrain id changes
  const baseCanvas = useMemo(
    () => buildBaseTerrainCanvas(state.cells, state.terrain, baseLayer),
    [state.terrain.id, baseLayer, state.weather.missingMeasurements], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Track canvas stage dimensions cleanly via ResizeObserver
  useEffect(() => {
    const el = canvasRef.current?.parentElement ?? containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Store latest render inputs in refs so animation loop doesn't recreate listeners
  const latestRef = useRef({
    state,
    baseCanvas,
    overlays,
    baseLayer,
    showGrid,
    selectedCell,
    hovered,
    highlightedAgentId,
    predictedOverlayIndices,
    probabilityHeatmap,
    zoom,
    pan,
    reducedMotion,
    size,
    compact,
  });
  latestRef.current = {
    state,
    baseCanvas,
    overlays,
    baseLayer,
    showGrid,
    selectedCell,
    hovered,
    highlightedAgentId,
    predictedOverlayIndices,
    probabilityHeatmap,
    zoom,
    pan,
    reducedMotion,
    size,
    compact,
  };

  // Crisp HiDPI render function
  const drawFrame = (pulsePhase: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cfg = latestRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(cfg.size.width * dpr);
    const targetH = Math.floor(cfg.size.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderSimulationMap(ctx, cfg.size.width, cfg.size.height, cfg.state, cfg.baseCanvas, {
      layers: cfg.overlays,
      baseLayer: cfg.baseLayer,
      showGrid: cfg.showGrid,
      showCoords: !cfg.compact,
      selectedCell: cfg.selectedCell,
      hoveredCell: cfg.hovered,
      highlightedAgentId: cfg.highlightedAgentId,
      predictedOverlayIndices: cfg.predictedOverlayIndices,
      probabilityHeatmap: cfg.probabilityHeatmap,
      zoom: cfg.zoom,
      panX: cfg.pan.x,
      panY: cfg.pan.y,
      pulsePhase,
      reducedMotion: cfg.reducedMotion,
    });
  };

  // Render on state/layer/size changes immediately
  useEffect(() => {
    drawFrame(0);
  }, [state, baseCanvas, overlays, showGrid, selectedCell, hovered, highlightedAgentId, predictedOverlayIndices, probabilityHeatmap, zoom, pan, size, reducedMotion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Restrained low-CPU animation pulse only when active fire or routes are visible & motion enabled
  useEffect(() => {
    if (reducedMotion || compact) return;
    let rafId = 0;
    let start = performance.now();
    let lastDraw = 0;
    const tick = (now: number) => {
      if (now - lastDraw >= 95) {
        // ~10 FPS gentle sheen saves laptop battery & keeps CPU cool
        lastDraw = now;
        const phase = ((now - start) / 1000) * 2.1;
        drawFrame(phase);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [reducedMotion, compact]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const scaleKm = (1 / zoom).toFixed(zoom >= 2 ? 2 : 1);
  const scalePx = Math.round((Math.min(size.width, size.height) - 48) / 6.4);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[260px] rounded-xl overflow-hidden border border-[#5BAFF9]/25 bg-[#071734] select-none flex flex-col"
      data-testid={testId}
      data-grid-cells={state.cells.length}
      data-active-fire={state.metrics.activeFireCells}
      data-sim-step={state.step}
    >
      {/* Dedicated top map bar — never overlaps top coordinate ticks */}
      <div className="relative z-10 shrink-0 px-2.5 py-1.5 bg-[#081A3B]/95 border-b border-[#5BAFF9]/18 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 text-[11px] font-medium text-[#EAF6FF]">
          {ignitionMode && <Flame className="w-3.5 h-3.5 text-[#FF503D] shrink-0" />}
          <span className="truncate">{label ?? 'Synthetic Highland Grid · 64×64 (40.96 km²)'}</span>
          {ignitionMode && (
            <span className="text-[10.5px] text-[#FF923F] font-mono shrink-0">· Click cell to ignite</span>
          )}
        </div>

        {showControls && (
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="px-1.5 h-6 rounded bg-[#0A1F44] border border-[#5BAFF9]/25 flex items-center gap-1 text-[10px] font-mono font-semibold text-[#EAF6FF]"
              title="North orientation"
            >
              <span className="text-[#5BAFF9] leading-none">▲</span>
              <span className="leading-none">N</span>
            </div>

            <div className="flex items-center rounded bg-[#0A1F44] border border-[#5BAFF9]/25 overflow-hidden">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.3).toFixed(2))))}
                className="p-1 text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#1579E6]/25 transition-colors"
                aria-label="Zoom out map"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetView}
                className="p-1 text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#1579E6]/25 transition-colors border-x border-[#5BAFF9]/20"
                aria-label="Reset map view"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4.5, Number((z + 0.3).toFixed(2))))}
                className="p-1 text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#1579E6]/25 transition-colors"
                aria-label="Zoom in map"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {(onBaseLayerChange || onToggleOverlay) && (
              <button
                type="button"
                onClick={() => setLayersOpen((o) => !o)}
                className={`px-2 py-1 rounded border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                  layersOpen
                    ? 'bg-[#1579E6] border-[#5BAFF9] text-[#EAF6FF]'
                    : 'bg-[#0A1F44] border-[#5BAFF9]/25 text-[#B9DEFF] hover:text-[#EAF6FF]'
                }`}
                aria-label="Toggle map layers"
                aria-expanded={layersOpen}
              >
                <Layers className="w-3.5 h-3.5" />
                {!compact && <span>Layers</span>}
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="p-1 rounded bg-[#0A1F44] border border-[#5BAFF9]/25 text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#1579E6]/25 transition-colors"
              aria-label={isFullscreen ? 'Exit fullscreen map' : 'Fullscreen map'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
      </div>

      {/* Unobstructed HiDPI Canvas Stage */}
      <div className="relative flex-1 min-h-0">
        <canvas
          ref={canvasRef}
          className={`w-full h-full block ${ignitionMode ? 'cursor-crosshair' : dragRef.current.active ? 'cursor-grabbing' : 'cursor-crosshair'}`}
          onWheel={(e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.15 : 0.87;
            setZoom((z) => Math.max(0.9, Math.min(4.5, Number((z * factor).toFixed(2)))));
          }}
          onMouseDown={(e) => {
            dragRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              baseX: pan.x,
              baseY: pan.y,
              moved: false,
            };
          }}
          onMouseMove={(e) => {
            const rect = canvasRef.current?.getBoundingClientRect();
            if (!rect) return;
            if (dragRef.current.active) {
              const dx = e.clientX - dragRef.current.startX;
              const dy = e.clientY - dragRef.current.startY;
              if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
              if (dragRef.current.moved) {
                setPan({ x: dragRef.current.baseX + dx, y: dragRef.current.baseY + dy });
              }
            }
            const cell = screenToGridCell(e.clientX, e.clientY, rect, {
              showCoords: !compact,
              zoom,
              panX: pan.x,
              panY: pan.y,
            });
            setHovered(cell);
          }}
          onMouseUp={(e) => {
            const wasMoved = dragRef.current.moved;
            dragRef.current.active = false;
            if (!wasMoved && onCellClick && canvasRef.current) {
              const rect = canvasRef.current.getBoundingClientRect();
              const cell = screenToGridCell(e.clientX, e.clientY, rect, {
                showCoords: !compact,
                zoom,
                panX: pan.x,
                panY: pan.y,
              });
              if (cell) onCellClick(cell);
            }
          }}
          onMouseLeave={() => {
            dragRef.current.active = false;
            setHovered(null);
          }}
        />

        {/* Layer switcher popover */}
        {layersOpen && (onBaseLayerChange || onToggleOverlay) && (
          <div className="absolute top-2 right-2.5 w-52 rounded-lg bg-[#0A1F44]/95 border border-[#5BAFF9]/35 backdrop-blur-md p-3 space-y-3 shadow-xl z-20 text-xs">
            {onBaseLayerChange && (
              <div>
                <div className="text-[11px] font-semibold text-[#B9DEFF] mb-1.5">Base layer</div>
                <div className="space-y-1">
                  {BASE_LAYER_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onBaseLayerChange(opt.key)}
                      className={`w-full text-left px-2 py-1 rounded transition-colors ${
                        baseLayer === opt.key
                          ? 'bg-[#1579E6] text-[#EAF6FF] font-medium'
                          : 'text-[#B9DEFF] hover:bg-[#0D3E7C]/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {onToggleOverlay && (
              <div className="pt-2 border-t border-[#5BAFF9]/20">
                <div className="text-[11px] font-semibold text-[#B9DEFF] mb-1.5">Overlays</div>
                <div className="space-y-1">
                  {OVERLAY_OPTIONS.map((opt) => (
                    <label key={opt.key} className="flex items-center gap-2 px-1 py-0.5 cursor-pointer text-[#EAF6FF]/90 hover:text-[#EAF6FF]">
                      <input
                        type="checkbox"
                        checked={Boolean(overlays[opt.key])}
                        onChange={() => onToggleOverlay(opt.key)}
                        className="accent-[#1579E6] rounded"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dedicated bottom map footer — coordinate readout, scale bar, and inline legend */}
      <div className="relative z-10 shrink-0 px-2.5 py-1.5 bg-[#081A3B]/95 border-t border-[#5BAFF9]/18 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
        <div className="flex items-center gap-2.5">
          <div className="font-mono text-[#EAF6FF] tabular-nums inline-flex items-center gap-1">
            <Crosshair className="w-3 h-3 text-[#5BAFF9]" />
            <span>{hovered ? formatCoordLabel(hovered.row, hovered.col) : 'Hover grid'}</span>
            {hovered && (
              <span className="text-[#B9DEFF]/75">
                · {state.cells[hovered.row * 64 + hovered.col]?.elevationM}m
              </span>
            )}
          </div>
          {!compact && (
            <div className="flex items-center gap-1.5 font-mono text-[#B9DEFF]/80">
              <span className="inline-block h-1.5 border-x border-b border-[#EAF6FF]" style={{ width: Math.max(24, Math.min(84, scalePx)) }} />
              <span>{scaleKm} km</span>
            </div>
          )}
        </div>

        {showLegend && (
          legendOpen ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-[#B9DEFF]/90">
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs inline-block" style={{ background: ENV_COLORS.activeFire }} /> Active</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs inline-block" style={{ background: ENV_COLORS.criticalFire }} /> Critical</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs inline-block" style={{ background: ENV_COLORS.burnedTerrain }} /> Burned</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs inline-block" style={{ background: ENV_COLORS.suppressedRegion }} /> Suppressed</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs inline-block" style={{ background: ENV_COLORS.wetVeg }} /> Forest</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-full inline-block" style={{ background: ENV_COLORS.agent }} /> Agent</span>
              <button
                type="button"
                onClick={() => setLegendOpen(false)}
                className="text-[#5BAFF9] hover:text-[#EAF6FF] ml-1"
                aria-label="Hide map legend"
              >
                Hide
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setLegendOpen(true)}
              className="text-[#5BAFF9] hover:text-[#EAF6FF] font-medium"
              aria-label="Show map legend"
            >
              Legend
            </button>
          )
        )}
      </div>
    </div>
  );
}

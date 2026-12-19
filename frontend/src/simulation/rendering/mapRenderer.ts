import type {
  Agent,
  Coordinates,
  GridCell,
  MapLayerKey,
  SimulationState,
  Terrain,
} from '../../types/domain';
import { ENV_COLORS, GRID_SIZE } from '../constants';
import { cellIndex } from '../../utils/math';
import { windTowardsVector } from '../../utils/wind';

export interface RenderOptions {
  layers: Partial<Record<MapLayerKey, boolean>>;
  baseLayer: 'terrain' | 'elevation' | 'slope' | 'vegetation' | 'fuel' | 'moisture';
  showGrid: boolean;
  showCoords: boolean;
  selectedCell: Coordinates | null;
  hoveredCell: Coordinates | null;
  highlightedAgentId: string | null;
  predictedOverlayIndices?: number[];
  probabilityHeatmap?: number[] | null; // Optional Monte Carlo frequency overlay
  zoom: number;
  panX: number;
  panY: number;
  wind?: boolean;
  progress?: number;
  pulsePhase: number; // 0..2pi for restrained fire sheen
  reducedMotion: boolean;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpColor(a: string, b: string, t: number): [number, number, number] {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const u = Math.max(0, Math.min(1, t));
  return [
    Math.round(ar + (br - ar) * u),
    Math.round(ag + (bg - ag) * u),
    Math.round(ab + (bb - ab) * u),
  ];
}

function getBaseCellColor(
  cell: GridCell,
  terrain: Terrain,
  baseLayer: RenderOptions['baseLayer'],
  elevRange: number,
  shade: number,
): [number, number, number] {
  let rgb: [number, number, number];

  switch (baseLayer) {
    case 'elevation': {
      const t = (cell.elevationM - terrain.elevationMinM) / elevRange;
      if (cell.vegetationType === 'water') rgb = hexToRgb('#0D3E7C');
      else if (t < 0.35) rgb = lerpColor('#123A5C', '#1F6C82', t / 0.35);
      else if (t < 0.7) rgb = lerpColor('#1F6C82', '#5BAFF9', (t - 0.35) / 0.35);
      else rgb = lerpColor('#5BAFF9', '#EAF6FF', (t - 0.7) / 0.3);
      break;
    }
    case 'slope': {
      const t = Math.min(1, cell.slopeDeg / 40);
      rgb = cell.vegetationType === 'water' ? hexToRgb('#0A1F44') : lerpColor('#0D3E7C', '#FF923F', t);
      break;
    }
    case 'fuel': {
      const t = Math.min(1, cell.remainingFuel / 100);
      rgb = cell.fireState === 'non_burnable' ? hexToRgb('#162B4D') : lerpColor('#123C59', '#BEAD48', t);
      break;
    }
    case 'moisture': {
      if (cell.fuelMoisture === null) rgb = hexToRgb('#24334C');
      else rgb = lerpColor('#8E5D28', '#46D9DE', Math.min(1, cell.fuelMoisture));
      break;
    }
    case 'vegetation':
    case 'terrain':
    default: {
      if (cell.vegetationType === 'water') rgb = hexToRgb(ENV_COLORS.water);
      else if (cell.vegetationType === 'rocky') rgb = hexToRgb(ENV_COLORS.rocky);
      else if (cell.vegetationType === 'dense_forest') rgb = hexToRgb(ENV_COLORS.wetVeg);
      else if (cell.vegetationType === 'sparse_forest') rgb = hexToRgb(ENV_COLORS.sparseForest);
      else if (cell.vegetationType === 'grassland') rgb = hexToRgb(ENV_COLORS.grassland);
      else rgb = hexToRgb(ENV_COLORS.dryVeg);
      break;
    }
  }

  // Subtle hillshade modulation for natural cartographic depth
  if (baseLayer === 'terrain' || baseLayer === 'vegetation' || baseLayer === 'elevation') {
    const f = 0.8 + shade * 0.4;
    rgb = [
      Math.max(0, Math.min(255, Math.round(rgb[0] * f))),
      Math.max(0, Math.min(255, Math.round(rgb[1] * f))),
      Math.max(0, Math.min(255, Math.round(rgb[2] * f))),
    ];
  }

  // Slight elevation tinting for crisp highland contour readability
  if (baseLayer === 'terrain' && cell.vegetationType !== 'water') {
    const contourBand = Math.floor(cell.elevationM / 65) % 2;
    if (contourBand === 1) {
      rgb = [
        Math.min(255, rgb[0] + 5),
        Math.min(255, rgb[1] + 6),
        Math.min(255, rgb[2] + 9),
      ];
    }
  }

  return rgb;
}

/**
 * Creates the cached raster. Visual detail never alters simulation cells.
 */
export function buildBaseTerrainCanvas(
  cells: GridCell[],
  terrain: Terrain,
  baseLayer: RenderOptions['baseLayer'],
): HTMLCanvasElement {
  const scale = baseLayer==='terrain'?16:4;
  const off = document.createElement('canvas');
  off.width = GRID_SIZE * scale;
  off.height = GRID_SIZE * scale;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  const img = ctx.createImageData(off.width, off.height);
  const elevRange = Math.max(1, terrain.elevationMaxM - terrain.elevationMinM);

  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const idx = cellIndex(row, col);
      const c = cells[idx];
      // NW directional light hillshade
      const eNW = cells[cellIndex(Math.max(0, row - 1), Math.max(0, col - 1))].elevationM;
      const eSE = cells[cellIndex(Math.min(GRID_SIZE - 1, row + 1), Math.min(GRID_SIZE - 1, col + 1))].elevationM;
      const shade = Math.max(0, Math.min(1, 0.5 + (eNW - eSE) / 140));

      const [r, g, b] = getBaseCellColor(c, terrain, baseLayer, elevRange, shade);

      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const px = (row * scale + sy) * off.width + (col * scale + sx);
          const p4 = px * 4;
          img.data[p4] = r;
          img.data[p4 + 1] = g;
          img.data[p4 + 2] = b;
          img.data[p4 + 3] = 255;
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);

  if(baseLayer==='terrain'){
    // Local visual hash. No simulation PRNG or modifications to cells.
    let n=terrain.seed|1;
    const uniform=()=>{n=Math.imul(1664525,n)+1013904223|0;return (n>>>0)/4294967296};
    const palette={dense_forest:'#195746',sparse_forest:'#477956',grassland:'#91a860',dry_vegetation:'#bc9e5d',rocky:'#85877f',water:'#257cae'};
    // Blend adjacent land hues in the background only. Preserve water boundaries.
    const small=document.createElement('canvas');
    small.width=small.height=64;
    const base=small.getContext('2d')!;
    for(const c of cells){
      base.fillStyle=palette[c.vegetationType];
      base.fillRect(c.col,c.row,1,1);
    }
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(small,0,0,off.width,off.height);
    for(const c of cells){
      const x=c.col*scale,y=c.row*scale,k=c.vegetationType;
      const light=Math.cos((c.aspectDeg-315)*Math.PI/180)*Math.min(1,c.slopeDeg/25);
      if(k==='water'||k==='rocky'){
        ctx.fillStyle=palette[k];ctx.fillRect(x,y,scale,scale);
      }
      ctx.fillStyle=light>0?'rgba(255,249,174,'+light*.32+')':'rgba(0,21,38,'+(-light*.6)+')';
      ctx.fillRect(x,y,scale,scale);
      const forest=k.endsWith('forest');
      for(let i=0;i<(forest?8+16*c.vegetationDensity:12);i++){
        const u=x+uniform()*16,v=y+uniform()*16;
        if(forest){
          const r=.8+uniform()*2.4;
          ctx.fillStyle='rgba(0,22,29,.33)';
          ctx.beginPath();ctx.arc(u+1,v+1,r,0,Math.PI*2);ctx.fill();
          ctx.fillStyle=uniform()>.5?'rgba(177,211,106,.23)':'rgba(68,149,109,.5)';
          ctx.beginPath();ctx.arc(u,v,r*.85,0,Math.PI*2);ctx.fill();
        }else{
          ctx.fillStyle=i%2?'#ffffff33':'#10283636';
          ctx.fillRect(u,v,k==='water'?4:k==='rocky'?2:.8,k==='water'?.6:1+uniform()*2);
        }
      }
    }
  }
  // Linear intersections along edges of neighboring sample centres, every 75 m.
  if(baseLayer==='terrain'||baseLayer==='elevation'){
    ctx.strokeStyle='rgba(248,250,221,.36)';ctx.lineWidth=scale*.07;
    ctx.beginPath();
    for(let r=0;r<63;r++)for(let c=0;c<63;c++){
      const i=r*64+c;
      const z=[i,i+1,i+65,i+64].map(j=>cells[j].elevationM);
      const x=[0,1,1,0],y=[0,0,1,1];
      for(let h=Math.ceil(Math.min(...z)/75)*75;h<Math.max(...z);h+=75){
        let start=true;
        for(let j=0;j<4;j++){
          const k=(j+1)%4;
          if((z[j]>h)===(z[k]>h)) continue;
          const t=(h-z[j])/(z[k]-z[j]);
          const u=scale*(c+.5+x[j]+t*(x[k]-x[j])),v=scale*(r+.5+y[j]+t*(y[k]-y[j]));
          if(start)ctx.moveTo(u,v);else ctx.lineTo(u,v);
          start=!start;
        }
      }
    }
    ctx.stroke();
  }
  return off;
}

const markerPaths:Record<string,Path2D>={};
/** Distinct accessible vector marker shapes per agent type */
function drawAgentMarker(
  ctx: CanvasRenderingContext2D,
  agent: Agent,
  x: number,
  y: number,
  cellPx: number,
  highlighted: boolean,
  zoom: number,
): void {
  const radius = Math.max(8, Math.min(12, cellPx * 0.8));

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1/Math.sqrt(zoom),1/Math.sqrt(zoom));

  if (highlighted) {
    ctx.beginPath();
    ctx.arc(0, 0, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(91, 175, 249, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#EAF6FF';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  const fill =
    !agent.available || agent.state === 'unavailable'
      ? '#64748B'
      : agent.state === 'suppressing'
        ? ENV_COLORS.suppressedRegion
        : agent.state === 'cooldown' || agent.state === 'refilling'
          ? ENV_COLORS.warning
          : ENV_COLORS.agent;

  ctx.fillStyle = '#0A1F44';
  ctx.strokeStyle = fill;
  ctx.lineWidth = highlighted ? 2.4 : 2;

  ctx.beginPath();ctx.arc(0,0,radius,0,2*Math.PI);ctx.fill();ctx.stroke();
  ctx.save();ctx.scale(radius/10,radius/10);
  ctx.strokeStyle=agent.available?'#EAF6FF':'#ff785c';ctx.lineWidth=1.7;
  const icons={
    aerial_unit:'M0 -8 L2 -2 L7 1 L7 3 L2 2 L1 6 L3 7 H-3 L-1 6 L-2 2 L-7 3 L-7 1 L-2 -2 Z',
    ground_crew:'M-6 6 Q-6 0 0 0 Q6 0 6 6 M-3 -4 A3 3 0 1 0 3 -4 A3 3 0 1 0 -3 -4',
    water_tanker:'M0 -7 Q-10 4 0 7 Q10 4 0 -7 Z',
    fire_engine:'M-7 3 V-4 H2 V3 H-7 M2 -2 H5 L7 1 V3 H2 M-5 5 H-2 M3 5 H6'
  };
  ctx.stroke(markerPaths[agent.available?agent.type:'failed'] ??= new Path2D(agent.available?icons[agent.type]:'M-5 -5 L5 5 M-5 5 L5 -5'));
  ctx.restore();
  // One selected label avoids collisions when units converge.
  if (highlighted) {
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const tag = agent.id;
    const tw = ctx.measureText(tag).width + 6;
    ctx.fillStyle = 'rgba(10, 31, 68, 0.86)';
    ctx.fillRect(-tw / 2, -radius - 13, tw, 11);
    ctx.fillStyle = '#EAF6FF';
    ctx.fillText(tag, 0, -radius - 3);
  }

  ctx.restore();
}

export interface MapLayoutMetrics {
  originX: number;
  originY: number;
  boardSize: number;
  cellPx: number;
  padLeft: number;
  padTop: number;
}

export function computeMapLayout(width: number, height: number, showCoords: boolean): MapLayoutMetrics {
  const padLeft = showCoords ? 26 : 6;
  const padTop = showCoords ? 20 : 6;
  const padRight = 8;
  const padBottom = showCoords ? 18 : 6;
  const availW = Math.max(120, width - padLeft - padRight);
  const availH = Math.max(120, height - padTop - padBottom);
  const boardSize = Math.min(availW, availH);
  const originX = padLeft + (availW - boardSize) / 2;
  const originY = padTop + (availH - boardSize) / 2;
  return {
    originX,
    originY,
    boardSize,
    cellPx: boardSize / GRID_SIZE,
    padLeft,
    padTop,
  };
}

export function screenToGridCell(
  clientX: number,
  clientY: number,
  canvasRect: DOMRect,
  options: Pick<RenderOptions, 'showCoords' | 'zoom' | 'panX' | 'panY'>,
): Coordinates | null {
  const layout = computeMapLayout(canvasRect.width, canvasRect.height, options.showCoords);
  const cx = layout.originX + layout.boardSize / 2;
  const cy = layout.originY + layout.boardSize / 2;
  if(Math.abs(clientX-canvasRect.left-cx)>layout.boardSize/2 || Math.abs(clientY-canvasRect.top-cy)>layout.boardSize/2)return null;
  const localX = (clientX - canvasRect.left - cx - options.panX) / options.zoom + layout.boardSize / 2;
  const localY = (clientY - canvasRect.top - cy - options.panY) / options.zoom + layout.boardSize / 2;

  const col = Math.floor(localX / layout.cellPx);
  const row = Math.floor(localY / layout.cellPx);
  if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return null;
  return { row, col };
}

export function renderSimulationMap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: SimulationState,
  baseCanvas: HTMLCanvasElement,
  opts: RenderOptions,
): MapLayoutMetrics {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#071734';
  ctx.fillRect(0, 0, width, height);

  const layout = computeMapLayout(width, height, opts.showCoords);
  const { originX, originY, boardSize, cellPx } = layout;

  const cx = originX + boardSize / 2;
  const cy = originY + boardSize / 2;

  ctx.save();
  // Clip to map viewport
  ctx.beginPath();
  ctx.rect(originX, originY, boardSize, boardSize);
  ctx.clip();

  ctx.translate(cx + opts.panX, cy + opts.panY);
  ctx.scale(opts.zoom, opts.zoom);
  ctx.translate(-boardSize / 2, -boardSize / 2);

  // 1. Cached terrain base raster
  ctx.imageSmoothingEnabled = opts.baseLayer==='terrain' && !opts.showGrid;
  ctx.drawImage(baseCanvas, 0, 0, boardSize, boardSize);
  ctx.imageSmoothingEnabled = true;

  const cells = state.cells;
  const wv = windTowardsVector(state.weather.windFromDeg);
  const pulse = opts.reducedMotion ? 0 : Math.sin(opts.pulsePhase) * 0.08;

  // 2. Ignition risk overlay
  if (opts.layers.risk) {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.fireState === 'non_burnable' || c.fireState === 'burned' || c.ignitionRisk < 0.42) continue;
      const alpha = Math.min(0.55, (c.ignitionRisk - 0.35) * 0.85);
      ctx.fillStyle =
        c.ignitionRisk >= 0.78
          ? `rgba(233, 47, 66, ${alpha})`
          : c.ignitionRisk >= 0.6
            ? `rgba(255, 146, 63, ${alpha})`
            : `rgba(245, 196, 81, ${alpha * 0.78})`;
      ctx.fillRect(c.col * cellPx, c.row * cellPx, cellPx + 0.35, cellPx + 0.35);
    }
  }

  // 3. Fire arrival time overlay
  if (opts.layers.arrival_time) {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.predictedArrivalMin === null || c.fireState !== 'unburned') continue;
      const t = Math.min(1, c.predictedArrivalMin / 120);
      const alpha = 0.56 - t * 0.36;
      ctx.fillStyle =
        t < 0.25
          ? `rgba(233, 47, 66, ${alpha})`
          : t < 0.5
            ? `rgba(255, 146, 63, ${alpha})`
            : `rgba(91, 175, 249, ${alpha})`;
      ctx.fillRect(c.col * cellPx, c.row * cellPx, cellPx + 0.35, cellPx + 0.35);
    }
  }

  // 4. Optional Monte Carlo probability heatmap
  if (opts.probabilityHeatmap && opts.probabilityHeatmap.length === cells.length) {
    // ML batches mark ineligible cells with -1. Monte Carlo maps contain only frequencies.
    const ml = opts.probabilityHeatmap.includes(-1);
    for (let i = 0; i < cells.length; i++) {
      const p = opts.probabilityHeatmap[i];
      if (ml) {
        if (p < 0) continue;
        const c = cells[i];
        ctx.fillStyle = p>=.15 ? '#EF334F' : p>=.05 ? '#F5C451' : '#5BAFF9';
        // Diamond glyphs are forecasts. Solid fire footprints are reserved for observed state.
        const x=(c.col+.5)*cellPx, y=(c.row+.5)*cellPx, r=cellPx*.48;
        ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();ctx.fill();
        ctx.strokeStyle='#102039';ctx.lineWidth=.75/opts.zoom;ctx.stroke();
        continue;
      }
      if (p < 0.05) continue;
      const c = cells[i];
      const [r, g, b] = p > 0.65 ? lerpColor('#FF923F', '#E92F42', (p - 0.65) / 0.35) : lerpColor('#5BAFF9', '#FF923F', p / 0.65);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.min(0.75, 0.22 + p * 0.58)})`;
      ctx.fillRect(c.col * cellPx, c.row * cellPx, cellPx + 0.35, cellPx + 0.35);
    }
  }

  // 5. Predicted spread translucent perimeter overlay
  if (opts.layers.predicted_spread && opts.predictedOverlayIndices?.length) {
    ctx.fillStyle = 'rgba(255, 146, 63, 0.28)';
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.65)';
    ctx.lineWidth = 0.6;
    for (const idx of opts.predictedOverlayIndices) {
      const c = cells[idx];
      if (!c) continue;
      ctx.fillRect(c.col * cellPx, c.row * cellPx, cellPx + 0.3, cellPx + 0.3);
    }
  }

  // 6. Blocked terrain events & suppression/retardant overlays
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const x = c.col * cellPx;
    const y = c.row * cellPx;

    if (c.blockedByEvent) {
      ctx.fillStyle = 'rgba(10, 31, 68, 0.72)';
      ctx.fillRect(x, y, cellPx, cellPx);
      ctx.strokeStyle = '#F5C451';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + cellPx, y + cellPx);
      ctx.stroke();
    }

    if (opts.layers.containment && c.suppressionState === 'retardant' && c.fireState === 'unburned') {
      ctx.fillStyle = 'rgba(70, 217, 222, 0.36)';
      ctx.fillRect(x, y, cellPx, cellPx);
    }

    if (c.fireState === 'burned') {
      ctx.fillStyle = ENV_COLORS.burnedTerrain;
      ctx.fillRect(x,y,cellPx,cellPx);
      ctx.fillStyle='#a196863f';ctx.fillRect(x+cellPx*.2,y+cellPx*.4,cellPx*.5,cellPx*.18);
    } else if (c.fireState === 'suppressed') {
      ctx.fillStyle = 'rgba(70, 217, 222, 0.72)';
      ctx.fillRect(x, y, cellPx + 0.3, cellPx + 0.3);
    } else if (c.fireState === 'burning' && opts.layers.fire !== false) {
      const isCrit = c.fireIntensity >= 0.78;
      ctx.fillStyle = isCrit ? ENV_COLORS.criticalFire : ENV_COLORS.activeFire;
      ctx.globalAlpha = Math.max(0.76, Math.min(1, 0.88 + pulse));
      ctx.fillRect(x,y,cellPx,cellPx);
      const t=opts.reducedMotion?0:opts.pulsePhase;
      const height=.63+.28*c.fireIntensity+.06*Math.sin(t*4+i);
      ctx.save();
      ctx.translate(x,y+cellPx*.96);ctx.scale(cellPx,-cellPx*height);
      ctx.fillStyle=isCrit?'#ffce46':'#ff9a30';
      ctx.beginPath();
      ctx.moveTo(.52,0);
      ctx.bezierCurveTo(.06,.02,.04,.33,.24,.62);
      ctx.quadraticCurveTo(.23,.47,.4,.43);
      ctx.quadraticCurveTo(.57,.74,.42,1);
      ctx.quadraticCurveTo(.8,.79,.73,.5);
      ctx.lineTo(.84,.65);
      ctx.bezierCurveTo(.98,.28,.9,0,.52,0);
      ctx.fill();
      ctx.fillStyle=c.ignitedAtMin===state.elapsedMin?'#fff':'#fff7a4';
      ctx.beginPath();ctx.moveTo(.54,.6);ctx.bezierCurveTo(.56,.4,.16,.13,.5,.02);
      ctx.bezierCurveTo(.78,.03,.72,.35,.54,.6);ctx.fill();ctx.restore();
      if(!opts.reducedMotion && !opts.showGrid && state.weather.windSpeedKmh>0){
        for(let j=0;j<3;j++){
          const age=(t*.32+i*.37+j/3)%1;
          ctx.fillStyle='rgba(220,228,227,'+(.35*(1-age))+')';
          ctx.beginPath();ctx.arc(x+cellPx*(.5+wv.dCol*age*3),y+cellPx*(.5+wv.dRow*age*3),cellPx*(.12+.55*age),0,7);ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  // 7. Crisp active fire perimeter edge stroke
  if (opts.layers.fire !== false) {
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.65)';
    ctx.lineWidth = Math.max(0.9, 1.3 / opts.zoom);
    ctx.beginPath();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.fireState !== 'burning') continue;
      const x = c.col * cellPx;
      const y = c.row * cellPx;
      if (c.row === 0 || cells[cellIndex(c.row - 1, c.col)].fireState !== 'burning') {
        ctx.moveTo(x, y);
        ctx.lineTo(x + cellPx, y);
      }
      if (c.row === GRID_SIZE - 1 || cells[cellIndex(c.row + 1, c.col)].fireState !== 'burning') {
        ctx.moveTo(x, y + cellPx);
        ctx.lineTo(x + cellPx, y + cellPx);
      }
      if (c.col === 0 || cells[cellIndex(c.row, c.col - 1)].fireState !== 'burning') {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + cellPx);
      }
      if (c.col === GRID_SIZE - 1 || cells[cellIndex(c.row, c.col + 1)].fireState !== 'burning') {
        ctx.moveTo(x + cellPx, y);
        ctx.lineTo(x + cellPx, y + cellPx);
      }
    }
    ctx.stroke();
  }

  // 8. Optional subtle 64×64 grid lines
  if (opts.showGrid || opts.zoom >= 2.2) {
    ctx.strokeStyle = 'rgba(185, 222, 255, 0.12)';
    ctx.lineWidth = 0.5 / opts.zoom;
    ctx.beginPath();
    for (let g = 0; g <= GRID_SIZE; g++) {
      const pos = g * cellPx;
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, boardSize);
      ctx.moveTo(0, pos);
      ctx.lineTo(boardSize, pos);
    }
    ctx.stroke();
  }

  // 9. Subtle directional wind field arrows
  if(state.shift){
    const failed=state.agents.find(a=>a.id===state.shift?.failed);
    if(failed){
      ctx.strokeStyle='#ffc24b';ctx.lineWidth=2.5/opts.zoom;
      ctx.beginPath();ctx.arc((failed.position.col+.5)*cellPx,(failed.position.row+.5)*cellPx,1.65*cellPx,0,7);ctx.stroke();
    }
    for(const {row,col} of state.shift.spots??[state.shift.spot]){
    ctx.strokeStyle='#fff';ctx.lineWidth=1.3/opts.zoom;
    ctx.beginPath();ctx.arc((col+.5)*cellPx,(row+.5)*cellPx,1.45*cellPx,0,7);ctx.stroke();}
  }
  if(opts.wind!==false && state.weather.windSpeedKmh>0){
  if(!opts.reducedMotion){
    ctx.strokeStyle='#eaf6ff88';ctx.lineWidth=1/opts.zoom;ctx.beginPath();
    const offset=opts.pulsePhase*state.weather.windSpeedKmh*.045;
    for(let i=0;i<80;i++){
      const x=((i*23.97+offset*wv.dCol)%64+64)%64*cellPx;
      const y=((i*15.61+offset*wv.dRow)%64+64)%64*cellPx;
      ctx.moveTo(x,y);ctx.lineTo(x+wv.dCol*cellPx,y+wv.dRow*cellPx);
    }
    ctx.stroke();
  }
  const arrowLen = Math.max(8, cellPx * 1.45);
  ctx.strokeStyle = 'rgba(185, 222, 255, 0.34)';
  ctx.fillStyle = 'rgba(185, 222, 255, 0.34)';
  ctx.lineWidth = Math.max(0.8, 1.1 / opts.zoom);
  const stride = 12;
  for (let r = 8; r < GRID_SIZE; r += stride) {
    for (let c = 8; c < GRID_SIZE; c += stride) {
      const ax = (c + 0.5) * cellPx;
      const ay = (r + 0.5) * cellPx;
      const ex = ax + wv.dCol * arrowLen;
      const ey = ay + wv.dRow * arrowLen;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      const ang = Math.atan2(wv.dRow, wv.dCol);
      const head = Math.max(3, cellPx * 0.42);
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - head * Math.cos(ang - 0.5), ey - head * Math.sin(ang - 0.5));
      ctx.lineTo(ex - head * Math.cos(ang + 0.5), ey - head * Math.sin(ang + 0.5));
      ctx.closePath();
      ctx.fill();
    }
  }

  }
  // 10. Agent A* planned routes
  if (opts.layers.routes !== false) {
    for (const ag of state.agents) {
      if (!ag.route.length) continue;
      const isHighlighted = opts.highlightedAgentId === ag.id;
      ctx.save();
      ctx.strokeStyle = isHighlighted ? '#EAF6FF' : 'rgba(91, 175, 249, 0.8)';
      ctx.lineWidth = isHighlighted ? 2.2 / opts.zoom : 1.4 / opts.zoom;
      ctx.setLineDash([4 / opts.zoom, 3 / opts.zoom]);
      if (!opts.reducedMotion) {
        ctx.lineDashOffset = -(opts.pulsePhase * 4) / opts.zoom;
      }
      ctx.beginPath();
      ctx.moveTo((ag.position.col + 0.5) * cellPx, (ag.position.row + 0.5) * cellPx);
      for (const pt of ag.route) {
        ctx.lineTo((pt.col + 0.5) * cellPx, (pt.row + 0.5) * cellPx);
      }
      ctx.stroke();
      ctx.restore();

      if (ag.targetPosition) {
        const tx = (ag.targetPosition.col + 0.5) * cellPx;
        const ty = (ag.targetPosition.row + 0.5) * cellPx;
        ctx.strokeStyle = isHighlighted ? '#EAF6FF' : ENV_COLORS.agent;
        ctx.lineWidth = 1.2 / opts.zoom;
        ctx.beginPath();
        ctx.arc(tx, ty, Math.max(3/opts.zoom, cellPx * 0.47), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // 11. Autonomous firefighting agents
  if (opts.layers.agents !== false) {
    for (const ag of state.agents) {
      const prev=state.history.at(-2)?.agents.find(a=>a.id===ag.id);
      const t=prev && !opts.reducedMotion?opts.progress??1:1;
      drawAgentMarker(
        ctx,
        ag,
        ((prev?.col??0)*(1-t)+ag.position.col*t+.5)*cellPx,
        ((prev?.row??0)*(1-t)+ag.position.row*t+.5)*cellPx,
        cellPx,
        opts.highlightedAgentId === ag.id,opts.zoom,
      );
    }
  }

  // 12. Hovered & selected cell highlights
  if (opts.hoveredCell) {
    ctx.strokeStyle = 'rgba(234, 246, 255, 0.72)';
    ctx.lineWidth = 1.2 / opts.zoom;
    ctx.strokeRect(
      opts.hoveredCell.col * cellPx,
      opts.hoveredCell.row * cellPx,
      cellPx,
      cellPx,
    );
  }
  if (opts.selectedCell) {
    ctx.strokeStyle = '#5BAFF9';
    ctx.lineWidth = 2.1 / opts.zoom;
    ctx.strokeRect(
      opts.selectedCell.col * cellPx - 0.5,
      opts.selectedCell.row * cellPx - 0.5,
      cellPx + 1,
      cellPx + 1,
    );
  }

  ctx.restore();

  // Map frame border
  ctx.strokeStyle = 'rgba(91, 175, 249, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(originX, originY, boardSize, boardSize);

  // Subtle coordinate axis labels along edges
  if (opts.showCoords) {
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(185, 222, 255, 0.72)';
    const ticks = [0, 16, 32, 48, 63];

    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (const c of ticks) {
      const x=cx+opts.panX+(c-31.5)*cellPx*opts.zoom;
      if(x<originX||x>originX+boardSize)continue;
      ctx.fillText(String(c).padStart(2, '0'), x, originY - 5);
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const r of ticks) {
      const y=cy+opts.panY+(r-31.5)*cellPx*opts.zoom;
      if(y<originY||y>originY+boardSize)continue;
      ctx.fillText(String(r).padStart(2, '0'), originX - 6, y);
    }

    // Distance tick annotations along bottom
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const c of ticks) {
      const x=cx+opts.panX+(c-31.5)*cellPx*opts.zoom;
      if(x<originX||x>originX+boardSize)continue;
      const km = ((c+.5)/10).toFixed(2);
      ctx.fillText(`${km}km`, x, originY + boardSize + 4);
    }
  }

  return layout;
}

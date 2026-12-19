import { Flame, MapPin, X } from 'lucide-react';
import type { GridCell } from '../../types/domain';
import { VEGETATION_META } from '../../simulation/constants';
import { formatTemperature, formatWindSpeed } from '../../utils/wind';

interface CellInspectorDrawerProps {
  cell: GridCell | null;
  propagation?: number | null;
  tempUnit: 'C' | 'F';
  windUnit: 'km/h' | 'm/s';
  onClose: () => void;
  onIgnite?: (row: number, col: number) => void;
}

function Row({ label, value }: { label: string; value: string }) {
  const unavailable = value === 'Unavailable';
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-[#5BAFF9]/12 text-xs gap-3">
      <span className="text-[#B9DEFF]/85">{label}</span>
      <span className={`font-mono tabular-nums text-right ${unavailable ? 'text-[#F5C451]/85 italic' : 'text-[#EAF6FF]'}`}>
        {value}
      </span>
    </div>
  );
}

export function CellInspectorDrawer({ cell, propagation, tempUnit, windUnit, onClose, onIgnite }: CellInspectorDrawerProps) {
  if (!cell) return null;

  const vegLabel = VEGETATION_META[cell.vegetationType].label;
  const canIgnite = cell.fireState === 'unburned' && VEGETATION_META[cell.vegetationType].burnable;

  return (
    <aside
      className="fixed right-4 top-20 bottom-4 w-80 max-w-[calc(100vw-2rem)] z-40 gb-panel rounded-xl flex flex-col overflow-hidden"
      aria-label={`Cell inspector for ${cell.id}`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#5BAFF9]/20 bg-[#071734]/70">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 text-[#5BAFF9] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#EAF6FF] font-mono">{cell.id}</h3>
            <p className="text-[11px] text-[#B9DEFF]/80">Row {cell.row}, Col {cell.col} · 1 ha cell</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-md text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#1579E6]/25 transition-colors"
          aria-label="Close cell inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        <div>
          <div className="text-[11px] font-semibold text-[#5BAFF9] mb-1">Fire &amp; risk state</div>
          <Row label="Fire state" value={cell.fireState.replace('_', ' ')} />
          <Row label="Fire intensity" value={`${(cell.fireIntensity * 100).toFixed(0)}%`} />
          <Row label="Burn duration" value={`${cell.burnDurationMin} min`} />
          {propagation!==undefined && <Row label="Model spread (+10 min)" value={propagation===null?'Unavailable':propagation<0?'Ineligible':(100*propagation).toFixed(2)+'%'} />}
          {cell.fireState==='unburned' && cell.backgroundRisk!=null && <Row label="Background score" value={cell.backgroundRisk.toFixed(3)}/>}
          <Row label="Heuristic ignition risk" value={`${(cell.ignitionRisk * 100).toFixed(1)}%`} />
          <Row
            label="Predicted arrival"
            value={cell.predictedArrivalMin !== null ? `T+${cell.predictedArrivalMin} min` : 'Unavailable'}
          />
          <Row label="Suppression state" value={cell.suppressionState} />
        </div>

        <div>
          <div className="text-[11px] font-semibold text-[#5BAFF9] mb-1">Terrain &amp; fuel</div>
          <Row label="Vegetation" value={vegLabel} />
          <Row label="Vegetation density" value={`${Math.round(cell.vegetationDensity * 100)}%`} />
          <Row label="Elevation" value={`${cell.elevationM} m`} />
          <Row label="Slope" value={`${cell.slopeDeg.toFixed(1)}°`} />
          <Row label="Aspect (downslope)" value={`${cell.aspectDeg.toFixed(0)}°`} />
          <Row label="Fuel load / remaining" value={`${cell.fuelLoad.toFixed(1)} / ${cell.remainingFuel.toFixed(1)}`} />
          <Row label="Accessibility" value={cell.blockedByEvent ? 'Blocked (event)' : `${Math.round(cell.accessibility * 100)}%`} />
        </div>

        <div>
          <div className="text-[11px] font-semibold text-[#5BAFF9] mb-1">Local environment</div>
          <Row label="Temperature" value={formatTemperature(cell.temperatureC, tempUnit)} />
          <Row label="Relative humidity" value={cell.humidityPct !== null ? `${cell.humidityPct.toFixed(1)}%` : 'Unavailable'} />
          <Row label="Fuel moisture" value={cell.fuelMoisture !== null ? `${(cell.fuelMoisture * 100).toFixed(1)}%` : 'Unavailable'} />
          <Row label="Wind speed" value={formatWindSpeed(cell.windSpeedKmh, windUnit)} />
          <Row label="Wind FROM bearing" value={cell.windFromDeg !== null ? `${Math.round(cell.windFromDeg)}°` : 'Unavailable'} />
        </div>
      </div>

      {onIgnite && (
        <div className="p-3 border-t border-[#5BAFF9]/20 bg-[#071734]/60">
          <button
            type="button"
            disabled={!canIgnite}
            onClick={() => onIgnite(cell.row, cell.col)}
            className="w-full py-2 px-3 rounded-lg text-xs font-medium bg-[#FF503D]/20 border border-[#FF503D]/55 text-[#EAF6FF] hover:bg-[#FF503D]/35 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Flame className="w-3.5 h-3.5" />
            {canIgnite ? 'Ignite this cell' : 'Cannot ignite this cell'}
          </button>
        </div>
      )}
    </aside>
  );
}

import {
  AlertTriangle,
  Clock,
  Droplets,
  Flame,
  MapPin,
  Pause,
  Play,
  ShieldCheck,
  SkipForward,
  Trees,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAgniStore } from '../store/useAgniStore';
import { FireMapCanvas } from '../components/simulation/FireMapCanvas';
import { WindCompass } from '../components/common/WindCompass';
import { CellInspectorDrawer } from '../components/simulation/CellInspectorDrawer';
import { formatSimClock, formatTemperature, formatWindSpeed } from '../utils/wind';
import { cellIndex } from '../utils/math';

export function MissionControlPage() {
  const simulation = useAgniStore((s) => s.simulation);
  const settings = useAgniStore((s) => s.settings);
  const mapBaseLayer = useAgniStore((s) => s.mapBaseLayer);
  const mapOverlays = useAgniStore((s) => s.mapOverlays);
  const selectedCell = useAgniStore((s) => s.selectedCell);
  const highlightedAgentId = useAgniStore((s) => s.highlightedAgentId);
  const setSelectedCell = useAgniStore((s) => s.setSelectedCell);
  const setMapBaseLayer = useAgniStore((s) => s.setMapBaseLayer);
  const toggleMapOverlay = useAgniStore((s) => s.toggleMapOverlay);
  const startSimulation = useAgniStore((s) => s.startSimulation);
  const pauseSimulation = useAgniStore((s) => s.pauseSimulation);
  const stepSimulation = useAgniStore((s) => s.stepSimulation);
  const igniteAt = useAgniStore((s) => s.igniteAt);
  const setActivePage = useAgniStore((s) => s.setActivePage);

  const m = simulation.metrics;
  const prevSnap = simulation.history.length >= 2 ? simulation.history[simulation.history.length - 2] : null;
  const activeDelta = prevSnap ? m.activeFireCells - prevSnap.metrics.activeFireCells : 0;
  const burnedDelta = prevSnap ? m.burnedAreaHa - prevSnap.metrics.burnedAreaHa : 0;

  const chartData = simulation.history.map((snap) => ({
    time: `T+${snap.elapsedMin}`,
    burned: snap.metrics.burnedAreaHa,
    active: snap.metrics.activeFireCells,
    resources: snap.metrics.resourcesConsumed,
  }));

  const latestDecision = simulation.decisions[0] ?? null;
  const alerts = simulation.events.filter((e) => e.severity !== 'info').slice(0, 4);
  const inspectedCell = selectedCell ? simulation.cells[cellIndex(selectedCell.row, selectedCell.col)] : null;

  const kpis = [
    {
      label: 'Active fire cells',
      value: String(m.activeFireCells),
      unit: 'cells',
      delta: prevSnap ? `${activeDelta >= 0 ? '+' : ''}${activeDelta} step` : 'Initial',
      icon: Flame,
      accent: 'text-[#FF503D]',
    },
    {
      label: 'Burned area',
      value: String(m.burnedAreaHa),
      unit: 'ha',
      delta: prevSnap ? `${burnedDelta >= 0 ? '+' : ''}${burnedDelta} ha` : '0 ha prior',
      icon: MapPin,
      accent: 'text-[#FF923F]',
    },
    {
      label: 'Unaffected burnable',
      value: String(m.unaffectedBurnableAreaHa),
      unit: 'ha',
      delta: `${m.totalBurnableCells > 0 ? Math.round((m.unburnedBurnableCells / m.totalBurnableCells) * 100) : 0}% intact`,
      icon: Trees,
      accent: 'text-[#20B486]',
    },
    {
      label: 'Units available',
      value: `${m.availableUnits}/${simulation.agents.length}`,
      unit: 'ready',
      delta: `${m.suppressingUnits + m.movingUnits} active`,
      icon: ShieldCheck,
      accent: 'text-[#5BAFF9]',
    },
    {
      label: 'Resources consumed',
      value: m.resourcesConsumed.toFixed(1),
      unit: 'units',
      delta: `${m.totalCapacityRemaining.toFixed(0)} left`,
      icon: Droplets,
      accent: 'text-[#46D9DE]',
    },
    {
      label: 'Elapsed time',
      value: formatSimClock(m.elapsedMin),
      unit: `${m.step} steps`,
      delta: '10 min/step',
      icon: Clock,
      accent: 'text-[#B9DEFF]',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Top KPI Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3" aria-label="Mission metrics">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="gb-panel rounded-xl px-3.5 py-3 flex flex-col justify-between min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#B9DEFF]/80">
                <span className="truncate">{k.label}</span>
                <Icon className={`w-3.5 h-3.5 shrink-0 ${k.accent}`} />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 min-w-0">
                <span className="text-xl font-semibold font-mono tabular-nums text-[#EAF6FF] truncate">{k.value}</span>
                <span className="text-[11px] text-[#B9DEFF]/65 shrink-0">{k.unit}</span>
              </div>
              <div className="mt-0.5 text-[10.5px] font-mono text-[#B9DEFF]/65 tabular-nums">{k.delta}</div>
            </div>
          );
        })}
      </section>

      {/* Main Map-First Split: ~70% Map / ~30% Intelligence Panel */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 flex flex-col gap-2.5 min-w-0">
          {/* Quick inline map toolbar — single clean row */}
          <div className="flex items-center justify-between gap-3 px-0.5 min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#B9DEFF] min-w-0">
              <span className="font-medium text-[#EAF6FF] whitespace-nowrap shrink-0">Synthetic Highland Forest</span>
              <span aria-hidden="true" className="hidden sm:inline text-[#5BAFF9]/40">·</span>
              <span className="hidden sm:inline truncate text-[#B9DEFF]/75">{simulation.engineLabel}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => (simulation.isRunning ? pauseSimulation() : startSimulation())}
                className="gb-btn-primary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {simulation.isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {simulation.isRunning ? 'Pause' : 'Start Simulation'}
              </button>
              <button
                type="button"
                onClick={() => stepSimulation()}
                disabled={simulation.isRunning}
                className="gb-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <SkipForward className="w-3.5 h-3.5" />
                +10 min
              </button>
              <button
                type="button"
                onClick={() => setActivePage('live-simulation')}
                className="gb-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap"
              >
                Full controls
              </button>
            </div>
          </div>

          {/* Dominant 64×64 Canvas Map */}
          <div className="h-[460px] lg:h-[520px] xl:h-[545px]">
            <FireMapCanvas
              state={simulation}
              baseLayer={mapBaseLayer}
              overlays={mapOverlays}
              showGrid={settings.showGridByDefault}
              selectedCell={selectedCell}
              highlightedAgentId={highlightedAgentId}
              reducedMotion={settings.reducedMotion}
              onCellClick={(c) => setSelectedCell(c)}
              onBaseLayerChange={setMapBaseLayer}
              onToggleOverlay={toggleMapOverlay}
              testId="mission-control-map"
            />
          </div>
        </div>

        {/* Right-Side Intelligence Panel */}
        <aside className="xl:col-span-4 flex flex-col gap-3 min-w-0">
          {/* A. Environmental Conditions */}
          <div className="gb-panel rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[13px] font-semibold text-[#EAF6FF]">Environmental conditions</h2>
              <span className="text-[10.5px] font-mono text-[#B9DEFF]/70">
                {simulation.weather.missingMeasurements ? 'Sensor loss' : 'Synthetic feed'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 items-center">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between border-b border-[#5BAFF9]/12 pb-1">
                  <span className="text-[#B9DEFF]/80">Temperature</span>
                  <span className="font-mono text-[#EAF6FF] tabular-nums">
                    {simulation.weather.missingMeasurements ? 'Unavailable' : formatTemperature(simulation.weather.temperatureC, settings.tempUnit)}
                  </span>
                </div>
                <div className="flex justify-between border-b border-[#5BAFF9]/12 pb-1">
                  <span className="text-[#B9DEFF]/80">Humidity</span>
                  <span className="font-mono text-[#EAF6FF] tabular-nums">
                    {simulation.weather.missingMeasurements ? 'Unavailable' : `${simulation.weather.humidityPct.toFixed(0)}%`}
                  </span>
                </div>
                <div className="flex justify-between border-b border-[#5BAFF9]/12 pb-1">
                  <span className="text-[#B9DEFF]/80">Fuel moisture</span>
                  <span className="font-mono text-[#EAF6FF] tabular-nums">
                    {simulation.weather.missingMeasurements ? 'Unavailable' : `${(simulation.weather.fuelMoisture * 100).toFixed(0)}%`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#B9DEFF]/80">Wind speed</span>
                  <span className="font-mono text-[#EAF6FF] tabular-nums">
                    {simulation.weather.missingMeasurements ? 'Unavailable' : formatWindSpeed(simulation.weather.windSpeedKmh, settings.windUnit)}
                  </span>
                </div>
              </div>
              <div className="flex justify-center">
                <WindCompass
                  windFromDeg={simulation.weather.windFromDeg}
                  windSpeedLabel={formatWindSpeed(simulation.weather.windSpeedKmh, settings.windUnit)}
                  size={104}
                />
              </div>
            </div>
          </div>

          {/* B. Resource Availability */}
          <div className="gb-panel rounded-xl p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-[13px] font-semibold text-[#EAF6FF]">Resource availability</h2>
              <button
                type="button"
                onClick={() => setActivePage('resource-management')}
                className="text-[11px] text-[#5BAFF9] hover:text-[#EAF6FF] transition-colors"
              >
                Inspect fleet
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center text-xs mb-3">
              <div className="py-2 rounded-lg bg-[#071734]/65">
                <div className="font-mono text-base font-semibold text-[#5BAFF9] tabular-nums">{m.availableUnits}</div>
                <div className="text-[10px] text-[#B9DEFF]/75">Ready</div>
              </div>
              <div className="py-2 rounded-lg bg-[#071734]/65">
                <div className="font-mono text-base font-semibold text-[#46D9DE] tabular-nums">{m.movingUnits + m.suppressingUnits + m.assignedUnits}</div>
                <div className="text-[10px] text-[#B9DEFF]/75">Active</div>
              </div>
              <div className="py-2 rounded-lg bg-[#071734]/65">
                <div className="font-mono text-base font-semibold text-[#F5C451] tabular-nums">{m.cooldownUnits}</div>
                <div className="text-[10px] text-[#B9DEFF]/75">Cooldown</div>
              </div>
              <div className="py-2 rounded-lg bg-[#071734]/65">
                <div className="font-mono text-base font-semibold text-[#FF503D] tabular-nums">{m.unavailableUnits}</div>
                <div className="text-[10px] text-[#B9DEFF]/75">Offline</div>
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[#B9DEFF]">
                <span>Physical capacity remaining</span>
                <span className="font-mono tabular-nums text-[#EAF6FF]">
                  {m.totalCapacityRemaining.toFixed(1)} / {m.totalMaxCapacity.toFixed(0)}
                </span>
              </div>
              <p className="text-[11px] text-[#B9DEFF]">{m.deployableCapacity} deployable / {m.failedCapacity} failed / {m.cooldownCapacity} held</p>
              <div className="h-1.5 rounded-full bg-[#071734] overflow-hidden">
                <div
                  className="h-full bg-[#5BAFF9] transition-all duration-200"
                  style={{ width: `${m.totalMaxCapacity > 0 ? Math.min(100, (m.totalCapacityRemaining / m.totalMaxCapacity) * 100) : 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* C. Intelligence Alerts */}
          <div className="gb-panel rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-[13px] font-semibold text-[#EAF6FF]">Intelligence alerts</h2>
              <AlertTriangle className="w-3.5 h-3.5 text-[#F5C451]" />
            </div>
            {alerts.length === 0 ? (
              <p className="text-xs text-[#B9DEFF]/70 py-2">
                No warning or escalation alerts yet. Start or step the simulation to monitor fireline dynamics.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {alerts.map((al) => (
                  <li key={al.id} className="pb-2 border-b border-[#5BAFF9]/12 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between font-mono text-[10px] mb-0.5">
                      <span className={al.severity === 'critical' ? 'text-[#FF503D]' : 'text-[#F5C451]'}>
                        {al.severity.toUpperCase()} · {al.category}
                      </span>
                      <span className="text-[#B9DEFF]/60">{formatSimClock(al.timestampMin)}</span>
                    </div>
                    <p className="text-[#EAF6FF]/90 leading-snug">{al.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* D. Latest Autonomous Decision */}
          <div className="gb-panel rounded-xl p-4 flex-1">
            <h2 className="text-[13px] font-semibold text-[#EAF6FF] mb-2">Latest dispatch decision</h2>
            {latestDecision ? (
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[#5BAFF9] font-medium">
                  <span>{latestDecision.agentName}</span>
                  <span className="font-mono text-[10.5px]">R{latestDecision.targetCell.row} C{latestDecision.targetCell.col}</span>
                </div>
                <p className="text-[#B9DEFF]/90 leading-relaxed">{latestDecision.reason}</p>
                <div className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] font-mono text-[#B9DEFF]/70">
                  <span>ETA {latestDecision.estimatedTravelMin} min</span>
                  <span>Risk {Math.round(latestDecision.predictedRisk * 100)}%</span>
                  <span>Cap {latestDecision.remainingCapacity}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#B9DEFF]/70 leading-relaxed">
                No agent allocations executed yet. Advance the simulation by one step (+10 min) to dispatch units and inspect the rationale.
              </p>
            )}
          </div>
        </aside>
      </section>

      {/* Bottom Analytics Area */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 gb-panel rounded-xl p-4">
          <h2 className="text-[13px] font-semibold text-[#EAF6FF] mb-3">Burned area over time (ha)</h2>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="mcBurnGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF923F" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#FF923F" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(91,175,249,0.12)" />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#B9DEFF' }} stroke="rgba(91,175,249,0.2)" />
                <YAxis tick={{ fontSize: 10, fill: '#B9DEFF' }} stroke="rgba(91,175,249,0.2)" width={36} />
                <Tooltip contentStyle={{ background: '#0A1F44', border: '1px solid rgba(91,175,249,0.35)', borderRadius: 8, fontSize: 11, color: '#EAF6FF' }} />
                <Area type="monotone" dataKey="burned" name="Burned (ha)" stroke="#FF923F" fill="url(#mcBurnGrad)" strokeWidth={2} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 gb-panel rounded-xl p-4">
          <h2 className="text-[13px] font-semibold text-[#EAF6FF] mb-3">Active fire &amp; resource usage</h2>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(91,175,249,0.12)" />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#B9DEFF' }} stroke="rgba(91,175,249,0.2)" />
                <YAxis tick={{ fontSize: 10, fill: '#B9DEFF' }} stroke="rgba(91,175,249,0.2)" width={36} />
                <Tooltip contentStyle={{ background: '#0A1F44', border: '1px solid rgba(91,175,249,0.35)', borderRadius: 8, fontSize: 11, color: '#EAF6FF' }} />
                <Line type="monotone" dataKey="active" name="Active fire cells" stroke="#FF503D" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="resources" name="Resources used" stroke="#5BAFF9" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 gb-panel rounded-xl p-4 flex flex-col">
          <h2 className="text-[13px] font-semibold text-[#EAF6FF] mb-2">Simulation event log</h2>
          <div className="flex-1 max-h-44 overflow-y-auto divide-y divide-[#5BAFF9]/12 pr-1">
            {simulation.events.slice(0, 12).map((ev) => (
              <div key={ev.id} className="py-1.5 text-[11.5px] flex items-start gap-2.5">
                <span className="font-mono text-[10px] text-[#5BAFF9] shrink-0 pt-0.5 tabular-nums">
                  {formatSimClock(ev.timestampMin)}
                </span>
                <span className="text-[#EAF6FF]/88 leading-snug">{ev.message}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <CellInspectorDrawer
        cell={inspectedCell}
        tempUnit={settings.tempUnit}
        windUnit={settings.windUnit}
        onClose={() => setSelectedCell(null)}
        onIgnite={(r, c) => igniteAt({ row: r, col: c })}
      />
    </div>
  );
}

import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Power, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useAgniStore } from '../store/useAgniStore';
import { FireMapCanvas } from '../components/simulation/FireMapCanvas';
import { formatSimClock } from '../utils/wind';

export function ResourceManagementPage() {
  const simulation = useAgniStore((s) => s.simulation);
  const settings = useAgniStore((s) => s.settings);
  const highlightedAgentId = useAgniStore((s) => s.highlightedAgentId);
  const setHighlightedAgentId = useAgniStore((s) => s.setHighlightedAgentId);
  const setAgentAvailability = useAgniStore((s) => s.setAgentAvailability);
  const recalculateAllocation = useAgniStore((s) => s.recalculateAllocation);
  const stepSimulation = useAgniStore((s) => s.stepSimulation);

  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const inspectedAgent = simulation.agents.find((a) => a.id === inspectedId) ?? null;

  const utilData = simulation.agents.map((ag) => ({
    name: ag.shortCode + '-' + ag.id.slice(-2),
    used: ag.resourcesConsumed,
    remaining: ag.remainingCapacity,
  }));

  const stateColor = (state: string) => {
    switch (state) {
      case 'suppressing':
        return 'text-[#46D9DE]';
      case 'moving':
      case 'returning':
      case 'assigned':
        return 'text-[#5BAFF9]';
      case 'cooldown':
      case 'refilling':
        return 'text-[#F5C451]';
      case 'unavailable':
        return 'text-[#FF503D]';
      default:
        return 'text-[#20B486]';
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <section className="gb-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#EAF6FF]">Autonomous multi-agent coordination</h2>
          <p className="text-xs text-[#B9DEFF]/80 mt-0.5">
            Synthetic provisional fleet definitions using A* grid pathfinding, slope &amp; water constraints, non-negative capacity, and cooldown enforcement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              recalculateAllocation();
              stepSimulation();
            }}
            className="gb-btn-primary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Recalculate allocation
          </button>
        </div>
      </section>

      {/* Top Split: Agent Cards + Live Route Map */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
          {simulation.agents.map((ag) => {
            const capPct = ag.maxCapacity > 0 ? Math.max(0, Math.min(100, (ag.remainingCapacity / ag.maxCapacity) * 100)) : 0;
            const selected = highlightedAgentId === ag.id;
            return (
              <div
                key={ag.id}
                className={`rounded-xl p-3.5 flex flex-col gap-2.5 transition-all ${
                  selected ? 'gb-panel-selected' : 'gb-panel'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHighlightedAgentId(selected ? null : ag.id);
                      setInspectedId(ag.id);
                    }}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-xs font-semibold text-[#EAF6FF] truncate">{ag.name}</div>
                    <div className="text-[10.5px] font-mono text-[#B9DEFF]/75">
                      {ag.id} · {ag.type.replace('_', ' ')}
                    </div>
                  </button>
                  <span className={`text-[10.5px] font-mono font-semibold shrink-0 ${stateColor(ag.state)}`}>
                    {ag.state}
                  </span>
                </div>

                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between text-[#B9DEFF]/80 font-mono tabular-nums">
                    <span>Capacity</span>
                    <span className="text-[#EAF6FF]">{ag.remainingCapacity.toFixed(1)}/{ag.maxCapacity}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#071734] overflow-hidden">
                    <div className="h-full bg-[#5BAFF9]" style={{ width: `${capPct}%` }} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[10.5px] font-mono text-[#B9DEFF]/75 tabular-nums">
                  <span>Pos R{ag.position.row} C{ag.position.col}</span>
                  <span className="text-right">
                    {ag.targetPosition ? `→ R${ag.targetPosition.row} C${ag.targetPosition.col}` : 'Standby'}
                  </span>
                  <span>Dist {(ag.travelDistanceM / 1000).toFixed(2)} km</span>
                  <span className="text-right">
                    {ag.remainingCooldownSteps > 0 ? `CD ${ag.remainingCooldownSteps * 10}m` : `ETA ${ag.estimatedArrivalMin ?? 0}m`}
                  </span>
                </div>

                <div className="pt-2 border-t border-[#5BAFF9]/15 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setAgentAvailability(ag.id, !ag.available)}
                    className={`text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                      ag.available ? 'text-[#FF923F] hover:text-[#FF503D]' : 'text-[#20B486] hover:text-[#46D9DE]'
                    }`}
                  >
                    <Power className="w-3 h-3" />
                    {ag.available ? 'Simulate failure' : 'Restore unit'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectedId(ag.id)}
                    className="text-[11px] text-[#5BAFF9] hover:text-[#EAF6FF]"
                  >
                    Details
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="xl:col-span-7 h-[430px] lg:h-[490px]">
          <FireMapCanvas
            state={simulation}
            overlays={{ fire: true, agents: true, routes: true, containment: true }}
            highlightedAgentId={highlightedAgentId}
            reducedMotion={settings.reducedMotion}
            label={
              highlightedAgentId
                ? `Tracking route for ${highlightedAgentId}`
                : 'Fleet positions & A* routes (click a unit card)'
            }
            testId="resource-map"
          />
        </div>
      </div>

      {/* Bottom Row: Capacity Chart + Decision Explanations */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 gb-panel rounded-xl p-4">
          <h3 className="text-[13px] font-semibold text-[#EAF6FF] mb-3">Unit capacity utilisation</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={utilData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(91,175,249,0.12)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#B9DEFF' }} />
                <YAxis tick={{ fontSize: 10, fill: '#B9DEFF' }} width={34} />
                <Tooltip contentStyle={{ background: '#0A1F44', border: '1px solid rgba(91,175,249,0.35)', fontSize: 11 }} />
                <Bar dataKey="remaining" stackId="a" name="Remaining" fill="#5BAFF9" isAnimationActive={false} />
                <Bar dataKey="used" stackId="a" name="Consumed" fill="#1579E6" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-7 gb-panel rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[13px] font-semibold text-[#EAF6FF] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#5BAFF9]" />
              Assignment decision explanations
            </h3>
            <span className="text-[11px] font-mono text-[#B9DEFF]/70">{simulation.decisions.length} logged</span>
          </div>

          {simulation.decisions.length === 0 ? (
            <p className="text-xs text-[#B9DEFF]/75 py-8 text-center">
              No assignments recorded yet. Click “Recalculate allocation” or advance the simulation by one step.
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-[#5BAFF9]/12 pr-1 space-y-2">
              {simulation.decisions.slice(0, 12).map((d) => (
                <div key={d.id} className="pt-2 first:pt-0 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#EAF6FF]">
                      {d.agentName} <span className="text-[#5BAFF9] font-mono">→ R{d.targetCell.row} C{d.targetCell.col}</span>
                    </span>
                    <span className="font-mono text-[10.5px] text-[#B9DEFF]/75 tabular-nums">
                      {formatSimClock(d.timestampMin)} · Risk {d.allocation?.probability===null?'n/a':Math.round(d.predictedRisk * 100)+'%'} · ETA {d.estimatedTravelMin}m
                    </span>
                  </div>
                  <p className="text-[#B9DEFF]/88 leading-snug">{d.reason}</p>
                  {d.alternativeConsidered && (
                    <p className="text-[10.5px] text-[#B9DEFF]/60">Alternative considered: {d.alternativeConsidered}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Agent Inspection Drawer */}
      {inspectedAgent && (
        <aside className="fixed right-4 top-20 bottom-4 w-80 max-w-[calc(100vw-2rem)] z-40 gb-panel rounded-xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#5BAFF9]/20 bg-[#071734]/70">
            <div>
              <h3 className="text-sm font-semibold text-[#EAF6FF]">{inspectedAgent.name}</h3>
              <p className="text-[11px] font-mono text-[#B9DEFF]/75">{inspectedAgent.id} · {inspectedAgent.type.replace('_', ' ')}</p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedId(null)}
              className="p-1.5 rounded text-[#B9DEFF] hover:text-[#EAF6FF]"
              aria-label="Close agent inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4 overflow-y-auto space-y-2 text-xs">
            {[
              ['Status', inspectedAgent.state],
              ['Current cell', `R${inspectedAgent.position.row} C${inspectedAgent.position.col}`],
              ['Target cell', inspectedAgent.targetPosition ? `R${inspectedAgent.targetPosition.row} C${inspectedAgent.targetPosition.col}` : 'None'],
              ['Move speed', `${inspectedAgent.speedCellsPerStep} cells / 10 min`],
              ['Capacity remaining', `${inspectedAgent.remainingCapacity.toFixed(1)} / ${inspectedAgent.maxCapacity}`],
              ['Resources consumed', `${inspectedAgent.resourcesConsumed.toFixed(1)} units`],
              ['Suppression radius', `${inspectedAgent.suppressionRadiusCells} cell(s)`],
              ['Cooldown period', `${inspectedAgent.cooldownSteps * 10} min`],
              ['Remaining cooldown', `${inspectedAgent.remainingCooldownSteps * 10} min`],
              ['Can cross water', inspectedAgent.canCrossWater ? 'Yes (aerial)' : 'No'],
              ['Max slope limit', `${inspectedAgent.maxAccessibleSlopeDeg}°`],
              ['Cells suppressed', String(inspectedAgent.cellsSuppressed)],
              ['Total travel dist.', `${(inspectedAgent.travelDistanceM / 1000).toFixed(2)} km`],
              ['Constraint violations', String(inspectedAgent.constraintViolations)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1.5 border-b border-[#5BAFF9]/12">
                <span className="text-[#B9DEFF]/80">{k}</span>
                <span className="font-mono text-[#EAF6FF] tabular-nums">{v}</span>
              </div>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}

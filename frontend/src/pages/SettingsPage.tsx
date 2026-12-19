import { Activity, RefreshCw, RotateCcw } from 'lucide-react';
import type { StrategyId } from '../types/domain';
import { useAgniStore } from '../store/useAgniStore';
import { STRATEGY_META } from '../simulation/constants';

export function SettingsPage() {
  const settings = useAgniStore((s) => s.settings);
  const backendStatus = useAgniStore((s) => s.backendStatus);
  const backendMessage = useAgniStore((s) => s.backendMessage);
  const backendLatencyMs = useAgniStore((s) => s.backendLatencyMs);
  const updateSettings = useAgniStore((s) => s.updateSettings);
  const resetSettings = useAgniStore((s) => s.resetSettings);
  const checkBackendConnection = useAgniStore((s) => s.checkBackendConnection);
  const resetSimulation = useAgniStore((s) => s.resetSimulation);

  return (
    <div className="max-w-4xl space-y-4">
      {/* Backend & Engine Mode */}
      <section className="gb-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#EAF6FF]">Engine mode &amp; Python FastAPI backend</h2>
            <p className="text-xs text-[#B9DEFF]/80">
              AGNI never silently falls back to synthetic demo mode when Python backend mode is enabled.
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold ${
              backendStatus === 'connected'
                ? 'text-[#20B486]'
                : backendStatus === 'error'
                  ? 'text-[#FF503D]'
                  : 'text-[#F5C451]'
            }`}
          >
            {backendStatus}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="text-[#B9DEFF]">Backend base URL</span>
            <input
              type="url"
              value={settings.backendUrl}
              onChange={(e) => updateSettings({ backendUrl: e.target.value })}
              placeholder="http://127.0.0.1:8000"
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
            />
          </label>

          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2.5 cursor-pointer py-2 px-3 rounded-lg bg-[#071734]/70 border border-[#5BAFF9]/20">
              <input
                type="checkbox"
                checked={settings.demoMode}
                onChange={(e) => updateSettings({ demoMode: e.target.checked })}
                className="accent-[#1579E6]"
              />
              <span className="text-[#EAF6FF] font-medium">Synthetic Demonstration Mode (offline)</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#5BAFF9]/15 text-xs">
          <div className="flex items-center gap-2 text-[#B9DEFF]/85">
            <Activity className="w-4 h-4 text-[#5BAFF9]" />
            <span>{backendMessage}</span>
            {backendLatencyMs !== null && (
              <span className="font-mono text-[#5BAFF9]">({backendLatencyMs} ms)</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => checkBackendConnection()}
            disabled={backendStatus === 'connecting'}
            className="gb-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${backendStatus === 'connecting' ? 'animate-spin' : ''}`} />
            Test connection
          </button>
        </div>
      </section>

      {/* Simulation Defaults & Display Preferences */}
      <section className="gb-panel rounded-xl p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-[#EAF6FF]">Simulation &amp; interface preferences</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="space-y-1">
            <span className="text-[#B9DEFF]">Theme</span>
            <select
              value="glacier-blue"
              disabled
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF] opacity-80"
            >
              <option value="glacier-blue">Glacier Blue (Default)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#B9DEFF]">Temperature unit</span>
            <select
              value={settings.tempUnit}
              onChange={(e) => updateSettings({ tempUnit: e.target.value as 'C' | 'F' })}
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
            >
              <option value="C">Celsius (°C)</option>
              <option value="F">Fahrenheit (°F)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#B9DEFF]">Wind speed unit</span>
            <select
              value={settings.windUnit}
              onChange={(e) => updateSettings({ windUnit: e.target.value as 'km/h' | 'm/s' })}
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
            >
              <option value="km/h">km/h</option>
              <option value="m/s">m/s</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#B9DEFF]">Default strategy</span>
            <select
              value={settings.defaultStrategy}
              onChange={(e) => updateSettings({ defaultStrategy: e.target.value as StrategyId })}
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
            >
              {Object.entries(STRATEGY_META).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#B9DEFF]">Default random seed</span>
            <input
              type="number"
              value={settings.defaultSeed}
              onChange={(e) => updateSettings({ defaultSeed: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[#B9DEFF]">Default playback speed</span>
            <select
              value={settings.defaultPlaybackSpeed}
              onChange={(e) => updateSettings({ defaultPlaybackSpeed: Number(e.target.value) as 0.5 | 1 | 2 | 5 | 10 })}
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 font-mono text-[#EAF6FF]"
            >
              <option value={0.5}>0.5x</option>
              <option value={1}>1x</option>
              <option value={2}>2x</option>
              <option value={5}>5x</option>
              <option value={10}>10x</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-5 pt-2">
          <label className="flex items-center gap-2 cursor-pointer text-[#EAF6FF]">
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => updateSettings({ reducedMotion: e.target.checked })}
              className="accent-[#1579E6]"
            />
            <span>Reduced motion</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-[#EAF6FF]">
            <input
              type="checkbox"
              checked={settings.showGridByDefault}
              onChange={(e) => updateSettings({ showGridByDefault: e.target.checked })}
              className="accent-[#1579E6]"
            />
            <span>Show 64×64 cell grid overlay</span>
          </label>
        </div>

        <div className="pt-3 border-t border-[#5BAFF9]/15 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => resetSimulation({ seed: settings.defaultSeed, strategy: settings.defaultStrategy })}
            className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs"
          >
            Apply seed &amp; strategy to active simulation
          </button>
          <button
            type="button"
            onClick={resetSettings}
            className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 text-[#FF923F]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset settings
          </button>
        </div>
      </section>
    </div>
  );
}

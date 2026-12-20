import {MlStatus} from '../simulation/ForecastLayer';
import {apiRequest} from '../../services/apiClient';
import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  FileText,
  Flame,
  GitCompareArrows,
  LayoutDashboard,
  Maximize2,
  Menu,
  Minimize2,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { PageId } from '../../types/domain';
import { useAgniStore } from '../../store/useAgniStore';
import { APP_VERSION } from '../../simulation/constants';
import { formatSimClock } from '../../utils/wind';
import { AgniLogo } from '../common/AgniLogo';

interface NavGroup {
  title: string;
  items: Array<{ id: PageId; num: string; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [{ id: 'mission-control', num: '01', label: 'Mission Control', icon: LayoutDashboard }],
  },
  {
    title: 'Simulation',
    items: [
      { id: 'live-simulation', num: '02', label: 'Live Simulation', icon: Flame },
      { id: 'predictive-intelligence', num: '03', label: 'Predictive Intelligence', icon: Sparkles },
      { id: 'resource-management', num: '04', label: 'Resource Management', icon: ShieldAlert },
      { id: 'strategy-comparison', num: '05', label: 'Strategy Comparison', icon: GitCompareArrows },
    ],
  },
  {
    title: 'AI & Data',
    items: [
      { id: 'data-intelligence', num: '06', label: 'Data Intelligence', icon: Database },
      { id: 'ai-research-lab', num: '07', label: 'AI Research Lab', icon: Cpu },
    ],
  },
  {
    title: 'Analytics',
    items: [{ id: 'reports-history', num: '08', label: 'Reports & History', icon: FileText }],
  },
  {
    title: 'System',
    items: [{ id: 'settings', num: '09', label: 'Settings', icon: Settings }],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  'mission-control': 'Mission Control',
  'live-simulation': 'Live Simulation',
  'predictive-intelligence': 'Predictive Intelligence',
  'resource-management': 'Autonomous Resource Management',
  'strategy-comparison': 'Strategy Comparison',
  'data-intelligence': 'Data Intelligence',
  'ai-research-lab': 'AI Research Lab',
  'reports-history': 'Reports & History',
  settings: 'Settings',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const activePage = useAgniStore((s) => s.activePage);
  const setActivePage = useAgniStore((s) => s.setActivePage);
  const sidebarCollapsed = useAgniStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAgniStore((s) => s.toggleSidebar);
  const notificationsOpen = useAgniStore((s) => s.notificationsOpen);
  const setNotificationsOpen = useAgniStore((s) => s.setNotificationsOpen);
  const simulation = useAgniStore((s) => s.simulation);
  const engineMode = useAgniStore((s) => s.engineMode);

  const resetSimulation = useAgniStore((s) => s.resetSimulation);
  const lastError = useAgniStore((s) => s.lastError);
  const clearError = useAgniStore((s) => s.clearError);
  const reducedMotion = useAgniStore((s) => s.settings.reducedMotion);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const recentAlerts = simulation.events.filter((e) => e.severity !== 'info').slice(0, 8);

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const url=useAgniStore(s=>s.settings.backendUrl);
  const [backendStatusText,setHealth]=useState('Checking');
  React.useEffect(()=>{
    const controller=new AbortController();
    const check=()=>apiRequest<{trainingAvailable:boolean;activeModelId?:string|null}>(url,'/api/health',{signal:controller.signal,timeoutMs:3500})
      .then(h=>{if(!controller.signal.aborted)setHealth((h.activeModelId || h.trainingAvailable) ? 'Connected' : 'Unavailable')})
      .catch(()=>{if(!controller.signal.aborted)setHealth('Disconnected')});
    check();
    const interval=setInterval(check,15000);
    return ()=>{controller.abort();clearInterval(interval)};
  },[url]);
  const backendStatus=backendStatusText.toLowerCase();
  const sidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#071734] border-r border-[#5BAFF9]/18">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-3.5 h-16 border-b border-[#5BAFF9]/16 shrink-0">
        <AgniLogo compact={sidebarCollapsed && !isMobile} />
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="p-1.5 rounded-md text-[#B9DEFF] hover:text-[#EAF6FF]"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 rounded-md text-[#B9DEFF]/80 hover:text-[#EAF6FF] hover:bg-[#1579E6]/20 transition-colors"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {(!sidebarCollapsed || isMobile) && (
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#B9DEFF]/55 tracking-wide">
                {group.title}
              </div>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePage(item.id);
                        setMobileNavOpen(false);
                      }}
                      title={sidebarCollapsed && !isMobile ? `${item.num}. ${item.label}` : undefined}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1579E6] text-[#EAF6FF] shadow-[inset_0_1px_0_rgba(234,246,255,0.28)]'
                          : 'text-[#B9DEFF]/85 hover:text-[#EAF6FF] hover:bg-[#0D3E7C]/55'
                      } ${sidebarCollapsed && !isMobile ? 'justify-center px-0' : ''}`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {(!sidebarCollapsed || isMobile) && (
                        <>
                          <span className="font-mono text-[10.5px] opacity-65 tabular-nums">{item.num}</span>
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Sidebar Footer */}
      <div className="border-t border-[#5BAFF9]/16 p-3 text-[11px] text-[#B9DEFF]/75 space-y-1.5 shrink-0">
        {sidebarCollapsed && !isMobile ? (
          <div className="flex flex-col items-center gap-1" title={`${backendStatusText} · v${APP_VERSION}`}>
            <Activity className={`w-4 h-4 ${backendStatus === 'connected' ? 'text-[#20B486]' : 'text-[#5BAFF9]'}`} />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#B9DEFF]/60">Engine</span>
              <span className="font-medium text-[#EAF6FF]">{engineMode === 'demo' ? 'Local TypeScript' : 'FastAPI'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#B9DEFF]/60">ML service</span>
              <span className={`font-medium ${backendStatus === 'connected' ? 'text-[#20B486]' : backendStatus === 'error' ? 'text-[#FF503D]' : 'text-[#F5C451]'}`}>
                {backendStatusText}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#B9DEFF]/60">Dataset</span>
              <span className="text-[#EAF6FF]/85 truncate">{simulation.terrain.isSynthetic?'Synthetic terrain':'Imported terrain'}</span>
            </div>
            <div className="pt-1 border-t border-[#5BAFF9]/12 flex items-center justify-between text-[10px] font-mono text-[#B9DEFF]/50">
              <span>Ooty Hacks 2026</span>
              <span>v{APP_VERSION}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen flex bg-[#0A1F44] text-[#EAF6FF] ${reducedMotion ? 'reduce-motion' : ''}`}>
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block no-print shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-16' : 'w-[244px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print flex">
          <div className="w-64 max-w-[82vw] h-full shadow-2xl">{sidebarContent(true)}</div>
          <button
            type="button"
            className="flex-1 bg-black/55"
            aria-label="Close mobile menu overlay"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Command Bar */}
        <header className="no-print sticky top-0 z-30 h-14 px-4 lg:px-5 bg-[#0A1F44]/90 backdrop-blur-md border-b border-[#5BAFF9]/20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#0D3E7C]/60"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-[15px] font-semibold text-[#EAF6FF] truncate whitespace-nowrap">
                  {PAGE_TITLES[activePage]}
                </h1>
                <span className="hidden sm:inline text-[#5BAFF9]/40" aria-hidden="true">·</span>
                <span className="hidden sm:inline text-xs text-[#B9DEFF]/80 truncate whitespace-nowrap">
                  {simulation.config.name}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Simulation Clock & State */}
            <div className="hidden md:flex items-center gap-2 text-xs text-[#B9DEFF] font-mono tabular-nums px-2.5 py-1 rounded-md bg-[#0D3E7C]/45 border border-[#5BAFF9]/20">
              <span>{formatSimClock(simulation.elapsedMin)}</span>
              <span className="text-[#5BAFF9]/40">·</span>
              <span className={simulation.isRunning ? 'text-[#20B486] font-semibold' : 'text-[#F5C451]'}>
                {simulation.isRunning ? 'Running' : 'Paused'}
              </span>
            </div>

            {/* Engine Mode Metadata */}
            <span className="hidden xl:inline text-[11px] text-[#B9DEFF]/85 whitespace-nowrap">
              {engineMode === 'demo' ? 'Local TypeScript' : 'Python backend'}
              <span className="mx-1.5 text-[#5BAFF9]/40">·</span>
              <span className={backendStatus === 'connected' ? 'text-[#20B486]' : 'text-[#F5C451]'}>
                ML {backendStatusText}
              </span>
            </span>

            {/* Notification Centre */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                className="p-1.5 rounded-md text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#0D3E7C]/60 transition-colors relative"
                aria-label="Toggle notification centre"
                aria-expanded={notificationsOpen}
              >
                <Bell className="w-4 h-4" />
                {recentAlerts.length > 0 && (
                  <span className="sr-only">{recentAlerts.length} alerts</span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl bg-[#0A1F44] border border-[#5BAFF9]/35 shadow-2xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#5BAFF9]/20 bg-[#071734]">
                    <span className="text-xs font-semibold text-[#EAF6FF]">Intelligence alerts</span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      className="text-[#B9DEFF]/75 hover:text-[#EAF6FF]"
                      aria-label="Close alerts"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#5BAFF9]/12">
                    {recentAlerts.length === 0 ? (
                      <div className="p-4 text-xs text-[#B9DEFF]/70 text-center">
                        No warning or critical alerts recorded yet.
                      </div>
                    ) : (
                      recentAlerts.map((al) => (
                        <div key={al.id} className="px-3.5 py-2.5 text-xs space-y-0.5">
                          <div className="flex items-center justify-between font-mono text-[10.5px]">
                            <span className={al.severity === 'critical' ? 'text-[#FF503D]' : 'text-[#F5C451]'}>
                              {al.severity === 'critical' ? 'Critical' : 'Warning'} · {al.category}
                            </span>
                            <span className="text-[#B9DEFF]/60">{formatSimClock(al.timestampMin)}</span>
                          </div>
                          <p className="text-[#EAF6FF]/90 leading-snug">{al.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Reset Scenario */}
            <button
              type="button"
              onClick={() => resetSimulation()}
              className="gb-btn-secondary px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              aria-label="Reset scenario"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={handleFullscreen}
              className="hidden sm:inline-flex p-1.5 rounded-md text-[#B9DEFF] hover:text-[#EAF6FF] hover:bg-[#0D3E7C]/60 transition-colors"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Honest Backend Error Banner (never silent fallback) */}
        {lastError && (
          <div className="no-print mx-4 lg:mx-5 mt-3 px-4 py-2.5 rounded-lg bg-[#E92F42]/18 border border-[#E92F42]/50 text-xs text-[#EAF6FF] flex items-center justify-between gap-3">
            <span>
              <strong className="font-semibold text-[#FF923F]">Backend error:</strong> {lastError} (No silent fallback to demo mode.)
            </span>
            <button type="button" onClick={clearError} className="text-[#B9DEFF] hover:text-[#EAF6FF] whitespace-nowrap">
              Dismiss
            </button>
          </div>
        )}

        {/* Active Page Content */}
        <main data-page={activePage} className="flex-1 min-w-0 p-4 lg:p-5">
          <MlStatus.Provider value={backendStatusText}>{children}</MlStatus.Provider>
        </main>

        {/* Quiet research prototype disclaimer footer */}
        <footer className="no-print px-5 py-2.5 border-t border-[#5BAFF9]/12 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#B9DEFF]/60">
          <span>
            AGNI · Autonomous Geospatial Network Intelligence · Predict. Coordinate. Contain.
          </span>
          <span className="flex items-center gap-1.5">
            <BarChart3 className="w-3 h-3 text-[#5BAFF9]/70" />
            <span>Synthetic demonstration — unvalidated research prototype (not for real-world emergency response)</span>
          </span>
        </footer>
      </div>
    </div>
  );
}

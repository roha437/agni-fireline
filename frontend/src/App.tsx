import { useEffect } from 'react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { useAgniStore } from './store/useAgniStore';
import { MissionControlPage } from './pages/MissionControlPage';
import { LiveSimulationPage } from './pages/LiveSimulationPage';
import { PredictiveIntelligencePage } from './pages/PredictiveIntelligencePage';
import { ResourceManagementPage } from './pages/ResourceManagementPage';
import { StrategyComparisonPage } from './pages/StrategyComparisonPage';
import { DataIntelligencePage } from './pages/DataIntelligencePage';
import { AiResearchLabPage } from './pages/AiResearchLabPage';
import { ReportsHistoryPage } from './pages/ReportsHistoryPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const activePage = useAgniStore((s) => s.activePage);
  const isRunning = useAgniStore((s) => s.simulation.isRunning);
  const playbackSpeed = useAgniStore((s) => s.simulation.playbackSpeed);
  const stepSimulation = useAgniStore((s) => s.stepSimulation);

  // Single centralized simulation tick loop — survives page navigation without duplicate timers.
  // Playback speed controls visual cadence only; each step always advances exactly 10 virtual minutes.
  useEffect(() => {
    if (!isRunning) return;
    const baseMs = 1100;
    const intervalMs = Math.max(95, Math.round(baseMs / playbackSpeed));
    const id = window.setInterval(() => {
      const state = useAgniStore.getState();
      if (!state.simulation.isRunning) return;
      if (state.simulation.step >= state.simulation.config.maxSteps) {
        state.pauseSimulation();
        return;
      }
      void stepSimulation();
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [isRunning, playbackSpeed, stepSimulation]);

  const renderPage = () => {
    switch (activePage) {
      case 'mission-control':
        return <MissionControlPage />;
      case 'live-simulation':
        return <LiveSimulationPage />;
      case 'predictive-intelligence':
        return <PredictiveIntelligencePage />;
      case 'resource-management':
        return <ResourceManagementPage />;
      case 'strategy-comparison':
        return <StrategyComparisonPage />;
      case 'data-intelligence':
        return <DataIntelligencePage />;
      case 'ai-research-lab':
        return <AiResearchLabPage />;
      case 'reports-history':
        return <ReportsHistoryPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <MissionControlPage />;
    }
  };

  return (
    <ErrorBoundary>
      <AppShell>{renderPage()}</AppShell>
    </ErrorBoundary>
  );
}

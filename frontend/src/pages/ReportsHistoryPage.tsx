import {ExperimentCharts,HistoryCharts} from '../components/MeasuredCharts';
import { useState } from 'react';
import { Download, FileText, Play, Printer, Save, Trash2 } from 'lucide-react';
import { useAgniStore } from '../store/useAgniStore';
import { downloadTextFile } from '../utils/math';
import { formatSimClock } from '../utils/wind';
import { STRATEGY_META } from '../simulation/constants';

export function ReportsHistoryPage() {
  const reports = useAgniStore((s) => s.reports);
  const savedScenarios = useAgniStore((s) => s.savedScenarios);
  const saveCurrentReport = useAgniStore((s) => s.saveCurrentReport);
  const deleteReport = useAgniStore((s) => s.deleteReport);
  const loadScenario = useAgniStore((s) => s.loadScenario);
  const deleteScenario = useAgniStore((s) => s.deleteScenario);

  const [reportTitle, setReportTitle] = useState('');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(reports[0]?.id ?? null);

  const activeReport = reports.find((r) => r.id === selectedReportId) ?? reports[0] ?? null;

  const handleGenerate = () => {
    const rep = saveCurrentReport(reportTitle);
    setSelectedReportId(rep.id);
    setReportTitle('');
  };

  const handleExportCsv = () => {
    if (!activeReport) return;
    const lines = ['elapsedMin,burnedAreaHa,activeFireCells,resourcesConsumed,affectedAreaHa,travelKm,windFrom,speedKmh,humidity,tempC,seed,strategy'];
    for (const row of activeReport.timeSeries) {
      lines.push([row.elapsedMin,row.burnedAreaHa,row.activeFireCells,row.resourcesConsumed,row.affectedAreaHa,row.travelKm,row.windFrom,row.speedKmh,row.humidity,row.tempC,activeReport.randomSeed,activeReport.strategy].join(','));
    }
    downloadTextFile(lines.join('\n'), `agni-report-${activeReport.id}.csv`, 'text/csv');
  };

  const handleExportJson = () => {
    if (!activeReport) return;
    downloadTextFile(JSON.stringify(activeReport, null, 2), `agni-report-${activeReport.id}.json`, 'application/json');
  };

  return (
    <div className="space-y-4">
      <ExperimentCharts/>
      {/* Generate Snapshot Bar */}
      <section className="no-print gb-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#EAF6FF]">Reports &amp; simulation history</h2>
          <p className="text-xs text-[#B9DEFF]/80">Save reproducible simulation records, reload scenarios, export CSV/JSON, or print clean PDF reports.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={reportTitle}
            onChange={(e) => setReportTitle(e.target.value)}
            placeholder="Report title (optional)"
            aria-label="Report title"
            className="px-3 py-1.5 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 text-xs text-[#EAF6FF]"
          />
          <button
            type="button"
            onClick={handleGenerate}
            className="gb-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save current report
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left List */}
        <aside className="no-print xl:col-span-4 space-y-4">
          <div className="gb-panel rounded-xl p-4 space-y-2.5">
            <h3 className="text-[13px] font-semibold text-[#EAF6FF]">Saved reports ({reports.length})</h3>
            {reports.length === 0 ? (
              <p className="text-xs text-[#B9DEFF]/70 py-4 text-center">No reports saved yet.</p>
            ) : (
              reports.map((rep) => (
                <div
                  key={rep.id}
                  className={`rounded-lg p-3 border text-xs flex items-start justify-between gap-2 ${
                    activeReport?.id === rep.id
                      ? 'bg-[#1579E6]/22 border-[#5BAFF9]/55'
                      : 'bg-[#071734]/55 border-[#5BAFF9]/15'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedReportId(rep.id)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="font-medium text-[#EAF6FF] truncate">{rep.scenarioName}</div>
                    <div className="text-[10.5px] font-mono text-[#B9DEFF]/70 mt-0.5">
                      {formatSimClock(rep.metrics.elapsedMin)} · {rep.metrics.burnedAreaHa} ha · Seed {rep.randomSeed}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteReport(rep.id)}
                    className="text-[#FF503D]/80 hover:text-[#FF503D] p-1"
                    aria-label={`Delete report ${rep.scenarioName}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="gb-panel rounded-xl p-4 space-y-2.5">
            <h3 className="text-[13px] font-semibold text-[#EAF6FF]">Saved scenarios ({savedScenarios.length})</h3>
            {savedScenarios.length === 0 ? (
              <p className="text-xs text-[#B9DEFF]/70 py-4 text-center">Save a scenario from Live Simulation to reload it later.</p>
            ) : (
              savedScenarios.map((sc) => (
                <div key={sc.id} className="rounded-lg p-3 bg-[#071734]/55 border border-[#5BAFF9]/15 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-[#EAF6FF] truncate">{sc.name}</div>
                    <div className="text-[10.5px] font-mono text-[#B9DEFF]/70">Seed {sc.config.seed}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadScenario(sc.id)}
                      className="text-[#5BAFF9] hover:text-[#EAF6FF] px-2 py-1 rounded inline-flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" /> Load
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteScenario(sc.id)}
                      className="text-[#FF503D]/80 hover:text-[#FF503D] p-1"
                      aria-label={`Delete scenario ${sc.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Right Printable Report View */}
        <section className="xl:col-span-8 gb-panel rounded-xl p-5 print-report-sheet">
          {!activeReport ? (
            <div className="py-16 text-center space-y-2">
              <FileText className="w-9 h-9 text-[#5BAFF9]/60 mx-auto" />
              <div className="text-sm font-semibold text-[#EAF6FF]">No report selected</div>
              <p className="text-xs text-[#B9DEFF]/75">Click “Save current report” to snapshot the active simulation for export or print-to-PDF.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#5BAFF9]/25 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-[#EAF6FF]">AGNI Simulation Report: {activeReport.scenarioName}</h2>
                  <p className="text-xs text-[#B9DEFF]/80 font-mono mt-1">
                    {new Date(activeReport.createdAt).toLocaleString()} · Seed {activeReport.randomSeed} · {activeReport.dataSourceStatus}
                  </p>
                </div>
                <div className="no-print flex items-center gap-2">
                  <button type="button" onClick={handleExportCsv} className="gb-btn-secondary px-2.5 py-1.5 rounded text-xs inline-flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button type="button" onClick={handleExportJson} className="gb-btn-secondary px-2.5 py-1.5 rounded text-xs inline-flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" /> JSON
                  </button>
                  <button type="button" onClick={() => window.print()} className="gb-btn-primary px-3 py-1.5 rounded text-xs inline-flex items-center gap-1.5">
                    <Printer className="w-3.5 h-3.5" /> Print / PDF
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs print-break-inside-avoid">
                {[
                  ['Strategy', STRATEGY_META[activeReport.strategy].label],
                  ['Burned area', `${activeReport.metrics.burnedAreaHa} ha`],
                  ['Active fire left', `${activeReport.metrics.activeFireCells} cells`],
                  ['Resources used', `${activeReport.metrics.resourcesConsumed.toFixed(1)} units`],
                  ['Elapsed time', formatSimClock(activeReport.metrics.elapsedMin)],
                  ['Containment', activeReport.metrics.containmentOutcome.replace('_', ' ')],
                  ['Travel distance', `${activeReport.metrics.totalTravelDistanceKm} km`],
                  ['Dispatch model', activeReport.modelVersion ?? 'No ML dispatch / advisory only'],
                ].map(([k, v]) => (
                  <div key={k} className="p-2.5 rounded-lg bg-[#071734]/60 border border-[#5BAFF9]/15">
                    <div className="text-[10.5px] text-[#B9DEFF]/75">{k}</div>
                    <div className="font-mono font-semibold text-[#EAF6FF] mt-0.5 tabular-nums">{v}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs print-break-inside-avoid">
                <div>
                  <h3 className="font-semibold text-[#5BAFF9] mb-1.5">Initial conditions &amp; engine</h3>
                  <p className="text-[#B9DEFF]/85 leading-relaxed">
                    Engine: {activeReport.engineLabel}.<br />
                    Weather: {activeReport.initialWeather.temperatureC}°C, RH {activeReport.initialWeather.humidityPct}%, wind {activeReport.initialWeather.windSpeedKmh} km/h FROM {activeReport.initialWeather.windFromDeg}°, fuel moisture {(activeReport.initialWeather.fuelMoisture * 100).toFixed(0)}%.<br />
                    Ignitions: {activeReport.ignitionCoordinates.map((c) => `R${c.row}C${c.col}`).join(', ') || 'None'}.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[#5BAFF9] mb-1.5">Fleet summary</h3>
                  <ul className="space-y-1 font-mono text-[#B9DEFF]/85">
                    {activeReport.resourceSummary.map((r) => (
                      <li key={r.type}>{r.type.replace('_', ' ')}: {r.count} unit(s), {r.totalCapacity} total cap</li>
                    ))}
                  </ul>
                </div>
              </div>

              <HistoryCharts report={activeReport}/>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2 border-t border-[#5BAFF9]/15 print-break-inside-avoid">
                <div>
                  <h3 className="font-semibold text-[#5BAFF9] mb-1.5">Assumptions</h3>
                  <ul className="list-disc pl-4 space-y-1 text-[#B9DEFF]/80">
                    {activeReport.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold text-[#5BAFF9] mb-1.5">Limitations</h3>
                  <ul className="list-disc pl-4 space-y-1 text-[#B9DEFF]/80">
                    {activeReport.limitations.map((l, i) => <li key={i}>{l}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

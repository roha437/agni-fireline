import React, { useRef, useState } from 'react';
import { Database, Download, FileSpreadsheet, Trash2, UploadCloud } from 'lucide-react';
import type { DatasetSummary } from '../types/domain';
import { useAgniStore } from '../store/useAgniStore';
import { inspectTabularData, parseCsvText } from '../utils/dataParser';
import { downloadTextFile, formatBytes } from '../utils/math';

const CATEGORIES: Array<{ id: DatasetSummary['category']; label: string }> = [
  { id: 'terrain', label: 'Terrain & elevation' },
  { id: 'vegetation', label: 'Vegetation' },
  { id: 'weather', label: 'Weather' },
  { id: 'historical_wildfires', label: 'Historical wildfires' },
  { id: 'resources', label: 'Resource definitions' },
  { id: 'constraints', label: 'Operational constraints' },
  { id: 'environmental', label: 'Additional environmental' },
];

const SCHEMA_FIELDS = [
  '',
  'cell_id',
  'row',
  'col',
  'latitude',
  'longitude',
  'elevation_m',
  'slope_deg',
  'aspect_deg',
  'vegetation_type',
  'fuel_load',
  'fuel_moisture',
  'temperature_c',
  'humidity_pct',
  'wind_speed_kmh',
  'wind_from_deg',
  'timestamp',
  'ignition_label',
  'agent_id',
  'capacity',
];

export function DataIntelligencePage() {
  const datasets = useAgniStore((s) => s.datasets);
  const datasetQualities = useAgniStore((s) => s.datasetQualities);
  const addDataset = useAgniStore((s) => s.addDataset);
  const updateColumnMapping = useAgniStore((s) => s.updateColumnMapping);
  const removeDataset = useAgniStore((s) => s.removeDataset);

  const [category, setCategory] = useState<DatasetSummary['category']>('weather');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [cleaningConfig, setCleaningConfig] = useState({
    missingStrategy: 'median_imputation',
    removeDuplicates: true,
    detectOutliers: true,
    unitStandardisation: true,
    coordinateAlignment: true,
    timestampAlignment: true,
  });
  const [selectedFeatures, setSelectedFeatures] = useState<Record<string, boolean>>({
    slope: true,
    aspect: true,
    wind_alignment: true,
    fuel_availability: true,
    moisture_index: true,
    veg_density: true,
    distance_from_fire: false,
    neighbourhood_intensity: false,
  });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeDs = datasets.find((d) => d.id === selectedId) ?? datasets[0] ?? null;
  const activeQuality = activeDs ? datasetQualities[activeDs.id] : null;

  const processFile = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'csv') {
      const text = await file.text();
      const { headers, rows } = parseCsvText(text);
      const { summary, quality } = inspectTabularData(file.name, 'CSV', file.size, category, headers, rows);
      addDataset(summary, quality);
      setSelectedId(summary.id);
    } else if (ext === 'json') {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.data) ? parsed.data : [parsed];
        const headers = arr.length > 0 && typeof arr[0] === 'object' && arr[0] !== null ? Object.keys(arr[0]) : [];
        const rows = arr.map((item: Record<string, unknown>) =>
          headers.map((h) => (item[h] === null || item[h] === undefined ? '' : String(item[h]))),
        );
        const { summary, quality } = inspectTabularData(file.name, 'JSON', file.size, category, headers, rows);
        addDataset(summary, quality);
        setSelectedId(summary.id);
      } catch {
        const fallback: DatasetSummary = {
          id: `ds-${Date.now()}`,
          name: file.name,
          category,
          fileName: file.name,
          fileType: 'JSON (parse error)',
          fileSizeBytes: file.size,
          rowCount: 0,
          columnCount: 0,
          duplicateRows: 0,
          columns: [],
          previewRows: [],
          uploadedAt: new Date().toISOString(),
          localPreviewSupported: false,
          statusNote: 'Invalid JSON syntax. Verify file structure or use the Python ingestion service.',
        };
        addDataset(fallback, { datasetId: fallback.id, completenessPct: 0, duplicatePct: 0, schemaMappedPct: 0, issues: ['JSON parsing failed'] });
        setSelectedId(fallback.id);
      }
    } else {
      const unsupported: DatasetSummary = {
        id: `ds-${Date.now()}`,
        name: file.name,
        category,
        fileName: file.name,
        fileType: ext ? ext.toUpperCase() : 'Binary',
        fileSizeBytes: file.size,
        rowCount: 0,
        columnCount: 0,
        duplicateRows: 0,
        columns: [],
        previewRows: [],
        uploadedAt: new Date().toISOString(),
        localPreviewSupported: false,
        statusNote: 'This file format (e.g., GeoTIFF, NetCDF, Parquet, Shapefile, XLSX) requires the external Python FastAPI ingestion service for parsing and spatial reprojection.',
      };
      addDataset(unsupported, { datasetId: unsupported.id, completenessPct: 0, duplicatePct: 0, schemaMappedPct: 0, issues: ['Python ingestion service required'] });
      setSelectedId(unsupported.id);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files);
    if (files[0]) processFile(files[0]);
  };

  const handleExportPrepReport = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      rawDatasetPreserved: true,
      dataset: activeDs ? { id: activeDs.id, name: activeDs.fileName, rows: activeDs.rowCount, columns: activeDs.columns } : null,
      quality: activeQuality,
      cleaningConfig,
      enabledFeatures: Object.entries(selectedFeatures).filter(([, v]) => v).map(([k]) => k),
      note: 'Execution of cleaning and feature engineering pipelines requires the Python FastAPI backend (/api/data/preprocess).',
    };
    downloadTextFile(JSON.stringify(payload, null, 2), 'agni-preprocessing-plan.json', 'application/json');
  };

  return (
    <div className="space-y-4">
      {/* Upload Dropzone */}
      <section className="gb-panel rounded-xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`lg:col-span-8 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
            dragActive ? 'border-[#5BAFF9] bg-[#1579E6]/20' : 'border-[#5BAFF9]/30 bg-[#071734]/50'
          }`}
        >
          <UploadCloud className="w-8 h-8 text-[#5BAFF9] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#EAF6FF]">Drop official CSV or JSON datasets here</p>
          <p className="text-xs text-[#B9DEFF]/75 mt-1">
            Original raw files are never altered. Unsupported geospatial formats (GeoTIFF, Parquet, NetCDF) are routed to the Python ingestion backend.
          </p>
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            accept=".csv,.json,.tif,.tiff,.parquet,.nc,.geojson,.xlsx,.zip"
            onChange={(e) => {
              if (e.target.files?.[0]) processFile(e.target.files[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="gb-btn-primary mt-3 px-4 py-2 rounded-lg text-xs font-medium"
          >
            Select file
          </button>
        </div>

        <div className="lg:col-span-4 space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-[#B9DEFF]">Dataset category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DatasetSummary['category'])}
              className="w-full px-3 py-2 rounded-lg bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
          <div className="rounded-lg bg-[#071734]/60 border border-[#5BAFF9]/15 p-3 text-[11px] text-[#B9DEFF]/80 space-y-1">
            <div className="font-semibold text-[#EAF6FF]">Flexible schema mapping</div>
            <p className="leading-snug">
              Official organiser column schemas are pending. Upload any CSV/JSON file to inspect distributions and map columns interactively without rewriting frontend code.
            </p>
          </div>
        </div>
      </section>

      {/* Dataset List + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-4 gb-panel rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-[#EAF6FF]">Uploaded datasets ({datasets.length})</h2>
            <Database className="w-4 h-4 text-[#5BAFF9]" />
          </div>
          {datasets.length === 0 ? (
            <p className="text-xs text-[#B9DEFF]/70 py-6 text-center">
              No datasets loaded yet. Upload a local CSV or JSON file above to inspect quality metrics and preview records.
            </p>
          ) : (
            <div className="space-y-2">
              {datasets.map((ds) => {
                const active = activeDs?.id === ds.id;
                return (
                  <div
                    key={ds.id}
                    className={`rounded-lg p-3 border text-xs transition-colors ${
                      active ? 'bg-[#1579E6]/22 border-[#5BAFF9]/55' : 'bg-[#071734]/55 border-[#5BAFF9]/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(ds.id)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="font-medium text-[#EAF6FF] truncate flex items-center gap-1.5">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#5BAFF9] shrink-0" />
                          <span className="truncate">{ds.fileName}</span>
                        </div>
                        <div className="text-[10.5px] font-mono text-[#B9DEFF]/70 mt-0.5">
                          {ds.fileType} · {formatBytes(ds.fileSizeBytes)} · {ds.rowCount} rows
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeDataset(ds.id)}
                        className="text-[#FF503D]/80 hover:text-[#FF503D] p-1"
                        aria-label={`Remove ${ds.fileName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="xl:col-span-8 gb-panel rounded-xl p-4 space-y-4">
          {!activeDs ? (
            <div className="py-12 text-center space-y-2">
              <FileSpreadsheet className="w-8 h-8 text-[#5BAFF9]/60 mx-auto" />
              <div className="text-sm font-medium text-[#EAF6FF]">Awaiting dataset upload</div>
              <p className="text-xs text-[#B9DEFF]/75 max-w-md mx-auto">
                Drop a CSV or JSON file to inspect row counts, missing values, duplicates, numeric bounds, and configure flexible schema mapping.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#5BAFF9]/15">
                <div>
                  <h3 className="text-sm font-semibold text-[#EAF6FF]">{activeDs.fileName}</h3>
                  <p className="text-[11px] font-mono text-[#B9DEFF]/75">
                    {activeDs.fileType} · {activeDs.rowCount} records · {activeDs.columnCount} columns · {activeDs.duplicateRows} duplicates · Completeness {activeQuality?.completenessPct ?? 0}%
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportPrepReport}
                  className="gb-btn-secondary px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export plan JSON
                </button>
              </div>

              {!activeDs.localPreviewSupported ? (
                <div className="rounded-lg bg-[#F5C451]/12 border border-[#F5C451]/40 p-4 text-xs text-[#EAF6FF]">
                  {activeDs.statusNote}
                </div>
              ) : (
                <>
                  {/* Column stats & mapping */}
                  <div>
                    <h4 className="text-xs font-semibold text-[#B9DEFF] mb-2">Column inspection &amp; schema mapping</h4>
                    <div className="overflow-x-auto max-h-60 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#5BAFF9]/25 text-[#B9DEFF]/80 text-[11px]">
                            <th className="py-1.5 pr-3 font-medium">Column</th>
                            <th className="py-1.5 pr-3 font-medium">Type</th>
                            <th className="py-1.5 pr-3 font-medium text-right">Missing</th>
                            <th className="py-1.5 pr-3 font-medium text-right">Unique</th>
                            <th className="py-1.5 pr-3 font-medium text-right">Range</th>
                            <th className="py-1.5 font-medium">Map to AGNI field</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#5BAFF9]/10 font-mono tabular-nums">
                          {activeDs.columns.map((col) => (
                            <tr key={col.name}>
                              <td className="py-1.5 pr-3 font-sans text-[#EAF6FF]">{col.name}</td>
                              <td className="py-1.5 pr-3 text-[#5BAFF9]">{col.inferredType}</td>
                              <td className="py-1.5 pr-3 text-right text-[#F5C451]">{col.missingCount} ({col.missingPct}%)</td>
                              <td className="py-1.5 pr-3 text-right text-[#B9DEFF]">{col.uniqueCount}</td>
                              <td className="py-1.5 pr-3 text-right text-[#B9DEFF]/80">
                                {col.min !== undefined && col.max !== undefined ? `${col.min}–${col.max}` : '—'}
                              </td>
                              <td className="py-1.5 font-sans">
                                <select
                                  aria-label={`Map column ${col.name}`}
                                  value={col.mappedField}
                                  onChange={(e) => updateColumnMapping(activeDs.id, col.name, e.target.value)}
                                  className="px-2 py-1 rounded bg-[#071734] border border-[#5BAFF9]/25 text-[11px] text-[#EAF6FF]"
                                >
                                  {SCHEMA_FIELDS.map((f) => (
                                    <option key={f} value={f}>{f || '(unmapped)'}</option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Preview table */}
                  <div>
                    <h4 className="text-xs font-semibold text-[#B9DEFF] mb-2">Dataset preview (first {activeDs.previewRows.length} rows)</h4>
                    <div className="overflow-x-auto max-h-56 overflow-y-auto border border-[#5BAFF9]/18 rounded-lg">
                      <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                        <thead className="bg-[#071734] sticky top-0">
                          <tr>
                            {activeDs.columns.map((c) => (
                              <th key={c.name} className="px-2.5 py-1.5 border-b border-[#5BAFF9]/20 text-[#B9DEFF] whitespace-nowrap">
                                {c.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#5BAFF9]/10">
                          {activeDs.previewRows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-[#1579E6]/10">
                              {activeDs.columns.map((c) => (
                                <td key={c.name} className="px-2.5 py-1 text-[#EAF6FF]/90 whitespace-nowrap">
                                  {row[c.name] === null ? <span className="text-[#F5C451]/75 italic">null</span> : String(row[c.name])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Cleaning & Feature Engineering Backend Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="gb-panel rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#EAF6FF]">Data cleaning pipeline (FastAPI config)</h3>
            <span className="text-[10.5px] text-[#B9DEFF]/70">Non-destructive</span>
          </div>
          <label className="block space-y-1">
            <span className="text-[#B9DEFF]/80">Missing value strategy</span>
            <select
              value={cleaningConfig.missingStrategy}
              onChange={(e) => setCleaningConfig((c) => ({ ...c, missingStrategy: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded bg-[#071734] border border-[#5BAFF9]/30 text-[#EAF6FF]"
            >
              <option value="median_imputation">Median imputation</option>
              <option value="temporal_interpolation">Temporal interpolation</option>
              <option value="spatial_interpolation">Spatial interpolation</option>
              <option value="drop_missing">Drop incomplete rows</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {([
              ['removeDuplicates', 'Duplicate removal'],
              ['detectOutliers', 'Outlier detection'],
              ['unitStandardisation', 'Unit standardisation'],
              ['coordinateAlignment', 'Coordinate alignment'],
              ['timestampAlignment', 'Timestamp alignment'],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer text-[#EAF6FF]/90">
                <input
                  type="checkbox"
                  checked={cleaningConfig[key]}
                  onChange={() => setCleaningConfig((c) => ({ ...c, [key]: !c[key] }))}
                  className="accent-[#1579E6]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="gb-panel rounded-xl p-4 space-y-3 text-xs">
          <h3 className="text-[13px] font-semibold text-[#EAF6FF]">Feature engineering selection</h3>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(selectedFeatures).map(([key, val]) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer text-[#EAF6FF]/90">
                <input
                  type="checkbox"
                  checked={val}
                  onChange={() => setSelectedFeatures((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className="accent-[#1579E6]"
                />
                <span className="capitalize">{key.replace(/_/g, ' ')}</span>
              </label>
            ))}
          </div>
          <p className="text-[11px] text-[#B9DEFF]/70 pt-1">
            Execution of spatial-temporal integration and feature transforms requires the external Python FastAPI service (`POST /api/data/preprocess`).
          </p>
        </section>
      </div>
    </div>
  );
}

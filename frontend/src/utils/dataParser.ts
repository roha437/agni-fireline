import type { DatasetColumnStat, DatasetQuality, DatasetSummary } from '../types/domain';

/** Lightweight RFC-4180 aware CSV parser for local browser dataset previews */
export function parseCsvText(text: string): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++;
      currentRow.push(currentField.trim());
      if (currentRow.some((f) => f.length > 0)) rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((f) => f.length > 0)) rows.push(currentRow);
  }

  if (rows.length === 0) return { headers: [], rows: [] };
  const headers = rows[0].map((h, idx) => h || `column_${idx + 1}`);
  return { headers, rows: rows.slice(1) };
}

function inferType(values: string[]): DatasetColumnStat['inferredType'] {
  const nonEmpty = values.filter((v) => v !== '' && v.toLowerCase() !== 'null' && v.toLowerCase() !== 'nan');
  if (nonEmpty.length === 0) return 'empty';
  let numCount = 0;
  let boolCount = 0;
  let dateCount = 0;
  for (const v of nonEmpty) {
    if (!Number.isNaN(Number(v))) numCount++;
    else if (v.toLowerCase() === 'true' || v.toLowerCase() === 'false') boolCount++;
    else if (/^\d{4}-\d{2}-\d{2}/.test(v)) dateCount++;
  }
  const n = nonEmpty.length;
  if (numCount / n > 0.85) return 'number';
  if (boolCount / n > 0.85) return 'boolean';
  if (dateCount / n > 0.8) return 'date';
  if (numCount > 0 && numCount / n < 0.85) return 'mixed';
  return 'string';
}

export function inspectTabularData(
  fileName: string,
  fileType: string,
  fileSizeBytes: number,
  category: DatasetSummary['category'],
  headers: string[],
  rawRows: string[][],
): { summary: DatasetSummary; quality: DatasetQuality } {
  const rowCount = rawRows.length;
  const columnCount = headers.length;
  const seen = new Set<string>();
  let duplicateRows = 0;

  for (const r of rawRows) {
    const key = r.join('\u0001');
    if (seen.has(key)) duplicateRows++;
    else seen.add(key);
  }

  let totalMissing = 0;
  const issues: string[] = [];

  const columns: DatasetColumnStat[] = headers.map((name, cIdx) => {
    const colVals = rawRows.map((r) => r[cIdx] ?? '');
    const missingCount = colVals.filter(
      (v) => v === '' || v.toLowerCase() === 'null' || v.toLowerCase() === 'nan' || v.toLowerCase() === 'na',
    ).length;
    totalMissing += missingCount;

    const inferredType = inferType(colVals);
    const nonEmpty = colVals.filter((v) => v !== '' && v.toLowerCase() !== 'null' && v.toLowerCase() !== 'nan');
    const uniqueCount = new Set(nonEmpty).size;

    let min: number | undefined;
    let max: number | undefined;
    let mean: number | undefined;
    let invalidCount = 0;

    if (inferredType === 'number' || inferredType === 'mixed') {
      const nums: number[] = [];
      for (const v of nonEmpty) {
        const parsed = Number(v);
        if (Number.isFinite(parsed)) nums.push(parsed);
        else invalidCount++;
      }
      if (nums.length > 0) {
        min = Number(Math.min(...nums).toFixed(2));
        max = Number(Math.max(...nums).toFixed(2));
        mean = Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
      }
    }

    if (missingCount > 0) issues.push(`Column "${name}" has ${missingCount} missing value(s).`);
    if (invalidCount > 0) issues.push(`Column "${name}" has ${invalidCount} non-numeric entry(ies).`);

    return {
      name,
      inferredType,
      missingCount,
      missingPct: rowCount > 0 ? Number(((missingCount / rowCount) * 100).toFixed(1)) : 0,
      uniqueCount,
      invalidCount,
      min,
      max,
      mean,
      mappedField: '',
    };
  });

  if (duplicateRows > 0) issues.push(`${duplicateRows} duplicate record(s) detected.`);

  const previewRows = rawRows.slice(0, 20).map((r) => {
    const obj: Record<string, string | number | boolean | null> = {};
    headers.forEach((h, i) => {
      const raw = r[i] ?? '';
      if (raw === '' || raw.toLowerCase() === 'null' || raw.toLowerCase() === 'nan') {
        obj[h] = null;
      } else if (!Number.isNaN(Number(raw)) && raw !== '') {
        obj[h] = Number(raw);
      } else {
        obj[h] = raw;
      }
    });
    return obj;
  });

  const totalCells = Math.max(1, rowCount * columnCount);
  const completenessPct = Number((((totalCells - totalMissing) / totalCells) * 100).toFixed(1));
  const duplicatePct = rowCount > 0 ? Number(((duplicateRows / rowCount) * 100).toFixed(1)) : 0;

  return {
    summary: {
      id: `ds-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: fileName.replace(/\.[^/.]+$/, ''),
      category,
      fileName,
      fileType,
      fileSizeBytes,
      rowCount,
      columnCount,
      duplicateRows,
      columns,
      previewRows,
      uploadedAt: new Date().toISOString(),
      localPreviewSupported: true,
    },
    quality: {
      datasetId: '',
      completenessPct,
      duplicatePct,
      schemaMappedPct: 0,
      issues,
    },
  };
}

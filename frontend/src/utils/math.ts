/** Safe mathematical helpers with explicit zero-denominator protection */

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Lower-is-better improvement percentage:
 * (Baseline - Optimised) / Baseline * 100
 * Returns null if baseline is zero/null/undefined or optimised is null/undefined.
 * Negative values are preserved honestly when optimised performs worse than baseline.
 */
export function calculateImprovementPct(
  baseline: number | null | undefined,
  optimised: number | null | undefined,
): number | null {
  if (
    baseline === null ||
    baseline === undefined ||
    optimised === null ||
    optimised === undefined ||
    !Number.isFinite(baseline) ||
    !Number.isFinite(optimised) ||
    baseline === 0
  ) {
    return null;
  }
  return ((baseline - optimised) / baseline) * 100;
}

export function safeDivide(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }
  return numerator / denominator;
}

export function cellIndex(row: number, col: number, gridSize = 64): number {
  return row * gridSize + col;
}

export function isValidCoord(row: number, col: number, gridSize = 64): boolean {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    row < gridSize &&
    col >= 0 &&
    col < gridSize
  );
}

export function formatCoordLabel(row: number, col: number): string {
  return `R${String(row).padStart(2, '0')} C${String(col).padStart(2, '0')}`;
}

export function formatPct(val: number | null, decimals = 1, showSign = false): string {
  if (val === null || !Number.isFinite(val)) return 'N/A';
  const sign = showSign && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}%`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Wind direction convention utilities.
 *
 * Convention used throughout AGNI:
 * - Stored `windFromDeg` is the meteorological bearing the wind blows FROM [0, 360).
 *   0° = North (wind blows FROM North TOWARDS South).
 *   90° = East (wind blows FROM East TOWARDS West).
 *   180° = South (wind blows FROM South TOWARDS North).
 *   270° = West (wind blows FROM West TOWARDS East).
 * - Movement / propagation vector (`windTowardsDeg`) = (windFromDeg + 180) % 360.
 * - Grid orientation: -row is North, +col is East.
 */

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function windFromToTowards(fromDeg: number): number {
  return normalizeDeg(fromDeg + 180);
}

export function windTowardsToFrom(towardsDeg: number): number {
  return normalizeDeg(towardsDeg + 180);
}

const CARDINALS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function degToCardinal(deg: number): string {
  const n = normalizeDeg(deg);
  return CARDINALS[Math.round(n / 22.5) % 16];
}

/**
 * Unit vector (dRow, dCol) pointing in the direction the wind is blowing TOWARDS.
 * North is dRow = -1, dCol = 0; East is dRow = 0, dCol = +1.
 */
export function windTowardsVector(fromDeg: number): { dRow: number; dCol: number } {
  const towardsRad = (windFromToTowards(fromDeg) * Math.PI) / 180;
  return {
    dRow: -Math.cos(towardsRad),
    dCol: Math.sin(towardsRad),
  };
}

/**
 * Cosine alignment between fire spread vector (source -> target) and wind TOWARDS vector.
 * Returns +1 when fire spreads directly downwind, 0 crosswind, -1 directly upwind.
 */
export function windAlignment(dRow: number, dCol: number, windFromDeg: number): number {
  const len = Math.hypot(dRow, dCol);
  if (len === 0) return 0;
  const wv = windTowardsVector(windFromDeg);
  return (dRow / len) * wv.dRow + (dCol / len) * wv.dCol;
}

export function formatTemperature(tempC: number | null, unit: 'C' | 'F'): string {
  if (tempC === null || Number.isNaN(tempC)) return 'Unavailable';
  if (unit === 'F') {
    return `${((tempC * 9) / 5 + 32).toFixed(1)} °F`;
  }
  return `${tempC.toFixed(1)} °C`;
}

export function formatWindSpeed(speedKmh: number | null, unit: 'km/h' | 'm/s'): string {
  if (speedKmh === null || Number.isNaN(speedKmh)) return 'Unavailable';
  if (unit === 'm/s') {
    return `${(speedKmh / 3.6).toFixed(1)} m/s`;
  }
  return `${speedKmh.toFixed(1)} km/h`;
}

export function formatSimClock(elapsedMin: number): string {
  const total = Math.max(0, Math.round(elapsedMin));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `T+${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

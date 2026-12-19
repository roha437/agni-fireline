/**
 * Deterministic seeded random number generator utilities.
 * Ensures reproducible terrain, fire propagation, Monte Carlo runs,
 * and matched stochastic inputs across Strategy Comparison arenas.
 */

export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = (Math.floor(seed) >>> 0) || 1;
  }

  /** Mulberry32 uniform [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }
}

/**
 * Pure stateless hash random keyed by (seed, step, row, col, salt).
 * Guarantees matched stochastic rolls across independent strategies
 * regardless of how many cells burn or how agents modify other cells.
 */
export function hashRandom(
  seed: number,
  step: number,
  row: number,
  col: number,
  salt = 0,
): number {
  let h = (seed | 0) ^ Math.imul(step | 0, 0x9e3779b1);
  h = Math.imul(h ^ (row | 0), 0x85ebca6b);
  h = Math.imul(h ^ (col | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (salt | 0), 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Smooth 2D value noise for continuous topographic terrain synthesis */
export function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = fade(xf);
  const v = fade(yf);

  const n00 = hashRandom(seed, 1, xi, yi, 7);
  const n10 = hashRandom(seed, 1, xi + 1, yi, 7);
  const n01 = hashRandom(seed, 1, xi, yi + 1, 7);
  const n11 = hashRandom(seed, 1, xi + 1, yi + 1, 7);

  const x1 = n00 + u * (n10 - n00);
  const x2 = n01 + u * (n11 - n01);
  return x1 + v * (x2 - x1);
}

/** Multi-octave fractional Brownian motion (fBm) in [0, 1] */
export function fbm2D(
  x: number,
  y: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.05,
  gain = 0.5,
): number {
  let amplitude = 1;
  let frequency = 1;
  let value = 0;
  let maxAmplitude = 0;

  for (let i = 0; i < octaves; i++) {
    value += amplitude * valueNoise2D(x * frequency, y * frequency, seed + i * 97);
    maxAmplitude += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }

  return maxAmplitude > 0 ? value / maxAmplitude : 0;
}

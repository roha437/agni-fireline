import type { GridCell, Terrain, VegetationType, WeatherState } from '../../types/domain';
import { CELL_SIZE_M, GRID_SIZE, TOTAL_CELLS, VEGETATION_META } from '../constants';
import { fbm2D } from '../../utils/rng';
import { clamp, cellIndex } from '../../utils/math';

export interface GeneratedTerrain {
  terrain: Terrain;
  cells: GridCell[];
}

/**
 * Generates a deterministic 64 × 64 synthetic highland forest grid
 * inspired by mountainous Shola-grassland topography (explicitly synthetic —
 * not a real geographical survey of Ooty or the Nilgiris).
 */
export function generateSyntheticTerrain(seed: number, weather: WeatherState): GeneratedTerrain {
  const elevations = new Float32Array(TOTAL_CELLS);
  const moistureNoise = new Float32Array(TOTAL_CELLS);
  const vegNoise = new Float32Array(TOTAL_CELLS);

  let minElev = Infinity;
  let maxElev = -Infinity;

  // Lake center offset deterministically by seed
  const lakeRow = 28 + Math.floor((fbm2D(0.5, 0.5, seed + 501, 2) - 0.5) * 10);
  const lakeCol = 37 + Math.floor((fbm2D(0.9, 0.3, seed + 709, 2) - 0.5) * 10);

  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const idx = cellIndex(row, col);
      const nx = col / GRID_SIZE;
      const ny = row / GRID_SIZE;

      // Primary ridge + secondary peak for dramatic elevation contours
      const ridge = fbm2D(nx * 2.8, ny * 2.8, seed, 5, 2.05, 0.5);
      const detail = fbm2D(nx * 6.5, ny * 6.5, seed + 31, 3, 2.1, 0.45);
      const peakA = Math.exp(-((nx - 0.24) ** 2 + (ny - 0.22) ** 2) / 0.08) * 0.42;
      const peakB = Math.exp(-((nx - 0.78) ** 2 + (ny - 0.76) ** 2) / 0.1) * 0.48;
      const valley = Math.exp(-((col - lakeCol) ** 2 + (row - lakeRow) ** 2) / 48) * 0.52;

      const hNorm = clamp(ridge * 0.62 + detail * 0.16 + peakA + peakB - valley, 0, 1);
      const elevM = Math.round(1680 + hNorm * 680); // 1680m – 2360m synthetic highland band
      elevations[idx] = elevM;
      if (elevM < minElev) minElev = elevM;
      if (elevM > maxElev) maxElev = elevM;

      moistureNoise[idx] = fbm2D(nx * 3.4, ny * 3.4, seed + 193, 3);
      vegNoise[idx] = fbm2D(nx * 4.1, ny * 4.1, seed + 421, 4);
    }
  }

  // Compute slope & aspect via central finite differences (100 m cell spacing)
  const cells: GridCell[] = new Array(TOTAL_CELLS);
  let waterCells = 0;
  let rockyCells = 0;
  let burnableCells = 0;

  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const idx = cellIndex(row, col);
      const elev = elevations[idx];
      const eWest = elevations[cellIndex(row, Math.max(0, col - 1))];
      const eEast = elevations[cellIndex(row, Math.min(GRID_SIZE - 1, col + 1))];
      const eNorth = elevations[cellIndex(Math.max(0, row - 1), col)];
      const eSouth = elevations[cellIndex(Math.min(GRID_SIZE - 1, row + 1), col)];

      const dzdx = (eEast - eWest) / (2 * CELL_SIZE_M);
      const dzdy = (eSouth - eNorth) / (2 * CELL_SIZE_M);
      const slopeRad = Math.atan(Math.hypot(dzdx, dzdy));
      const slopeDeg = Number(((slopeRad * 180) / Math.PI).toFixed(1));

      // Downslope aspect compass bearing (0° = North, 90° = East)
      const aspectRad = Math.atan2(-dzdx, dzdy); // downslope vector
      const aspectDeg = Number((((aspectRad * 180) / Math.PI) + 360) % 360);

      // Classify vegetation coherently by elevation, moisture, lake basin, and slope
      const hNorm = (elev - minElev) / Math.max(1, maxElev - minElev);
      const distLake = Math.hypot((row - lakeRow) * 1.15, col - lakeCol);
      const mVal = moistureNoise[idx];
      const vVal = vegNoise[idx];

      let vegType: VegetationType;
      if (distLake < 3.6 + mVal * 1.9) {
        vegType = 'water';
      } else if (slopeDeg > 34 || (hNorm > 0.87 && vVal > 0.52)) {
        vegType = 'rocky';
      } else if (hNorm > 0.68 && vVal < 0.45) {
        vegType = 'dry_vegetation';
      } else if (mVal > 0.54 && hNorm < 0.72) {
        vegType = 'dense_forest';
      } else if (vVal > 0.46) {
        vegType = 'sparse_forest';
      } else if (mVal < 0.36) {
        vegType = 'dry_vegetation';
      } else {
        vegType = 'grassland';
      }

      const meta = VEGETATION_META[vegType];
      const isBurnable = meta.burnable;
      if (vegType === 'water') waterCells++;
      else if (vegType === 'rocky') rockyCells++;
      else burnableCells++;

      const density = isBurnable
        ? clamp(
            vegType === 'dense_forest'
              ? 0.74 + vVal * 0.24
              : vegType === 'sparse_forest'
                ? 0.45 + vVal * 0.28
                : vegType === 'dry_vegetation'
                  ? 0.5 + vVal * 0.25
                  : 0.35 + vVal * 0.3,
            0.15,
            1,
          )
        : 0;

      const fuelLoad = isBurnable ? Number((meta.baseFuel * (0.78 + density * 0.34)).toFixed(1)) : 0;
      const cellMoisture = isBurnable
        ? clamp(weather.fuelMoisture + meta.moistureBias + (mVal - 0.5) * 0.14 + (distLake < 7 ? 0.1 : 0), 0.04, 0.92)
        : vegType === 'water'
          ? 1
          : 0;

      const baseRisk = isBurnable
        ? clamp(
            (1 - cellMoisture) * 0.42 +
              (weather.temperatureC / 50) * 0.22 +
              (1 - weather.humidityPct / 100) * 0.18 +
              (slopeDeg / 45) * 0.1 +
              (meta.flammability - 0.7) * 0.18,
            0,
            1,
          )
        : 0;

      const accessibility =
        vegType === 'water'
          ? 0
          : vegType === 'rocky'
            ? clamp(0.32 - slopeDeg / 180, 0.1, 0.45)
            : clamp(1 - slopeDeg / 65, 0.25, 1);

      cells[idx] = {
        id: `R${String(row).padStart(2, '0')}-C${String(col).padStart(2, '0')}`,
        row,
        col,
        elevationM: elev,
        slopeDeg,
        aspectDeg: Number(aspectDeg.toFixed(1)),
        vegetationType: vegType,
        vegetationDensity: Number(density.toFixed(2)),
        fuelLoad,
        remainingFuel: fuelLoad,
        fuelMoisture: weather.missingMeasurements ? null : Number(cellMoisture.toFixed(3)),
        temperatureC: weather.missingMeasurements ? null : Number((weather.temperatureC - (elev - minElev) * 0.005).toFixed(1)),
        humidityPct: weather.missingMeasurements ? null : Number(clamp(weather.humidityPct + (distLake < 8 ? 8 : 0), 5, 100).toFixed(1)),
        windSpeedKmh: weather.missingMeasurements ? null : Number(clamp(weather.windSpeedKmh + hNorm * 6, 0, 120).toFixed(1)),
        windFromDeg: weather.missingMeasurements ? null : weather.windFromDeg,
        fireState: isBurnable ? 'unburned' : 'non_burnable',
        fireIntensity: 0,
        burnDurationMin: 0,
        ignitionRisk: Number(baseRisk.toFixed(3)),
        predictedArrivalMin: null,
        accessibility: Number(accessibility.toFixed(2)),
        blockedByEvent: false,
        suppressionState: 'none',
        suppressionStrength: 0,
        ignitedAtMin: null,
        suppressedAtMin: null,
      };
    }
  }

  return {
    terrain: {
      id: `terrain-syn-${seed}`,
      name: `Synthetic Highland Basin #${seed}`,
      seed,
      rows: GRID_SIZE,
      cols: GRID_SIZE,
      cellSizeM: CELL_SIZE_M,
      isSynthetic: true,
      elevationMinM: minElev,
      elevationMaxM: maxElev,
      waterCells,
      rockyCells,
      burnableCells,
    },
    cells,
  };
}

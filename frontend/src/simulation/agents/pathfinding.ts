import type { Agent, Coordinates, GridCell } from '../../types/domain';
import { GRID_SIZE, TOTAL_CELLS } from '../constants';
import { cellIndex, isValidCoord } from '../../utils/math';

const NEIGHBORS = [
  { dr: -1, dc: 0, cost: 1 },
  { dr: 1, dc: 0, cost: 1 },
  { dr: 0, dc: -1, cost: 1 },
  { dr: 0, dc: 1, cost: 1 },
  { dr: -1, dc: -1, cost: Math.SQRT2 },
  { dr: -1, dc: 1, cost: Math.SQRT2 },
  { dr: 1, dc: -1, cost: Math.SQRT2 },
  { dr: 1, dc: 1, cost: Math.SQRT2 },
];

export function canAgentTraverseCell(agent: Agent, cell: GridCell): boolean {
  if (cell.blockedByEvent) return false;
  if (cell.vegetationType === 'water' && !agent.canCrossWater) return false;
  if (cell.slopeDeg > agent.maxAccessibleSlopeDeg && !agent.canCrossWater) return false;
  return true;
}

/**
 * Grid-based A* pathfinder with binary heap-free lightweight selection (fast on 4,096 cells).
 * Respects water bodies, slope constraints, and blocked terrain events.
 * Returns array of coordinates EXCLUDING start and INCLUDING goal.
 * Returns empty array if start === goal or unreachable.
 */
export function findPathAStar(
  start: Coordinates,
  goal: Coordinates,
  cells: GridCell[],
  agent: Agent,
): Coordinates[] {
  if (!isValidCoord(start.row, start.col) || !isValidCoord(goal.row, goal.col)) return [];
  if (start.row === goal.row && start.col === goal.col) return [];

  const startIdx = cellIndex(start.row, start.col);
  const goalIdx = cellIndex(goal.row, goal.col);

  const gScore = new Float32Array(TOTAL_CELLS).fill(Infinity);
  const fScore = new Float32Array(TOTAL_CELLS).fill(Infinity);
  const cameFrom = new Int32Array(TOTAL_CELLS).fill(-1);
  const closed = new Uint8Array(TOTAL_CELLS);
  const inOpen = new Uint8Array(TOTAL_CELLS);
  const openList: number[] = [startIdx];

  const heuristic = (idx: number) => {
    const r = Math.floor(idx / GRID_SIZE);
    const c = idx % GRID_SIZE;
    return Math.hypot(goal.row - r, goal.col - c);
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(startIdx);
  inOpen[startIdx] = 1;

  let iterations = 0;
  const maxIterations = 2400; // bounded safety budget

  while (openList.length > 0 && iterations++ < maxIterations) {
    // Pick lowest fScore node
    let bestPos = 0;
    let current = openList[0];
    let bestF = fScore[current];
    for (let i = 1; i < openList.length; i++) {
      const idx = openList[i];
      if (fScore[idx] < bestF) {
        bestF = fScore[idx];
        current = idx;
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      const path: Coordinates[] = [];
      let curr = current;
      while (curr !== -1 && curr !== startIdx) {
        path.push({ row: Math.floor(curr / GRID_SIZE), col: curr % GRID_SIZE });
        curr = cameFrom[curr];
      }
      path.reverse();
      return path;
    }

    openList[bestPos] = openList[openList.length - 1];
    openList.pop();
    inOpen[current] = 0;
    closed[current] = 1;

    const r = Math.floor(current / GRID_SIZE);
    const c = current % GRID_SIZE;

    for (const n of NEIGHBORS) {
      const nr = r + n.dr;
      const nc = c + n.dc;
      if (!isValidCoord(nr, nc)) continue;
      const nIdx = cellIndex(nr, nc);
      if (closed[nIdx]) continue;

      const cell = cells[nIdx];
      // Allow stepping onto the target cell even if steep for suppression positioning unless blocked/water
      const isGoal = nIdx === goalIdx;
      const traversable = canAgentTraverseCell(agent, cell);
      if (!traversable) continue;

      // Slight terrain cost penalty for steep slopes and active fire cells
      const slopePenalty = agent.canCrossWater ? 0 : (cell.slopeDeg / 60) * 0.65;
      const firePenalty = cell.fireState === 'burning' && !isGoal ? 0.9 : 0;
      const tentativeG = gScore[current] + n.cost + slopePenalty + firePenalty;

      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + heuristic(nIdx);
        if (!inOpen[nIdx]) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  return [];
}

/** Find nearest accessible water or base cell for refilling */
export function findNearestRefillCell(agent: Agent, cells: GridCell[]): Coordinates {
  if (agent.canCrossWater) {
    let best = agent.basePosition;
    let bestDist = Infinity;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i].vegetationType === 'water') {
        const d = Math.hypot(cells[i].row - agent.position.row, cells[i].col - agent.position.col);
        if (d < bestDist) {
          bestDist = d;
          best = { row: cells[i].row, col: cells[i].col };
        }
      }
    }
    return best;
  }
  return agent.basePosition;
}

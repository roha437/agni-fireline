import type {
  AblationVariant,
  Agent,
  AgentDecision,
  Coordinates,
  GridCell,
  StrategyId,
  WeatherState,
} from '../../types/domain';
import { CELL_SIZE_M, STEP_MINUTES } from '../constants';
import { cellIndex } from '../../utils/math';
import { windAlignment } from '../../utils/wind';
import { findPathAStar } from './pathfinding';

export interface AllocationOutput {
  decisions: AgentDecision[];
}

/**
 * Computes candidate burning cells and their risk priority scores
 * strictly from current simulation state & meteorological alignment.
 */
function scoreCandidateTargets(
  cells: GridCell[],
  weather: WeatherState,
  usePrediction: boolean,
): Array<{ cell: GridCell; score: number; risk: number; isDownwindFlank: boolean }> {
  const candidates: Array<{ cell: GridCell; score: number; risk: number; isDownwindFlank: boolean }> = [];

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.fireState !== 'burning') continue;

    // Count unburned burnable neighbors (fireline edge detection)
    let unburnedNeighbors = 0;
    let downwindThreat = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = c.row + dr;
        const nc = c.col + dc;
        if (nr < 0 || nr >= 64 || nc < 0 || nc >= 64) continue;
        const nb = cells[cellIndex(nr, nc)];
        if (nb.fireState === 'unburned') {
          unburnedNeighbors++;
          const align = windAlignment(dr, dc, weather.windFromDeg);
          if (align > 0.2) {
            downwindThreat += align * (0.4 + nb.ignitionRisk * 0.6);
          }
        }
      }
    }

    if (unburnedNeighbors === 0) continue; // interior burning cell surrounded by ash/fire

    const risk = usePrediction
      ? Math.min(1, 0.35 * c.fireIntensity + 0.3 * (downwindThreat / 3) + 0.2 * c.ignitionRisk + 0.15 * (unburnedNeighbors / 8))
      : Math.min(1, 0.6 * c.fireIntensity + 0.4 * (unburnedNeighbors / 8));

    candidates.push({
      cell: c,
      score: risk * (usePrediction ? 1 + (downwindThreat > 0.5 ? 0.35 : 0) : 1),
      risk,
      isDownwindFlank: downwindThreat > 0.45,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

/**
 * Assigns available firefighting agents according to strategy & ablation variant.
 * Mutates agents' targetPosition, route, state, assignedPriority, estimatedArrivalMin, currentTask.
 * Returns transparent decision records derived directly from the allocation scores.
 */
export function allocateAgents(
  agents: Agent[],
  cells: GridCell[],
  weather: WeatherState,
  strategy: StrategyId,
  ablationVariant: AblationVariant,
  elapsedMin: number,
  movementRestricted: boolean,
  sector?: (p: Coordinates) => number,
): AllocationOutput {
  const decisions: AgentDecision[] = [];
  if(strategy==='agni_predictive') throw Error('Model batch required');
  if (strategy === 'no_intervention') {
    return { decisions };
  }

  const usePrediction =
    strategy === 'predictive_optimised' && ablationVariant !== 'baseline_allocation';
  const useCoordination =
    strategy === 'predictive_optimised' &&
    (ablationVariant === 'prediction_coordinated' || ablationVariant === 'full_dynamic_replanning');
  const allowDynamicReplan =
    strategy === 'predictive_optimised' && ablationVariant === 'full_dynamic_replanning';

  const candidates = scoreCandidateTargets(cells, weather, usePrediction);
  if (candidates.length === 0) return { decisions };

  // Track already-targeted cells to deconflict coordinated multi-agent dispatches
  const claimedCells = new Set<string>();
  for (const ag of agents) {
    if (ag.targetPosition && (ag.state === 'moving' || ag.state === 'suppressing' || ag.state === 'assigned')) {
      claimedCells.add(`${ag.targetPosition.row},${ag.targetPosition.col}`);
    }
  }

  const effectiveSpeed = (agent: Agent) =>
    Math.max(1, movementRestricted ? Math.floor(agent.speedCellsPerStep * 0.6) : agent.speedCellsPerStep);

  // Prefer fast responders, reserving cross-water capability with a three-step opportunity cost.
  const order=agents.slice();
  if(sector){
    const busy=new Set(agents.filter(a=>a.available && a.targetPosition &&
      cells[cellIndex(a.targetPosition.row,a.targetPosition.col)].fireState==='burning').map(a=>sector(a.targetPosition!)));
    const gap=candidates.find(c=>!busy.has(sector(c.cell)))?.cell;
    if(gap){
      const eta=(a:Agent)=>Math.hypot(a.position.row-gap.row,a.position.col-gap.col)/effectiveSpeed(a) + (a.canCrossWater ? 3 : 0);
      order.sort((a,b)=>eta(a)-eta(b));
    }
  }
  for (const agent of order) {
    if (!agent.available) continue;
    if (agent.state === 'unavailable' || agent.state === 'cooldown' || agent.state === 'refilling') continue;
    if (agent.remainingCapacity <= 0.1) continue;

    // Skip agents already actively suppressing a burning cell
    if (agent.state === 'suppressing' && agent.targetPosition) {
      const targetCell = cells[cellIndex(agent.targetPosition.row, agent.targetPosition.col)];
      if (targetCell && targetCell.fireState === 'burning') continue;
    }

    // Dynamic replanning only considers re-routing moving agents if target stopped burning or high priority appeared
    const isMoving = agent.state === 'moving';
    if (isMoving && agent.targetPosition) {
      const targetCell = cells[cellIndex(agent.targetPosition.row, agent.targetPosition.col)];
      const stillBurning = targetCell && targetCell.fireState === 'burning';
      if (stillBurning && !allowDynamicReplan) continue;
      if (stillBurning && sector) {
        const another = agents.some(a=>a!==agent && a.available && a.targetPosition && sector(a.targetPosition)===sector(targetCell));
        const gap = candidates.some(c=> !agents.some(a=>a.available && a.targetPosition && sector(a.targetPosition)===sector(c.cell)));
        if (!another || !gap) continue;
      }
      if (!sector && stillBurning && allowDynamicReplan && agent.assignedPriority > 0.72) continue;
    }

    let bestTarget: Coordinates | null = null;
    let bestScore = -Infinity;
    let bestDistCells = Infinity;
    let bestRisk = 0;
    let bestReason = '';
    let alternativeNote: string | null = null;

    let pool = candidates.slice(0, usePrediction ? 28 : 40);
    // Reserve coverage for each ignition region before reinforcing a busy one.
    if (sector) {
      const covered = new Set(agents.filter(a => a.available && a !== agent &&
        a.targetPosition && ['moving','suppressing'].includes(a.state) &&
        cells[cellIndex(a.targetPosition.row,a.targetPosition.col)].fireState === 'burning')
        .map(a => sector(a.targetPosition!)));
      const viable = candidates.filter(({cell})=> !cell.blockedByEvent &&
        (agent.canCrossWater || cell.slopeDeg <= agent.maxAccessibleSlopeDeg));
      const missing = viable.filter(({cell})=> !covered.has(sector(cell)));
      pool = (missing.length ? missing : viable).slice(0,40);
    }

    if (strategy === 'baseline_nearest') {
      // Baseline: strictly nearest eligible burning cell
      let secondNearest: { cell: GridCell; dist: number } | null = null;
      for (const cand of pool) {
        if (!agent.canCrossWater && cand.cell.slopeDeg > agent.maxAccessibleSlopeDeg + 6) continue;
        const dist = Math.hypot(cand.cell.row - agent.position.row, cand.cell.col - agent.position.col);
        if (dist < bestDistCells) {
          if (bestTarget) {
            secondNearest = { cell: cells[cellIndex(bestTarget.row, bestTarget.col)], dist: bestDistCells };
          }
          bestDistCells = dist;
          bestTarget = { row: cand.cell.row, col: cand.cell.col };
          bestRisk = cand.risk;
          bestScore = -dist;
        } else if (!secondNearest || dist < secondNearest.dist) {
          secondNearest = { cell: cand.cell, dist };
        }
      }
      if (bestTarget) {
        bestReason = `Baseline nearest-eligible heuristic selected ${bestTarget.row},${bestTarget.col} (${(bestDistCells * CELL_SIZE_M).toFixed(0)} m Euclidean distance).`;
        if (secondNearest) {
          alternativeNote = `${secondNearest.cell.id} was ${(secondNearest.dist * CELL_SIZE_M).toFixed(0)} m away (farther).`;
        }
      }
    } else {
      // Predictive optimised: balances risk, downwind flank threat, travel ETA, capacity, and deconfliction
      let runnerUp: { id: string; score: number; distM: number } | null = null;
      for (const cand of pool) {
        if (!agent.canCrossWater && cand.cell.slopeDeg > agent.maxAccessibleSlopeDeg + 6) continue;
        const key = `${cand.cell.row},${cand.cell.col}`;
        const dist = Math.hypot(cand.cell.row - agent.position.row, cand.cell.col - agent.position.col);
        const etaSteps = dist / effectiveSpeed(agent);

        let crowdingPenalty = 0;
        if (useCoordination) {
          if (claimedCells.has(key)) crowdingPenalty += 0.55;
          for (const other of agents) {
            if (other.id !== agent.id && other.targetPosition) {
              const sep = Math.hypot(other.targetPosition.row - cand.cell.row, other.targetPosition.col - cand.cell.col);
              if (sep < 2.2) crowdingPenalty += 0.25;
            }
          }
        }

        const capacityFit = (agent.remainingCapacity / agent.maxCapacity) * 0.18;
        const flankBonus = usePrediction && cand.isDownwindFlank ? 0.28 : 0;
        const utility = cand.score + flankBonus + capacityFit - etaSteps * (sector ? 0.32 : 0.09) - crowdingPenalty;

        if (utility > bestScore) {
          if (bestTarget) {
            runnerUp = {
              id: cells[cellIndex(bestTarget.row, bestTarget.col)].id,
              score: bestScore,
              distM: bestDistCells * CELL_SIZE_M,
            };
          }
          bestScore = utility;
          bestDistCells = dist;
          bestTarget = { row: cand.cell.row, col: cand.cell.col };
          bestRisk = cand.risk;
        } else if (!runnerUp || utility > runnerUp.score) {
          runnerUp = {
            id: cand.cell.id,
            score: utility,
            distM: dist * CELL_SIZE_M,
          };
        }
      }

      if (bestTarget) {
        const targetObj = cells[cellIndex(bestTarget.row, bestTarget.col)];
        bestReason = `Optimised utility (${bestScore.toFixed(2)}) prioritises ${targetObj.id} for predicted spread risk (${Math.round(bestRisk * 100)}%)${useCoordination ? ', coordinated flank spacing' : ''}, and ${Math.ceil(bestDistCells / effectiveSpeed(agent)) * STEP_MINUTES} min ETA.`;
        if (runnerUp) {
          alternativeNote = `${runnerUp.id} scored ${runnerUp.score.toFixed(2)} at ${runnerUp.distM.toFixed(0)} m.`;
        }
      }
    }

    if (!bestTarget) continue;

    // Validate path with A* so agents never teleport across impassable obstacles
    const path = findPathAStar(agent.position, bestTarget, cells, agent);
    const isAlreadyThere = agent.position.row === bestTarget.row && agent.position.col === bestTarget.col;
    if (path.length === 0 && !isAlreadyThere) continue;

    const etaSteps = Math.max(0, Math.ceil(path.length / effectiveSpeed(agent)));
    const etaMin = etaSteps * STEP_MINUTES;
    const distM = path.reduce((acc, pt, idx) => {
      const prev = idx === 0 ? agent.position : path[idx - 1];
      return acc + Math.hypot(pt.row - prev.row, pt.col - prev.col) * CELL_SIZE_M;
    }, 0);

    agent.targetPosition = bestTarget;
    agent.route = path;
    agent.assignedPriority = Number(bestRisk.toFixed(2));
    agent.estimatedArrivalMin = etaMin;
    agent.state = isAlreadyThere ? 'suppressing' : 'moving';
    agent.currentTask = {
      type: usePrediction ? 'intercept' : 'suppress',
      targetCell: bestTarget,
      assignedAtMin: elapsedMin,
      priority: agent.assignedPriority,
      estimatedArrivalMin: etaMin,
    };

    claimedCells.add(`${bestTarget.row},${bestTarget.col}`);

    const constraints: string[] = [];
    if (!agent.canCrossWater) constraints.push('No water crossing');
    constraints.push(`Max slope ${agent.maxAccessibleSlopeDeg}°`);
    if (movementRestricted) constraints.push('Movement restricted (60% speed)');
    constraints.push(`Cooldown ${agent.cooldownSteps * STEP_MINUTES} min`);

    decisions.push({
      id: `dec-${elapsedMin}-${agent.id}`,
      timestampMin: elapsedMin,
      agentId: agent.id,
      agentName: agent.name,
      targetCell: bestTarget,
      strategy,
      predictedRisk: Number(bestRisk.toFixed(3)),
      estimatedTravelMin: etaMin,
      estimatedDistanceM: Math.round(distM),
      remainingCapacity: Number(agent.remainingCapacity.toFixed(1)),
      constraints,
      reason: bestReason,
      alternativeConsidered: alternativeNote,
    });
  }

  return { decisions };
}

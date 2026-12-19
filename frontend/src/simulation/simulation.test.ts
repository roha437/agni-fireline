import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceSimulationStep,
  computeMetrics,
  createSimulationState,
  igniteCellInPlace,
} from './engine/simulationEngine';
import { createStrategyArena, stepStrategyArena, buildStrategyComparison } from './strategies/strategyRunner';
import { calculateImprovementPct, cellIndex, isValidCoord, safeDivide } from '../utils/math';
import { windAlignment, windFromToTowards, windTowardsVector } from '../utils/wind';
import { parseCsvText, inspectTabularData } from '../utils/dataParser';
import { MockSimulationService } from '../services/mockSimulationService';
import { generateSyntheticScenarios } from './scenarios/syntheticGenerator';

test('1 & 2. Grid contains exactly 4096 cells with valid zero-based coordinates', () => {
  const state = createSimulationState({ seed: 101 });
  assert.equal(state.cells.length, 4096);
  for (let r = 0; r < 64; r++) {
    for (let c = 0; c < 64; c++) {
      const cell = state.cells[cellIndex(r, c)];
      assert.equal(cell.row, r);
      assert.equal(cell.col, c);
      assert.equal(isValidCoord(cell.row, cell.col), true);
    }
  }
});

test('3. One simulation step advances exactly 10 virtual minutes', () => {
  let state = createSimulationState({ seed: 202 });
  assert.equal(state.elapsedMin, 0);
  state = advanceSimulationStep(state);
  assert.equal(state.elapsedMin, 10);
  assert.equal(state.step, 1);
  state = advanceSimulationStep(state);
  assert.equal(state.elapsedMin, 20);
  assert.equal(state.step, 2);
});

test('4 & 11. Reset & identical scenario seeds produce deterministic reproducible results', () => {
  const runA1 = createSimulationState({ seed: 7777 });
  const runA2 = createSimulationState({ seed: 7777 });
  let s1 = runA1;
  let s2 = runA2;
  for (let i = 0; i < 6; i++) {
    s1 = advanceSimulationStep(s1);
    s2 = advanceSimulationStep(s2);
  }
  assert.equal(s1.metrics.activeFireCells, s2.metrics.activeFireCells);
  assert.equal(s1.metrics.burnedAreaHa, s2.metrics.burnedAreaHa);
  assert.equal(s1.metrics.resourcesConsumed, s2.metrics.resourcesConsumed);
  assert.deepEqual(
    s1.agents.map((a) => a.position),
    s2.agents.map((a) => a.position),
  );
});

test('5. Non-burnable cells (water / rocky) cannot ignite', () => {
  const state = createSimulationState({ seed: 303 });
  const waterCell = state.cells.find((c) => c.vegetationType === 'water');
  assert.ok(waterCell, 'Expected synthetic terrain to contain water');
  const ignited = igniteCellInPlace(waterCell!, 0, 0.9);
  assert.equal(ignited, false);
  assert.equal(waterCell!.fireState, 'non_burnable');
});

test('6 & 7 & 8. Agent movement limits, non-negative capacity, and cooldown are enforced', () => {
  let state = createSimulationState({ seed: 404, strategy: 'predictive_optimised' });
  const initialMaxSteps = new Map(state.agents.map((a) => [a.id, a.speedCellsPerStep]));
  for (let step = 0; step < 14; step++) {
    const prevPos = new Map(state.agents.map((a) => [a.id, { ...a.position }]));
    state = advanceSimulationStep(state);
    for (const ag of state.agents) {
      assert.ok(ag.remainingCapacity >= 0, `Agent ${ag.id} capacity went negative`);
      assert.ok(ag.remainingCooldownSteps >= 0, `Agent ${ag.id} cooldown went negative`);
      const pp = prevPos.get(ag.id)!;
      const movedCells = Math.max(Math.abs(ag.position.row - pp.row), Math.abs(ag.position.col - pp.col));
      assert.ok(
        movedCells <= initialMaxSteps.get(ag.id)!,
        `Agent ${ag.id} exceeded movement limit: moved ${movedCells} > ${initialMaxSteps.get(ag.id)}`,
      );
      if (ag.state === 'cooldown') {
        assert.ok(ag.remainingCooldownSteps >= 0);
        assert.equal(ag.targetPosition, null, 'Cooling agent must not hold an active suppression target');
      }
    }
  }
});

test('10. Playback speed does not affect scientific outcomes', () => {
  const slow = createSimulationState({ seed: 505 });
  const fast = createSimulationState({ seed: 505 });
  slow.playbackSpeed = 0.5;
  fast.playbackSpeed = 10;
  let a = slow;
  let b = fast;
  for (let i = 0; i < 5; i++) {
    a = advanceSimulationStep(a);
    b = advanceSimulationStep(b);
  }
  assert.equal(a.metrics.burnedAreaHa, b.metrics.burnedAreaHa);
  assert.equal(a.metrics.activeFireCells, b.metrics.activeFireCells);
});

test('12. Strategy comparison arenas maintain strictly independent state', () => {
  const base = createSimulationState({ seed: 606 });
  let arena = createStrategyArena(base.config);
  // Mutate one strategy's cell manually and confirm others remain isolated
  arena.states.no_intervention.cells[100].remainingFuel = 0;
  assert.ok(arena.states.baseline_nearest.cells[100].remainingFuel !== 0 || arena.states.baseline_nearest.cells[100].fireState === 'non_burnable');
  for (let i = 0; i < 6; i++) {
    arena = stepStrategyArena(arena);
  }
  const comp = buildStrategyComparison(arena);
  assert.equal(comp.experimentSeed, 606);
  assert.equal(comp.horizonMin, 60);
  // No intervention should never consume resources
  assert.equal(comp.runs.no_intervention.finalMetrics.resourcesConsumed, 0);
});

test('13. Metrics are calculated directly from simulation state', () => {
  const state = createSimulationState({ seed: 707 });
  const res = computeMetrics(state.cells, state.agents, 0, 0, state.hasHadFire, null);
  const manualActive = state.cells.filter((c) => c.fireState === 'burning').length;
  const manualBurned = state.cells.filter((c) => c.fireState === 'burned').length;
  assert.equal(res.metrics.activeFireCells, manualActive);
  assert.equal(res.metrics.burnedAreaHa, manualBurned);
});

test('14. Division by zero and negative improvements are handled honestly', () => {
  assert.equal(calculateImprovementPct(0, 10), null);
  assert.equal(calculateImprovementPct(null, 5), null);
  assert.equal(safeDivide(10, 0), null);
  // Optimised worse than baseline returns honest negative percentage
  assert.equal(calculateImprovementPct(10, 15), -50);
  // Optimised better than baseline returns positive percentage
  assert.equal(calculateImprovementPct(20, 10), 50);
});

test('15. Mock service never fabricates ML evaluation results', async () => {
  const svc = new MockSimulationService();
  const evalResult = await svc.evaluateModel('any-model');
  assert.equal(evalResult, null);
  const registry = await svc.getModelRegistry();
  assert.equal(registry.activeModelId, null);
  assert.equal(registry.models[0].isValidated, false);
});

test('17. Weather & manual ignition changes record timestamped event log entries', async () => {
  const svc = new MockSimulationService();
  let state = await svc.createSimulation({ seed: 808 });
  const prevLen = state.events.length;
  state = await svc.updateWeather(state, { windSpeedKmh: 44, windFromDeg: 180 });
  assert.ok(state.events.length > prevLen);
  assert.equal(state.events[0].category, 'weather');
});

test('18. Wind convention maps FROM bearing consistently to TOWARDS vector', () => {
  assert.equal(windFromToTowards(0), 180); // FROM North -> TOWARDS South
  assert.equal(windFromToTowards(225), 45); // FROM SW -> TOWARDS NE
  const southVec = windTowardsVector(0);
  assert.ok(southVec.dRow > 0.99); // +row is South
  assert.ok(Math.abs(southVec.dCol) < 0.01);
  // Spreading South with wind FROM North should yield +1 alignment
  assert.ok(windAlignment(1, 0, 0) > 0.99);
  assert.ok(windAlignment(-1, 0, 0) < -0.99);
});

test('19. Environmental settings measurably influence spread outcomes', () => {
  const calmWet = createSimulationState({
    seed: 909,
    strategy: 'no_intervention',
    initialWeather: { temperatureC: 14, humidityPct: 80, windSpeedKmh: 2, windFromDeg: 225, fuelMoisture: 0.65, missingMeasurements: false, lastUpdatedMin: 0 },
  });
  const hotDryWindy = createSimulationState({
    seed: 909,
    strategy: 'no_intervention',
    initialWeather: { temperatureC: 40, humidityPct: 12, windSpeedKmh: 48, windFromDeg: 225, fuelMoisture: 0.08, missingMeasurements: false, lastUpdatedMin: 0 },
  });
  let a = calmWet;
  let b = hotDryWindy;
  for (let i = 0; i < 8; i++) {
    a = advanceSimulationStep(a);
    b = advanceSimulationStep(b);
  }
  assert.ok(
    b.metrics.affectedAreaHa > a.metrics.affectedAreaHa,
    `Expected hot/dry/windy (${b.metrics.affectedAreaHa} ha) > calm/wet (${a.metrics.affectedAreaHa} ha)`,
  );
});

test('CSV parser & synthetic generator produce valid structured outputs', () => {
  const csv = 'temp,wind,veg\n31,24,dense_forest\n,18,grassland\n31,24,dense_forest';
  const { headers, rows } = parseCsvText(csv);
  assert.deepEqual(headers, ['temp', 'wind', 'veg']);
  assert.equal(rows.length, 3);
  const { summary } = inspectTabularData('sample.csv', 'CSV', 100, 'weather', headers, rows);
  assert.equal(summary.duplicateRows, 1);
  assert.equal(summary.columns[0].missingCount, 1);

  const scenarios = generateSyntheticScenarios({
    count: 10,
    seed: 123,
    preset: 'dry_forest',
    tempMinC: 30,
    tempMaxC: 38,
    humidityMinPct: 15,
    humidityMaxPct: 28,
    windMinKmh: 10,
    windMaxKmh: 24,
    windDirVariationDeg: 40,
    vegDensityMin: 0.4,
    vegDensityMax: 0.9,
    fuelMoistureMin: 0.08,
    fuelMoistureMax: 0.2,
    terrainRoughness: 0.5,
    initialFireCount: 2,
    availableAgents: 6,
    agentFailureProb: 0.1,
  });
  assert.equal(scenarios.length, 10);
  assert.equal(scenarios[0].isGroundTruth, false);
});

import {startShift,advancePair} from './windShift';
test('Wind Shift forks live state, preserves losses and keeps failed unit locked',()=>{
 const live=advanceSimulationStep(createSimulationState());
 const before=structuredClone(live);
 let p=startShift(live);
 assert.deepEqual(live,before);
 assert.equal(p.adaptive.step,live.step);
 assert.equal(p.adaptive.weather.windFromDeg,(live.weather.windFromDeg+180)%360);
 assert.equal(p.adaptive.weather.windSpeedKmh,live.weather.windSpeedKmh+12);
 assert.deepEqual(p.original.cells,p.adaptive.cells);
 assert.notEqual(p.original.cells[0],p.adaptive.cells[0]);
 assert.equal(p.adaptive.metrics.activeFireCells,live.metrics.activeFireCells+1);
 const id=p.adaptive.shift!.failed;
 for(let k=0;k<7;k++){
   for(const s of [p.original,p.adaptive]){
     assert.equal(s.elapsedMin,live.elapsedMin+10*k);
     assert.equal(s.agents.length,live.agents.length);
     for(const u of s.agents){
       const old=live.agents.find(a=>a.id===u.id)!;
       assert.ok(u.remainingCapacity<=old.remainingCapacity);
       assert.ok(u.resourcesConsumed>=old.resourcesConsumed);
       if(!k || u.id===id)assert.deepEqual(u.position,old.position);
       if(u.id===id)assert.equal(u.available,false);
     }
     live.cells.forEach((c,i)=>{if(c.fireState==='burned')assert.equal(s.cells[i].fireState,'burned')});
   }
   p=advancePair(p);
 }
});

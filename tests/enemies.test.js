import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, getEnemyInfo } from '../src/rules/battle.js';
import { at, cast, endTurn, GOLEM, RAT, scene, unit, use, WISP } from './helpers.js';

const SEEDS = Array.from({ length: 1000 }, (_, i) => i + 1);

// Runs one enemy phase and returns the skill events from it.
function enemyPhase(state) {
  const { state: after, events } = applyAction(state, { type: 'endTurn' });
  return { after, events, skills: events.filter((e) => e.type === 'skill').map((e) => e.skillId) };
}

// The share of seeds for which check(enemyPhase) is true.
function share(makeScene, check) {
  return SEEDS.filter((seed) => check(enemyPhase(makeScene(seed)))).length / SEEDS.length;
}
const near = (value, expected) =>
  assert.ok(Math.abs(value - expected) < 0.05, `expected about ${expected}, got ${value}`);

for (const [id, usual, other, damage] of [
  [RAT, 'bite', 'nipAndRun', { bite: 2, nipAndRun: 1 }],
  [WISP, 'bolt', 'flare', { bolt: 2, flare: 1 }],
  [GOLEM, 'slam', 'quake', { slam: 3, quake: 2 }],
]) {
  test(`${id} uses ${usual} about 70% of the time, and each skill deals its damage`, () => {
    const make = (seed) => scene({ gertie: [2, 2], [id]: [2, 1] }, { seed });
    near(share(make, ({ skills }) => skills[0] === usual), 0.7);
    for (const seed of SEEDS.slice(0, 40)) {
      const { after, skills } = enemyPhase(make(seed));
      assert.ok([usual, other].includes(skills[0]));
      assert.equal(unit(after, 'gertie').hp, 10 - damage[skills[0]]);
    }
  });
}

test('enemies attack another ally in reach about 30% of the time', () => {
  // Bone Rat: Gertie is 1 step away, Otis is 3.
  const make = (seed) => scene({ gertie: [2, 2], otis: [4, 2], [RAT]: [2, 1] }, { seed });
  near(share(make, ({ after }) => unit(after, 'otis').hp < 7), 0.3);
});

test('enemies stay on the nearest ally when no other is in reach', () => {
  const make = (seed) => scene({ gertie: [2, 2], otis: [4, 5], [GOLEM]: [2, 1] }, { seed });
  assert.equal(share(make, ({ after }) => unit(after, 'gertie').hp < 10), 1);
});

test('ties for nearest are random', () => {
  // Both allies are adjacent to the Rat, so they are equally near.
  const make = (seed) => scene({ gertie: [1, 1], otis: [3, 1], [RAT]: [2, 1] }, { seed });
  near(share(make, ({ after }) => unit(after, 'gertie').hp < 10), 0.5);
});

test('an enemy out of range walks closer by its full move', () => {
  const { after, skills } = enemyPhase(scene({ gertie: [2, 5], [GOLEM]: [2, 1] }));
  assert.deepEqual(unit(after, GOLEM).pos, at(2, 2));
  assert.deepEqual(skills, []);
});

test('Bolt needs a clear line; Flare ignores blocking', () => {
  for (const seed of SEEDS.slice(0, 50)) {
    const s = scene({ gertie: [2, 3], [WISP]: [2, 1] }, { seed, headstones: [[2, 2]] });
    const { skills } = enemyPhase(cast(s, 'graveGrasp', WISP));
    assert.deepEqual(skills, ['flare']);
  }
});

test('Flare and Quake hit every ally in range, not just the target', () => {
  for (const [id, skill, damage] of [[WISP, 'flare', 1], [GOLEM, 'quake', 2]]) {
    const make = (seed) => scene({ gertie: [1, 2], clarence: [3, 2], otis: [2, 3], [id]: [2, 2] }, { seed });
    const { after } = SEEDS.map((seed) => enemyPhase(make(seed))).find((r) => r.skills[0] === skill);
    assert.deepEqual(
      ['gertie', 'clarence', 'otis'].map((a) => unit(after, a).maxHp - unit(after, a).hp),
      [damage, damage, damage],
    );
  }
});

test('Nip and Run ends 2 squares away, avoiding thorns', () => {
  const thorns = [[1, 1], [3, 1]];
  const make = (seed, options) => scene({ gertie: [2, 3], [RAT]: [2, 2] }, { seed, ...options });
  const nip = (options) => SEEDS.map((seed) => enemyPhase(make(seed, options)))
    .find((r) => r.skills[0] === 'nipAndRun').after;
  const gap = (s) => Math.abs(unit(s, RAT).pos.col - 2) + Math.abs(unit(s, RAT).pos.row - 3);
  assert.equal(gap(nip()), 3);
  assert.equal(unit(nip({ thorns }), RAT).hp, 5);
});

test('Wisp Skull also shortens the run by 1', () => {
  const parts = { otis: { head: 'wispSkull' } };
  const { events } = SEEDS
    .map((seed) => enemyPhase(use(scene({ otis: [2, 3], [RAT]: [2, 2] }, { seed, parts }), 'otis', 'area')))
    .find((r) => r.skills[0] === 'nipAndRun');
  assert.equal(events.find((e) => e.type === 'move').path.length, 1);
});

test('an enemy takes the safe route even if that costs the attack', () => {
  // Straight down column 1 crosses thorns and would reach Gertie this turn.
  const s = scene({ gertie: [1, 5], [RAT]: [1, 1] }, { thorns: [[1, 3]] });
  const { after, skills } = enemyPhase(s);
  assert.deepEqual(skills, []);
  assert.equal(unit(after, RAT).hp, 5);
  assert.equal(unit(after, RAT).pos.col, 2, 'it is walking around');
});

test('an enemy crosses thorns when there is no other route', () => {
  const s = scene({ gertie: [1, 5], [RAT]: [1, 1] }, { thorns: [[1, 3], [2, 3], [3, 3], [4, 3]] });
  const { after, skills } = enemyPhase(s);
  assert.equal(unit(after, RAT).hp, 3);
  assert.equal(skills.length, 1);
});

test('enemies avoid Briar Patch thorns too', () => {
  const s = scene({ myrtle: [2, 5], [GOLEM]: [2, 1] });
  const { after } = enemyPhase(use(s, 'myrtle', 'area', [2, 2]));
  assert.equal(unit(after, GOLEM).hp, 12);
  assert.notDeepEqual(unit(after, GOLEM).pos, at(2, 2));
});

test('an enemy whose way is fully blocked still moves closer', () => {
  const s = scene(
    { gertie: [1, 5], [GOLEM]: [1, 4], [WISP]: [2, 5], [RAT]: [1, 1] },
  );
  const { after } = enemyPhase(cast(s, 'graveGrasp', GOLEM));
  assert.ok(unit(after, RAT).pos.row > 1);
});

test('if everyone left has vanished: stay put, and use area skills already in range', () => {
  for (const seed of SEEDS.slice(0, 30)) {
    const s = scene({ otis: [2, 3], [RAT]: [2, 2], [WISP]: [3, 2], [GOLEM]: [2, 5] }, { seed });
    const { after, skills } = enemyPhase(use(s, 'otis', 'utility'));
    assert.deepEqual(skills, ['flare']);
    assert.equal(unit(after, 'otis').hp, 6);
    assert.deepEqual([unit(after, RAT).pos, unit(after, GOLEM).pos], [at(2, 2), at(2, 5)]);
  }
});

test('enemies act in order: Rat, Wisp, Golem', () => {
  const { events } = enemyPhase(scene({ gertie: [2, 5], [RAT]: [4, 1], [WISP]: [1, 1], [GOLEM]: [2, 1] }));
  const order = [...new Set(events.filter((e) => ['move', 'skill'].includes(e.type)).map((e) => e.unitId))];
  assert.deepEqual(order, [RAT, WISP, GOLEM]);
});

test('enemy skills are listed only after they have been seen', () => {
  const s = scene({ gertie: [2, 2], [GOLEM]: [2, 1] });
  assert.deepEqual(getEnemyInfo(s, GOLEM), { name: 'Tomb Golem', hp: 12, maxHp: 12, move: 1, skills: [] });
  assert.equal(getEnemyInfo(endTurn(s), GOLEM).skills.length, 1);
});

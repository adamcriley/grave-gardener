import test from 'node:test';
import assert from 'node:assert/strict';
import { at, cast, endTurn, GOLEM, move, RAT, scene, unit, use, WISP } from './helpers.js';

test('Grave Grasp: the enemy cannot move on its next turn, then can again', () => {
  const s = scene({ gertie: [2, 5], [RAT]: [2, 1] });
  const held = endTurn(cast(s, 'graveGrasp', RAT));
  assert.deepEqual(unit(held, RAT).pos, at(2, 1));
  assert.notDeepEqual(unit(endTurn(held), RAT).pos, at(2, 1));
});

test('Grave Grasp: a held enemy still attacks, but Nip and Run cannot run', () => {
  let nips = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = scene({ gertie: [2, 2], [RAT]: [2, 1] }, { seed });
    const after = endTurn(cast(s, 'graveGrasp', RAT));
    assert.ok(unit(after, 'gertie').hp < 10);
    assert.deepEqual(unit(after, RAT).pos, at(2, 1));
    if (unit(after, 'gertie').hp === 9) nips += 1;
  }
  assert.ok(nips > 0);
});

test('Restitch: 4 health to one ally, up to full, but not to the fallen', () => {
  const s = scene({ gertie: [1, 5], otis: [2, 5], [GOLEM]: [4, 1] }, { hp: { gertie: 3, otis: 2 }, thorns: [[2, 4]] });
  assert.equal(unit(cast(s, 'restitch', 'gertie'), 'gertie').hp, 7);
  const fallen = move(s, 'otis', [2, 4]);
  assert.throws(() => cast(fallen, 'restitch', 'otis'), /left the board/);
  assert.throws(() => cast(s, 'restitch', GOLEM), /cannot target/);
});

test('Trade Places: swaps any two units without triggering thorns', () => {
  const s = scene({ gertie: [1, 5], [GOLEM]: [4, 1], [RAT]: [3, 1] }, { thorns: [[1, 5], [4, 1]] });
  const after = cast(s, 'tradePlaces', 'gertie', GOLEM);
  assert.deepEqual([unit(after, 'gertie').pos, unit(after, GOLEM).pos], [at(4, 1), at(1, 5)]);
  assert.deepEqual([unit(after, 'gertie').hp, unit(after, GOLEM).hp], [10, 12]);
  assert.deepEqual(unit(cast(s, 'tradePlaces', RAT, GOLEM), RAT).pos, at(4, 1));
  assert.throws(() => cast(s, 'tradePlaces', RAT, RAT), /two different/);
});

test('one spell per battle, and it uses no move or skill', () => {
  const s = scene({ gertie: [2, 3], [GOLEM]: [2, 2], [WISP]: [4, 1] });
  let after = cast(s, 'graveGrasp', WISP);
  assert.throws(() => cast(after, 'restitch', 'gertie'), /already cast/);
  after = move(use(after, 'gertie', 'basic', [2, 2]), 'gertie', [2, 4]);
  assert.throws(() => cast(endTurn(after), 'restitch', 'gertie'), /already cast/);
});

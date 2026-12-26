import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, getMoves, RuleError } from '../src/rules/battle.js';
import {
  act, at, cast, endTurn, GOLEM, move, RAT, scene, undo, unit, use, WISP,
} from './helpers.js';

test('an ally moves up to its move value, once per turn', () => {
  const s = scene({ gertie: [1, 5], [GOLEM]: [4, 1] });
  assert.throws(() => move(s, 'gertie', [1, 2]), RuleError); // 3 steps, she has 2
  const after = move(s, 'gertie', [1, 3]);
  assert.deepEqual(unit(after, 'gertie').pos, at(1, 3));
  assert.throws(() => move(after, 'gertie', [1, 4]), /no move left/);
});

test('an ally can move then use a skill, or use a skill then move', () => {
  const s = scene({ gertie: [2, 4], [GOLEM]: [2, 2] });
  const moveFirst = use(move(s, 'gertie', [2, 3]), 'gertie', 'basic', [2, 2]);
  assert.equal(unit(moveFirst, GOLEM).hp, 9);
  const s2 = scene({ gertie: [2, 3], [GOLEM]: [2, 2] });
  const skillFirst = move(use(s2, 'gertie', 'basic', [2, 2]), 'gertie', [2, 5]);
  assert.deepEqual(unit(skillFirst, 'gertie').pos, at(2, 5));
  assert.throws(() => use(skillFirst, 'gertie', 'utility'), /already used/);
});

test('units and headstones block movement', () => {
  const s = scene(
    { gertie: [1, 1], clarence: [2, 1], [GOLEM]: [4, 5] },
    { headstones: [[1, 2]] },
  );
  assert.equal(getMoves(s, 'gertie').length, 0);
});

test('walking chooses a thorn-free route when there is one', () => {
  const s = scene({ gertie: [1, 1], [GOLEM]: [4, 5] }, { thorns: [[2, 1]] });
  assert.equal(unit(move(s, 'gertie', [2, 2]), 'gertie').hp, 10);
});

test('entering thorns deals 2, and each thorn square on the path counts', () => {
  const s = scene({ otis: [1, 1], [GOLEM]: [4, 5] }, { thorns: [[2, 1], [3, 1], [1, 2], [2, 2], [3, 2]] });
  assert.equal(unit(move(s, 'otis', [2, 1]), 'otis').hp, 5);
  assert.equal(unit(move(s, 'otis', [3, 1]), 'otis').hp, 3);
});

test('an ally can fall to thorns, which can lose the battle', () => {
  const s = scene({ otis: [1, 1], [GOLEM]: [4, 5] }, { thorns: [[2, 1]], hp: { otis: 2 } });
  const after = move(s, 'otis', [2, 1]);
  assert.equal(unit(after, 'otis').pos, null);
  assert.equal(after.result, 'lose');
});

test('undo returns allies in reverse order and gives their moves back', () => {
  const s = scene({ gertie: [1, 5], otis: [2, 5], [GOLEM]: [4, 1] });
  let after = move(move(s, 'gertie', [1, 4]), 'otis', [1, 5]);
  after = undo(undo(after));
  assert.deepEqual(after, s);
  assert.throws(() => undo(after), /no move to undo/);
});

test('undo is closed by any skill, a spell, or damage from the move', () => {
  const s = scene({ gertie: [1, 5], otis: [2, 5], [GOLEM]: [4, 1] }, { thorns: [[1, 4]] });
  const moved = move(s, 'otis', [2, 4]);
  assert.throws(() => undo(use(moved, 'gertie', 'utility')), /no move to undo/);
  assert.throws(() => undo(cast(moved, 'graveGrasp', GOLEM)), /no move to undo/);
  assert.throws(() => undo(move(s, 'gertie', [1, 4])), /no move to undo/);
  assert.throws(() => undo(endTurn(moved)), /no move to undo/);
});

test('a safe Moth Wings step cannot be undone after a later move that hurt', () => {
  const s = scene({ otis: [1, 5], [GOLEM]: [4, 1] }, {
    thorns: [[1, 3]], parts: { otis: { back: 'mothWings' } },
  });
  let after = use(s, 'otis', 'utility');
  after = act(after, { type: 'move', unitId: 'otis', to: at(1, 4), bonus: true });
  after = move(after, 'otis', [1, 3]);
  assert.equal(unit(after, 'otis').hp, 5);
  assert.throws(() => undo(after), /no move to undo/);
});

test('undo refuses if the starting square is now occupied', () => {
  const s = scene({ gertie: [1, 5], otis: [1, 4], [GOLEM]: [4, 1] }, { thorns: [[1, 5]] });
  const after = move(move(s, 'gertie', [2, 5]), 'otis', [1, 5]); // Otis takes thorn damage
  assert.throws(() => undo(after), /Another unit/);
});

test('illegal actions throw and never change the original state', () => {
  const s = scene({ gertie: [1, 5], [RAT]: [4, 1], [WISP]: [3, 1] });
  const copy = structuredClone(s);
  assert.throws(() => act(s, { type: 'dance' }), RuleError);
  assert.throws(() => move(s, RAT, [4, 2]), RuleError);
  applyAction(s, { type: 'endTurn' });
  assert.deepEqual(s, copy);
});

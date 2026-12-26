import test from 'node:test';
import assert from 'node:assert/strict';
import { getAims } from '../src/rules/battle.js';
import {
  at, endTurn, GOLEM, move, RAT, scene, undo, unit, use, WISP,
} from './helpers.js';

const hp = (state, id) => unit(state, id).hp;

// ---- Warrior ----
test('Attack: 3 damage to an adjacent enemy only', () => {
  const s = scene({ gertie: [2, 3], [GOLEM]: [2, 2], [RAT]: [2, 5] });
  assert.equal(hp(use(s, 'gertie', 'basic', [2, 2]), GOLEM), 9);
  assert.throws(() => use(s, 'gertie', 'basic', [2, 5]), /cannot be aimed/);
});

test('Cleave: 2 damage in front and to either side of it, never to allies', () => {
  const s = scene({ gertie: [2, 3], otis: [2, 2], [RAT]: [1, 2], [WISP]: [3, 2], [GOLEM]: [2, 1] });
  const after = use(s, 'gertie', 'area', [2, 2]);
  assert.deepEqual([hp(after, RAT), hp(after, WISP), hp(after, GOLEM), hp(after, 'otis')], [3, 4, 12, 7]);
  const sideways = scene({ gertie: [2, 3], [RAT]: [3, 2], [WISP]: [3, 4], [GOLEM]: [1, 3] });
  const right = use(sideways, 'gertie', 'area', [3, 3]);
  assert.deepEqual([hp(right, RAT), hp(right, WISP), hp(right, GOLEM)], [3, 4, 12]);
});

test('Block: every hit deals 2 less, and it ends when her next turn starts', () => {
  const s = scene({ gertie: [2, 2], [GOLEM]: [2, 1], [RAT]: [1, 2] });
  const after = endTurn(use(s, 'gertie', 'utility'));
  assert.ok(hp(after, 'gertie') >= 9, 'at most 1 damage gets through, from Slam');
  assert.equal(unit(after, 'gertie').status.guard, undefined);
});

// ---- Mage ----
test('Spark: 2 damage up to 3 away, in a straight unblocked line', () => {
  const s = scene({ clarence: [1, 1], otis: [2, 2], [RAT]: [4, 1], [WISP]: [1, 4], [GOLEM]: [4, 2] });
  assert.equal(hp(use(s, 'clarence', 'basic', [4, 1]), RAT), 3);
  assert.equal(hp(use(s, 'clarence', 'basic', [1, 4]), WISP), 4);
  assert.throws(() => use(s, 'clarence', 'basic', [4, 2]), /cannot be aimed/);
  const blockedByAlly = scene({ clarence: [1, 1], otis: [2, 1], [RAT]: [4, 1] });
  assert.throws(() => use(blockedByAlly, 'clarence', 'basic', [4, 1]), /cannot be aimed/);
  const blockedByStone = scene({ clarence: [1, 1], [RAT]: [4, 1] }, { headstones: [[3, 1]] });
  assert.throws(() => use(blockedByStone, 'clarence', 'basic', [4, 1]), /cannot be aimed/);
});

test('Grave Bloom: 2 damage in a plus, ignoring blocking', () => {
  const s = scene(
    { clarence: [2, 5], otis: [2, 3], [RAT]: [2, 1], [WISP]: [1, 2], [GOLEM]: [3, 1] },
    { headstones: [[2, 4]] },
  );
  const after = use(s, 'clarence', 'area', [2, 2]);
  assert.deepEqual([hp(after, RAT), hp(after, WISP), hp(after, GOLEM), hp(after, 'otis')], [3, 4, 12, 7]);
  assert.throws(() => use(s, 'clarence', 'area', [2, 1]), /cannot be aimed/);
});

test('Blink: teleport to an empty square, past obstacles; thorns still hurt', () => {
  const s = scene(
    { clarence: [1, 1], [GOLEM]: [2, 1] },
    { headstones: [[1, 2]], thorns: [[1, 3]] },
  );
  assert.deepEqual(unit(use(s, 'clarence', 'utility', [3, 1]), 'clarence').pos, at(3, 1));
  assert.equal(hp(use(s, 'clarence', 'utility', [1, 3]), 'clarence'), 5);
  for (const bad of [[2, 1], [1, 2], [4, 2]]) {
    assert.throws(() => use(s, 'clarence', 'utility', bad), /cannot be aimed/);
  }
});

// ---- Rogue ----
test('Stab: 2 damage, or 4 when flanking', () => {
  const alone = scene({ otis: [2, 3], [GOLEM]: [2, 2] });
  assert.equal(hp(use(alone, 'otis', 'basic', [2, 2]), GOLEM), 10);
  const flanked = scene({ otis: [2, 3], gertie: [2, 1], [GOLEM]: [2, 2] });
  assert.equal(hp(use(flanked, 'otis', 'basic', [2, 2]), GOLEM), 8);
});

test('Fan of Knives: 2 damage to all 4 adjacent squares', () => {
  const s = scene({ otis: [2, 2], [RAT]: [2, 1], [WISP]: [3, 2], [GOLEM]: [3, 3] });
  const after = use(s, 'otis', 'area');
  assert.deepEqual([hp(after, RAT), hp(after, WISP), hp(after, GOLEM)], [3, 4, 12]);
});

test('Vanish: enemies ignore him for one enemy phase', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = scene({ otis: [2, 2], gertie: [4, 5], [RAT]: [2, 1] }, { seed });
    const after = endTurn(use(s, 'otis', 'utility'));
    assert.equal(hp(after, 'otis'), 7);
    assert.equal(unit(after, 'otis').status.vanished, undefined);
  }
});

// ---- Druid ----
test('Vine Lash: 2 damage up to 2 away', () => {
  const s = scene({ myrtle: [2, 4], [GOLEM]: [2, 2], [RAT]: [2, 1] });
  assert.equal(hp(use(s, 'myrtle', 'basic', [2, 2]), GOLEM), 10);
  assert.throws(() => use(s, 'myrtle', 'basic', [2, 1]), /cannot be aimed/);
});

test('Briar Patch: 1 damage, and thorns that hurt only enemies for 2 rounds', () => {
  const s = scene({ myrtle: [2, 5], gertie: [1, 3], [GOLEM]: [2, 2], [RAT]: [4, 1] });
  let after = use(s, 'myrtle', 'area', [2, 2]);
  assert.equal(hp(after, GOLEM), 11, 'only the 1 skill damage, not the thorns it stands in');
  assert.equal(after.thorns.length, 4);
  assert.equal(hp(move(after, 'gertie', [2, 3]), 'gertie'), 10, 'allies are safe');
  after = endTurn(after);
  assert.equal(after.thorns.length, 4, 'still there in round 2');
  assert.equal(endTurn(after).thorns.length, 0, 'gone in round 3');
});

test('Briar Patch: range is to the nearest square, and all 4 squares must fit', () => {
  const s = scene({ myrtle: [2, 5], [GOLEM]: [4, 1] });
  const rows = getAims(s, 'myrtle', 'area').filter((a) => a.col === 2).map((a) => a.row);
  assert.deepEqual(rows, [1, 2, 3, 4]); // aimed at row 1 it covers rows 1-2, and row 2 is 3 away
  assert.throws(() => use(s, 'myrtle', 'area', [4, 3]), /cannot be aimed/);
});

test('Mend: heals 3 up to 2 away, including herself, never above full health', () => {
  const s = scene(
    { myrtle: [2, 4], gertie: [3, 3], otis: [2, 1], [GOLEM]: [4, 1] },
    { hp: { myrtle: 7, gertie: 4, otis: 1 } },
  );
  assert.equal(hp(use(s, 'myrtle', 'utility', [3, 3]), 'gertie'), 7);
  assert.equal(hp(use(s, 'myrtle', 'utility', [2, 4]), 'myrtle'), 8);
  assert.throws(() => use(s, 'myrtle', 'utility', [2, 1]), /cannot be aimed/);
});

// ---- Shared rules ----
test('flanking works for any adjacent basic attack, but not from a distance', () => {
  const near = scene({ clarence: [2, 3], gertie: [2, 1], [GOLEM]: [2, 2] });
  assert.equal(hp(use(near, 'clarence', 'basic', [2, 2]), GOLEM), 9);
  const far = scene({ clarence: [2, 4], gertie: [2, 1], [GOLEM]: [2, 2] });
  assert.equal(hp(use(far, 'clarence', 'basic', [2, 2]), GOLEM), 10);
});

for (const [who, slot, aim] of [
  ['gertie', 'area', [2, 4]], ['gertie', 'utility'],
  ['clarence', 'area', [2, 4]], ['clarence', 'utility', [2, 4]],
  ['otis', 'area'], ['otis', 'utility'],
  ['myrtle', 'area', [2, 3]], ['myrtle', 'utility', [2, 5]],
]) {
  test(`cooldown: ${who}'s ${slot} skill misses exactly one turn`, () => {
    const s = scene({ [who]: [2, 5], [GOLEM]: [4, 1] });
    let after = endTurn(use(s, who, slot, aim));
    assert.throws(() => use(after, who, slot, aim), /not ready/);
    assert.deepEqual(getAims(after, who, slot), []);
    after = endTurn(after);
    assert.ok(getAims(after, who, slot).length > 0);
  });
}

test('basic attacks are ready every turn', () => {
  const s = scene({ gertie: [2, 2], [GOLEM]: [2, 1] });
  const after = use(endTurn(use(s, 'gertie', 'basic', [2, 1])), 'gertie', 'basic', [2, 1]);
  assert.equal(hp(after, GOLEM), 6);
});

test('a fallen ally cannot act', () => {
  const s = scene({ otis: [2, 2], gertie: [4, 5], [RAT]: [2, 1] }, { thorns: [[1, 2]], hp: { otis: 1 } });
  const after = move(s, 'otis', [1, 2]);
  assert.throws(() => use(after, 'otis', 'area'), /still on the board/);
  assert.throws(() => undo(after), /no move to undo/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  goBack, highlights, moveOptions, NOTHING, preview, readyAction, selectUnit, tapSkill, tapSpell, tapSquare,
} from '../src/ui/selection.js';
import { act, at, GOLEM, move, RAT, scene, unit, use } from './helpers.js';

const pickAlly = (s, id) => selectUnit(unit(s, id));

test('tap an ally, then a lit square, to move', () => {
  const s = scene({ gertie: [2, 5], [GOLEM]: [2, 1] });
  const { selection } = tapSquare(s, NOTHING, at(2, 5));
  assert.equal(selection.unitId, 'gertie');
  const { action } = tapSquare(s, selection, at(2, 3));
  assert.deepEqual(unit(act(s, action), 'gertie').pos, at(2, 3));
  assert.deepEqual(tapSquare(s, selection, at(4, 3)).selection, NOTHING, 'out of reach');
});

test('a move through thorns needs a second tap', () => {
  const s = scene({ gertie: [1, 5], [GOLEM]: [4, 1] }, { thorns: [[1, 4]] });
  const first = tapSquare(s, pickAlly(s, 'gertie'), at(1, 4));
  assert.equal(first.action, null);
  // (1,3) is marked too, because the only way there within 2 steps is through (1,4).
  assert.deepEqual(highlights(s, first.selection).thorny, [at(1, 4), at(1, 3)]);
  assert.equal(tapSquare(s, first.selection, at(1, 4)).action.type, 'move');
});

test('aiming a skill never uses it until Use is tapped', () => {
  const s = scene({ clarence: [2, 5], [GOLEM]: [2, 2] });
  let selection = tapSkill(s, 'clarence', 'basic');
  assert.equal(readyAction(s, selection), null);
  assert.deepEqual(highlights(s, selection).aims, [at(2, 2)]);
  const tapped = tapSquare(s, selection, at(2, 2));
  assert.equal(tapped.action, null);
  selection = tapped.selection;
  assert.equal(unit(act(s, readyAction(s, selection)), GOLEM).hp, 10);
  assert.deepEqual(tapSquare(s, selection, at(4, 4)).selection, selection, 'a stray tap changes nothing');
  assert.equal(goBack(s, selection).mode, 'unit');
});

test('skills that need no aim are ready at once, unless they are cooling down or used', () => {
  const s = scene({ otis: [2, 3], [GOLEM]: [2, 2] });
  const selection = tapSkill(s, 'otis', 'area');
  assert.equal(highlights(s, selection).pattern.length, 4);
  assert.equal(readyAction(s, selection).slot, 'area');
  const after = use(s, 'otis', 'area');
  assert.equal(readyAction(after, tapSkill(after, 'otis', 'utility')), null);
});

test('Owl Skull: tap a touching square to add it, and again to remove it', () => {
  const s = scene({ clarence: [2, 5], [GOLEM]: [1, 2] }, { parts: { clarence: { head: 'owlSkull' } } });
  let { selection } = tapSquare(s, tapSkill(s, 'clarence', 'area'), at(2, 3));
  selection = tapSquare(s, selection, at(1, 2)).selection;
  assert.deepEqual(selection.extra, [at(1, 2)]);
  assert.equal(preview(s, readyAction(s, selection))[GOLEM].damage, 2);
  assert.deepEqual(tapSquare(s, selection, at(1, 2)).selection.extra, []);
});

test('the Moth Wings step is used first, which saves the longer move', () => {
  const s = scene({ clarence: [2, 5], [GOLEM]: [4, 1] }, { parts: { clarence: { back: 'mothWings' } } });
  const after = use(s, 'clarence', 'utility', [2, 3]);
  const option = (col, row) => moveOptions(after, 'clarence').find((o) => o.square.col === col && o.square.row === row);
  assert.equal(option(2, 4).action.bonus, true);
  assert.equal(option(2, 5).action.bonus, undefined);
  const stepped = act(after, option(2, 4).action);
  assert.equal(unit(stepped, 'clarence').moved, false);
  assert.ok(moveOptions(move(stepped, 'clarence', [2, 5]), 'clarence').length === 0);
});

test('spells: choose targets, change your mind, then cast', () => {
  const s = scene({ gertie: [2, 5], [GOLEM]: [2, 1], [RAT]: [4, 1] });
  const tap = (selection, square) => tapSquare(s, selection, square).selection;
  assert.deepEqual(tap(tapSpell('graveGrasp'), at(2, 5)).targets, [], 'not on an ally');
  let selection = tap(tap(tapSpell('tradePlaces'), at(2, 5)), at(2, 1));
  selection = tap(selection, at(4, 1));
  assert.deepEqual(selection.targets, ['gertie', RAT], 'a third tap replaces the last');
  assert.deepEqual(tap(selection, at(4, 1)).targets, ['gertie']);
  assert.deepEqual(preview(s, readyAction(s, selection)).gertie.to, at(4, 1));
});

test('the preview includes flanking, shoving and thorns, and changes nothing', () => {
  const s = scene(
    { gertie: [2, 4], [GOLEM]: [2, 3] },
    { thorns: [[2, 2]], parts: { gertie: { arm: 'ramFist' } } },
  );
  const copy = structuredClone(s);
  const { selection } = tapSquare(s, tapSkill(s, 'gertie', 'basic'), at(2, 3));
  assert.deepEqual(preview(s, readyAction(s, selection)), {
    [GOLEM]: { damage: 5, heal: 0, falls: false, to: at(2, 2) },
  });
  assert.deepEqual(s, copy);
});

test('tapping an enemy shows it instead of moving', () => {
  const s = scene({ gertie: [2, 5], [GOLEM]: [2, 4] });
  assert.deepEqual(tapSquare(s, pickAlly(s, 'gertie'), at(2, 4)).selection, { mode: 'enemy', unitId: GOLEM });
});

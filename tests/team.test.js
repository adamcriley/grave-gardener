import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createBattle } from '../src/rules/battle.js';
import {
  addAlly, isTeamReady, memberFor, ownerOf, placeAlly, quickFill, removeAlly, repairTeam, togglePart,
} from '../src/rules/team.js';
import { data, standardTeam, unit } from './helpers.js';

const trio = () => ['gertie', 'clarence', 'otis'].reduce((team, ally) => addAlly(data, team, ally), []);

test('up to three allies, each once, on separate squares', () => {
  const team = trio();
  assert.deepEqual(team.map((m) => m.col), [1, 2, 3]);
  assert.equal(addAlly(data, team, 'myrtle'), team);
  assert.equal(addAlly(data, team.slice(0, 2), 'gertie').length, 2);
});

test('a part moves over from the ally who had it, leaving that slot empty', () => {
  let team = togglePart(data, trio(), 'gertie', 'ramFist');
  team = togglePart(data, team, 'otis', 'ramFist');
  assert.equal(memberFor(team, 'gertie').parts.arm, null);
  assert.equal(ownerOf(team, 'ramFist').ally, 'otis');
  assert.equal(memberFor(togglePart(data, team, 'otis', 'ramFist'), 'otis').parts.arm, null);
});

test('a new part replaces the old one, which becomes spare', () => {
  let team = togglePart(data, trio(), 'gertie', 'ramFist');
  team = togglePart(data, team, 'gertie', 'drakeClaw');
  assert.equal(memberFor(team, 'gertie').parts.arm, 'drakeClaw');
  assert.equal(ownerOf(team, 'ramFist'), undefined);
});

test('removing an ally frees its parts and square', () => {
  const team = removeAlly(togglePart(data, trio(), 'gertie', 'ramFist'), 'gertie');
  assert.equal(ownerOf(team, 'ramFist'), undefined);
  assert.equal(memberFor(addAlly(data, team, 'myrtle'), 'myrtle').col, 1);
});

test('starting squares: move to an empty one, or swap', () => {
  assert.deepEqual(placeAlly(trio(), 'gertie', 4).map((m) => m.col), [4, 2, 3]);
  assert.deepEqual(placeAlly(trio(), 'gertie', 3).map((m) => m.col), [3, 2, 1]);
});

test('a team is ready only with three allies and all nine slots filled', () => {
  assert.equal(isTeamReady(data, standardTeam()), true);
  assert.equal(isTeamReady(data, standardTeam().slice(0, 2)), false);
  assert.equal(isTeamReady(data, togglePart(data, standardTeam(), 'otis', 'leechHand')), false);
});

test('Quick Fill always makes a playable team and keeps earlier choices', () => {
  const start = placeAlly(togglePart(data, addAlly(data, [], 'myrtle'), 'myrtle', 'ramFist'), 'myrtle', 4);
  for (let i = 0; i < 200; i++) {
    const team = quickFill(data, start);
    assert.ok(isTeamReady(data, team));
    assert.deepEqual([team[0].ally, team[0].col, team[0].parts.arm], ['myrtle', 4, 'ramFist']);
    createBattle({ data, team, seed: 1 }); // throws if the team breaks a rule
  }
  assert.deepEqual(quickFill(data, standardTeam()), standardTeam());
});

test('a saved team is restored, and anything invalid is dropped', () => {
  assert.deepEqual(repairTeam(data, standardTeam()), standardTeam());
  for (const junk of [null, undefined, 'x', {}, [null, 5, { ally: 'nobody' }]]) {
    assert.deepEqual(repairTeam(data, junk), []);
  }
  const team = repairTeam(data, [
    { ally: 'gertie', col: 2, parts: { arm: 'ramFist', head: 'gone', back: 'owlSkull' } },
    { ally: 'otis', col: 2, parts: { arm: 'ramFist' } },
    { ally: 'otis', col: 3, parts: {} },
  ]);
  assert.deepEqual(team, [
    { ally: 'gertie', col: 2, parts: { arm: 'ramFist', head: null, back: null } },
    { ally: 'otis', col: 1, parts: { arm: null, head: null, back: null } },
  ]);
});

test('the battle remembers its team, for rematches and for drawing parts', () => {
  const state = createBattle({ data, team: standardTeam(), seed: 3 });
  assert.deepEqual(applyAction(state, { type: 'endTurn' }).state.team, standardTeam());
  assert.equal(unit(state, 'gertie').parts.arm, 'ramFist');
});

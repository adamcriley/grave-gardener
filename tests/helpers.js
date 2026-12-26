// Shared setup for the tests. Not a test file itself.
import { readFileSync } from 'node:fs';
import { applyAction, createBattle, getUnit } from '../src/rules/battle.js';

const FILES = ['rules', 'board', 'classes', 'allies', 'enemies', 'skills', 'parts', 'spells'];
export const data = Object.fromEntries(FILES.map((name) => [
  name, JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8')),
]));

export const RAT = 'boneRat-1';
export const WISP = 'gravewisp-2';
export const GOLEM = 'tombGolem-3';
export const ALLY_OF = { warrior: 'gertie', mage: 'clarence', rogue: 'otis', druid: 'myrtle' };

export const at = (col, row) => ({ col, row });
export const unit = getUnit;

export function standardTeam() {
  return [
    { ally: 'gertie', col: 1, parts: { arm: 'ramFist', head: 'houndSkull', back: 'thornCoat' } },
    { ally: 'clarence', col: 2, parts: { arm: 'drakeClaw', head: 'owlSkull', back: 'mothWings' } },
    { ally: 'otis', col: 3, parts: { arm: 'leechHand', head: 'wispSkull', back: 'tortoiseShell' } },
  ];
}

// Builds a small custom situation. Only the units listed are on the board:
//   scene({ gertie: [2, 3], [RAT]: [2, 2] }, { parts: { gertie: { arm: 'ramFist' } } })
// The board has no headstone or thorns unless they are asked for.
export function scene(positions, { parts = {}, headstones = [], thorns = [], hp = {}, seed = 1 } = {}) {
  const allies = Object.keys(data.allies);
  const wanted = allies.filter((id) => positions[id]);
  const others = allies.filter((id) => !positions[id]);
  const team = [...wanted, ...others].slice(0, 3)
    .map((ally, i) => ({ ally, col: i + 1, parts: parts[ally] }));

  const state = createBattle({ data, team, seed });
  state.units = state.units.filter((u) => positions[u.id]);
  for (const u of state.units) {
    u.pos = at(...positions[u.id]);
    if (hp[u.id]) u.hp = hp[u.id];
  }
  state.board.headstones = headstones.map((s) => at(...s));
  state.thorns = thorns.map((s) => ({ ...at(...s), hurts: 'all', rounds: null }));
  return state;
}

export const act = (state, action) => applyAction(state, action).state;
export const move = (state, unitId, to) => act(state, { type: 'move', unitId, to: at(...to) });
export const use = (state, unitId, slot, aim, extra) => act(state, {
  type: 'skill', unitId, slot, aim: aim && at(...aim), extra: extra && [at(...extra)],
});
export const cast = (state, spellId, ...targets) => act(state, { type: 'spell', spellId, targets });
export const undo = (state) => act(state, { type: 'undo' });
export const endTurn = (state) => act(state, { type: 'endTurn' });

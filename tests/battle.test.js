import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, canUndo, createBattle, getAims, getMoves } from '../src/rules/battle.js';
import { pick, random } from '../src/rules/random.js';
import { at, data, endTurn, GOLEM, RAT, scene, standardTeam, unit, use, WISP } from './helpers.js';

const newBattle = (seed = 1, team = standardTeam()) => createBattle({ data, team, seed });

test('the starting board matches the design doc', () => {
  const s = newBattle();
  assert.deepEqual([RAT, WISP, GOLEM].map((id) => unit(s, id).pos), [at(4, 1), at(1, 1), at(2, 1)]);
  assert.deepEqual([RAT, WISP, GOLEM].map((id) => [unit(s, id).hp, unit(s, id).move]), [[5, 3], [6, 2], [12, 1]]);
  assert.deepEqual(s.board.headstones, [at(3, 2)]);
  assert.deepEqual(s.thorns.map(({ col, row }) => at(col, row)), [at(1, 3), at(4, 3)]);
  assert.deepEqual(['gertie', 'clarence', 'otis'].map((id) => unit(s, id).pos), [at(1, 5), at(2, 5), at(3, 5)]);
});

test('you win when the last enemy falls, and the battle then stops', () => {
  const s = scene({ gertie: [2, 2], [RAT]: [2, 1] }, { hp: { [RAT]: 3 } });
  const { state, events } = applyAction(s, { type: 'skill', unitId: 'gertie', slot: 'basic', aim: at(2, 1) });
  assert.equal(state.result, 'win');
  assert.equal(events.filter((e) => e.type === 'battleEnd').length, 1);
  assert.throws(() => endTurn(state), /over/);
});

test('you lose when the last ally falls', () => {
  const s = scene({ otis: [2, 2], [GOLEM]: [2, 1] }, { hp: { otis: 2 } });
  assert.equal(endTurn(s).result, 'lose');
});

test('burn can win the battle at the end of the round', () => {
  const s = scene({ clarence: [2, 5], [GOLEM]: [2, 2] }, { hp: { [GOLEM]: 3 }, parts: { clarence: { arm: 'drakeClaw' } } });
  const after = endTurn(use(s, 'clarence', 'basic', [2, 2]));
  assert.equal(after.result, 'win');
});

test('if both sides fall at once, you win', () => {
  const s = scene(
    { gertie: [2, 2], [GOLEM]: [2, 1] },
    { hp: { gertie: 1, [GOLEM]: 2 }, parts: { gertie: { back: 'thornCoat' } } },
  );
  // Slam (3) gets past Block (2) and defeats her, while Thorn Coat defeats the Golem.
  s.rules.usualSkillChance = 1;
  const after = endTurn(use(s, 'gertie', 'utility'));
  assert.deepEqual([unit(after, 'gertie').hp, unit(after, GOLEM).hp, after.result], [0, 0, 'win']);
});

test('Quake still hits everyone when Thorn Coat defeats the Golem partway through', () => {
  const s = scene(
    { gertie: [2, 2], otis: [1, 1], [GOLEM]: [2, 1] },
    { hp: { [GOLEM]: 2 }, parts: { gertie: { back: 'thornCoat' } } },
  );
  s.rules.usualSkillChance = 0;
  const after = endTurn(use(s, 'gertie', 'utility'));
  assert.deepEqual([after.result, unit(after, 'otis').hp], ['win', 5]);
});

// ---- Full battles ----

// A simple robot player: does random legal things. It has its own dice so it
// does not disturb the battle's.
function randomAction(state, dice) {
  const options = [];
  for (const u of state.units.filter((x) => x.side === 'ally' && x.hp > 0)) {
    for (const bonus of [false, true]) {
      for (const m of getMoves(state, u.id, { bonus })) {
        options.push({ type: 'move', unitId: u.id, to: m.square, bonus });
      }
    }
    for (const slot of ['basic', 'area', 'utility']) {
      for (const aim of getAims(state, u.id, slot)) options.push({ type: 'skill', unitId: u.id, slot, aim });
    }
  }
  if (!state.spellUsed) {
    for (const u of state.units.filter((x) => x.hp > 0)) {
      options.push({ type: 'spell', spellId: u.side === 'enemy' ? 'graveGrasp' : 'restitch', targets: [u.id] });
    }
  }
  if (canUndo(state)) options.push({ type: 'undo' });
  if (options.length === 0 || random(dice) < 0.1) return { type: 'endTurn' };
  return pick(dice, options);
}

function checkBoard(state) {
  const alive = state.units.filter((u) => u.hp > 0);
  const squares = alive.map((u) => `${u.pos.col},${u.pos.row}`);
  assert.equal(new Set(squares).size, squares.length, 'two units share a square');
  for (const u of alive) {
    assert.ok(u.hp <= u.maxHp && u.pos.col >= 1 && u.pos.col <= 4 && u.pos.row >= 1 && u.pos.row <= 5);
    assert.ok(!(u.pos.col === 3 && u.pos.row === 2), 'a unit is on the headstone');
  }
  for (const u of state.units.filter((x) => x.hp <= 0)) assert.deepEqual([u.hp, u.pos], [0, null]);
}

function playRandomly(seed, { saveAndLoad = false } = {}) {
  const dice = { rng: seed * 7919 };
  // Vary the team too, so every ally and part takes part.
  const shuffled = (list) => {
    const rest = [...list];
    return list.map(() => rest.splice(Math.floor(random(dice) * rest.length), 1)[0]);
  };
  const partsFor = (slot) => shuffled(Object.keys(data.parts).filter((p) => data.parts[p].slot === slot));
  const [arms, heads, backs] = ['arm', 'head', 'back'].map(partsFor);
  const cols = shuffled([1, 2, 3, 4]);
  const team = shuffled(Object.keys(data.allies)).slice(0, 3).map((ally, i) => ({
    ally, col: cols[i], parts: { arm: arms[i], head: heads[i], back: backs[i] },
  }));

  let state = newBattle(seed, team);
  for (let i = 0; i < 5000 && !state.result; i++) {
    state = applyAction(state, randomAction(state, dice)).state;
    if (saveAndLoad) state = JSON.parse(JSON.stringify(state));
    checkBoard(state);
  }
  return state;
}

test('300 random battles all finish without breaking a rule', () => {
  const results = { win: 0, lose: 0 };
  for (let seed = 1; seed <= 300; seed++) {
    const { result } = playRandomly(seed);
    assert.ok(result, `battle ${seed} never ended`);
    results[result] += 1;
  }
  assert.ok(results.win > 0 && results.lose > 0, 'both endings should be possible');
});

test('the same seed and actions replay exactly, even through save and load', () => {
  for (let seed = 1; seed <= 20; seed++) {
    assert.deepEqual(playRandomly(seed), playRandomly(seed, { saveAndLoad: true }));
  }
});

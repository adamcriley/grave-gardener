// All 9 parts on all 4 classes: 36 combinations.
// Each class gets a small setup for its basic, area and utility skill, and
// every part in that slot is then tested against the same setup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, getMoves } from '../src/rules/battle.js';
import { applyPart } from '../src/rules/parts.js';
import {
  act, ALLY_OF, at, data, endTurn, GOLEM, move, RAT, scene, standardTeam, undo, unit, use, WISP,
} from './helpers.js';

const CLASSES = Object.keys(ALLY_OF);
const hp = (state, id) => unit(state, id).hp;
const CLASS_DAMAGE = { warrior: 3, mage: 2, rogue: 2, druid: 2 };

// The user stands at (2,4) with the Golem directly above it at (2,3).
function basicAttack(classId, arm, options = {}) {
  const who = ALLY_OF[classId];
  const s = scene({ [who]: [2, 4], [GOLEM]: [2, 3], ...options.others }, {
    ...options, parts: { [who]: { arm } },
  });
  return use(s, who, 'basic', [2, 3]);
}

// An aim for each area skill that covers (2,3) from (2,4), and one extra
// square that touches the pattern but is not inside it.
const AREA = {
  warrior: { aim: [2, 3], extra: [2, 2] }, // covers 1,3 2,3 3,3
  mage: { aim: [2, 3], extra: [1, 2] }, //    covers 2,3 and its four neighbours
  rogue: { aim: null, extra: [2, 2] }, //     covers 2,3 1,4 3,4 2,5
  druid: { aim: [2, 2], extra: [1, 2] }, //   covers 2,2 3,2 2,3 3,3
};

const UTILITY_AIM = { warrior: null, mage: [2, 5], rogue: null, druid: [2, 4] };

for (const classId of CLASSES) {
  const who = ALLY_OF[classId];
  const normal = CLASS_DAMAGE[classId];

  test(`Drake Claw on ${classId}: burns this round and the next`, () => {
    let s = basicAttack(classId, 'drakeClaw');
    assert.equal(hp(s, GOLEM), 12 - normal);
    s = endTurn(s);
    assert.equal(hp(s, GOLEM), 11 - normal);
    s = endTurn(s);
    assert.equal(hp(s, GOLEM), 10 - normal);
    assert.equal(hp(endTurn(s), GOLEM), 10 - normal);
  });

  test(`Ram Fist on ${classId}: shoves 1 square directly away`, () => {
    const s = basicAttack(classId, 'ramFist');
    assert.deepEqual(unit(s, GOLEM).pos, at(2, 2));
    assert.equal(hp(s, GOLEM), 12 - normal);
  });

  test(`Leech Hand on ${classId}: regains 1 health`, () => {
    assert.equal(hp(basicAttack(classId, 'leechHand', { hp: { [who]: 3 } }), who), 4);
    const max = unit(basicAttack(classId, 'leechHand'), who);
    assert.equal(max.hp, max.maxHp, 'never above full health');
  });

  test(`Owl Skull on ${classId}: 1 extra square touching the pattern`, () => {
    const { aim, extra } = AREA[classId];
    const s = scene({ [who]: [2, 4], [GOLEM]: extra, [RAT]: [4, 1] }, { parts: { [who]: { head: 'owlSkull' } } });
    assert.equal(hp(use(s, who, 'area', aim), GOLEM), 12, 'outside the normal pattern');
    assert.ok(hp(use(s, who, 'area', aim, extra), GOLEM) < 12);
    assert.throws(() => use(s, who, 'area', aim, [4, 1]), /must touch/);
    assert.throws(() => use(s, who, 'area', aim, [2, 3]), /must touch/, 'already covered');
    const without = scene({ [who]: [2, 4], [GOLEM]: extra });
    assert.throws(() => use(without, who, 'area', aim, extra), /cannot add/);
  });

  test(`Hound Skull on ${classId}: no cooldown after defeating an enemy`, () => {
    const { aim } = AREA[classId];
    const parts = { [who]: { head: 'houndSkull' } };
    const kill = scene({ [who]: [2, 4], [RAT]: [2, 3], [GOLEM]: [4, 1] }, { parts, hp: { [RAT]: 1 } });
    assert.equal(unit(use(kill, who, 'area', aim), who).cooldowns.area, undefined);
    const noKill = scene({ [who]: [2, 4], [GOLEM]: [2, 3] }, { parts });
    assert.equal(unit(use(noKill, who, 'area', aim), who).cooldowns.area, 2);
  });

  test(`Wisp Skull on ${classId}: enemies hit move 1 less, for one turn`, () => {
    const { aim } = AREA[classId];
    const s = scene({ [who]: [2, 4], [GOLEM]: [2, 3] }, { parts: { [who]: { head: 'wispSkull' } } });
    const hit = use(s, who, 'area', aim);
    assert.equal(unit(hit, GOLEM).status.slow, 1);
    const fled = move(hit, who, classId === 'rogue' ? [4, 5] : [3, 5]);
    const after = endTurn(fled);
    assert.deepEqual(unit(after, GOLEM).pos, at(2, 3), 'move 1 - 1 = 0');
    assert.equal(unit(after, GOLEM).status.slow, undefined);
    assert.notDeepEqual(unit(endTurn(after), GOLEM).pos, at(2, 3), 'moves again next turn');
  });

  test(`Moth Wings on ${classId}: 1 extra square after the skill, on top of the move`, () => {
    const parts = { [who]: { back: 'mothWings' } };
    let s = scene({ [who]: [2, 4], [GOLEM]: [4, 1] }, { parts });
    const bonus = (state, [col, row]) => act(state, {
      type: 'move', unitId: who, to: at(col, row), bonus: true,
    });
    assert.throws(() => bonus(s, [1, 4]), /no move left/, 'not before the skill');
    s = use(s, who, 'utility', UTILITY_AIM[classId]);
    const { pos } = unit(s, who);
    assert.ok(getMoves(s, who, { bonus: true }).every((m) => m.steps === 1));
    const stepped = bonus(s, [pos.col - 1, pos.row]);
    assert.throws(() => bonus(stepped, [pos.col, pos.row]), /no move left/);
    assert.deepEqual(undo(stepped), s, 'the extra step can be undone');
    move(stepped, who, [pos.col, pos.row]); // the normal move is still available
    assert.equal(unit(endTurn(s), who).bonusMove, 0, 'an unused step is lost');
  });

  test(`Tortoise Shell on ${classId}: only the next hit deals 2 less`, () => {
    // Bolt deals 2 and Flare 1, so either one is reduced to 0.
    const s = scene({ [who]: [2, 4], [WISP]: [2, 1] }, { parts: { [who]: { back: 'tortoiseShell' } } });
    let after = use(s, who, 'utility', UTILITY_AIM[classId]);
    assert.equal(unit(after, who).status.shell, 2);
    const full = unit(after, who).maxHp;
    for (let i = 0; i < 6 && unit(after, who).status.shell; i++) {
      assert.equal(hp(after, who), full);
      after = endTurn(after);
    }
    assert.equal(unit(after, who).status.shell, undefined, 'used up');
    assert.equal(hp(after, who), full);
    assert.ok(hp(endTurn(after), who) < full, 'the hit after that hurts');
  });

  test(`Thorn Coat on ${classId}: adjacent attackers take 2`, () => {
    const parts = { [who]: { back: 'thornCoat' } };
    const [col, row] = UTILITY_AIM[classId] ?? [2, 4];
    const s = scene({ [who]: [2, 4], [GOLEM]: [col - 1, row] }, { parts });
    // Otis vanishes, so only the Golem's Quake can still hit him. It does.
    const after = endTurn(use(s, who, 'utility', UTILITY_AIM[classId]));
    assert.equal(hp(after, GOLEM), 10);
    assert.equal(unit(after, who).status.thornCoat, undefined, 'ends before the next turn');
    assert.equal(hp(endTurn(after), GOLEM), 10);
  });
}

// ---- Details of individual parts ----
test('burn resets instead of stacking', () => {
  let s = endTurn(basicAttack('warrior', 'drakeClaw')); // 12 - 3 - 1 = 8
  const { pos } = unit(s, GOLEM);
  s = use(s, 'gertie', 'basic', [pos.col, pos.row]); // 5, and the count restarts
  s = endTurn(s);
  assert.equal(hp(s, GOLEM), 4);
  s = endTurn(s);
  assert.equal(hp(s, GOLEM), 3);
  assert.equal(hp(endTurn(s), GOLEM), 3);
});

test('shove works from a distance: a Mage pushes from 3 squares away', () => {
  const s = scene({ clarence: [2, 5], [GOLEM]: [2, 2] }, { parts: { clarence: { arm: 'ramFist' } } });
  assert.deepEqual(unit(use(s, 'clarence', 'basic', [2, 2]), GOLEM).pos, at(2, 1));
});

test('shoving into the edge or a headstone deals 1 extra', () => {
  const s = scene({ gertie: [2, 2], [GOLEM]: [2, 1] }, { parts: { gertie: { arm: 'ramFist' } } });
  const after = use(s, 'gertie', 'basic', [2, 1]);
  assert.equal(hp(after, GOLEM), 8);
  assert.deepEqual(unit(after, GOLEM).pos, at(2, 1));
  assert.equal(hp(basicAttack('warrior', 'ramFist', { headstones: [[2, 2]] }), GOLEM), 8);
});

test('shoving into a unit deals 1 to both, even if it is an ally', () => {
  const enemies = basicAttack('mage', 'ramFist', { others: { [RAT]: [2, 2] } });
  assert.deepEqual([hp(enemies, GOLEM), hp(enemies, RAT)], [9, 4]);
  // Otis is opposite, so this also flanks: 3 + 1 + 1 collision.
  const friendly = basicAttack('warrior', 'ramFist', { others: { otis: [2, 2] } });
  assert.deepEqual([hp(friendly, GOLEM), hp(friendly, 'otis')], [7, 6]);
});

test('shoving into thorns deals 2 extra', () => {
  assert.equal(hp(basicAttack('warrior', 'ramFist', { thorns: [[2, 2]] }), GOLEM), 7);
});

test('Block and Tortoise Shell stack', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = scene({ gertie: [2, 2], [GOLEM]: [2, 1] }, { seed, parts: { gertie: { back: 'tortoiseShell' } } });
    assert.equal(hp(endTurn(use(s, 'gertie', 'utility')), 'gertie'), 10);
  }
});

test('Tortoise Shell ignores thorns: they are not a hit', () => {
  const s = scene(
    { gertie: [2, 2], [GOLEM]: [4, 5] },
    { thorns: [[1, 2]], parts: { gertie: { back: 'tortoiseShell' } } },
  );
  const after = move(use(s, 'gertie', 'utility'), 'gertie', [1, 2]);
  assert.equal(hp(after, 'gertie'), 8);
  assert.equal(unit(after, 'gertie').status.shell, 2);
});

test('Thorn Coat does nothing to an attacker that is not adjacent', () => {
  const s = scene({ gertie: [2, 5], [WISP]: [2, 2] }, { parts: { gertie: { back: 'thornCoat' } } });
  const after = endTurn(use(s, 'gertie', 'utility'));
  assert.ok(unit(after, WISP).hp === 6);
});

test('Owl Skull on Briar Patch also plants thorns on the extra square', () => {
  const s = scene({ myrtle: [2, 4], [GOLEM]: [4, 1] }, { parts: { myrtle: { head: 'owlSkull' } } });
  assert.equal(use(s, 'myrtle', 'area', [2, 2], [1, 2]).thorns.length, 5);
});

test('a part changes a copy, never the original skill data', () => {
  const before = structuredClone(data.skills.attack);
  const changed = applyPart(data.skills.attack, data.parts.ramFist);
  assert.equal(changed.effects.length, 1);
  assert.deepEqual(data.skills.attack, before);
});

test('a team cannot use the same part or ally twice, or put a part in the wrong slot', () => {
  const build = (edit) => {
    const team = standardTeam();
    edit(team);
    return () => createBattle({ data, team, seed: 1 });
  };
  build(() => {})(); // the unedited team is fine
  assert.throws(build((t) => { t[1].parts.arm = 'ramFist'; }), /only one copy/);
  assert.throws(build((t) => { t[1].ally = 'gertie'; }), /only once/);
  assert.throws(build((t) => { t[1].col = 1; }), /same square/);
  assert.throws(build((t) => { t[0].parts = { arm: 'owlSkull' }; t[1].parts = {}; }), /does not fit/);
  assert.throws(build((t) => { t.pop(); }), /needs 3/);
});

// Everything that changes a unit: damage, healing, walking, shoving, effects.
// These functions edit the state they are given. That is safe because
// battle.js always hands them a fresh copy. Each records what happened in
// `events`, which the screen will later use for animations.
import {
  add, distance, hasThornsFor, isEmpty, isHeadstone, living, same, straightDirection, unitAt,
} from './grid.js';
import { patternSquares } from './targeting.js';

export function dealDamage(state, events, unit, amount, cause) {
  if (unit.hp <= 0 || amount <= 0) return 0;
  const dealt = Math.min(unit.hp, amount);
  unit.hp -= dealt;
  events.push({ type: 'damage', unitId: unit.id, amount, cause });
  if (unit.hp === 0) {
    unit.pos = null;
    events.push({ type: 'defeat', unitId: unit.id });
  }
  return dealt;
}

export function heal(state, events, unit, amount) {
  const healed = Math.min(amount, unit.maxHp - unit.hp);
  if (unit.hp <= 0 || healed <= 0) return;
  unit.hp += healed;
  events.push({ type: 'heal', unitId: unit.id, amount: healed });
}

// Call after a unit steps, is shoved or teleports onto a square.
function enterSquare(state, events, unit) {
  if (hasThornsFor(state, unit, unit.pos)) {
    dealDamage(state, events, unit, state.rules.thornDamage, 'thorns');
  }
}

export function walk(state, events, unit, path) {
  if (path.length === 0) return;
  // Recorded first so events read in order: the walk, then any thorn damage.
  const walked = [];
  events.push({ type: 'move', unitId: unit.id, from: unit.pos, path: walked });
  for (const square of path) {
    unit.pos = square;
    walked.push(square);
    enterSquare(state, events, unit);
    if (unit.hp <= 0) break;
  }
}

// A hit is damage from a skill. Block, Tortoise Shell and Thorn Coat react to
// hits only, not to thorns, burn or shove damage.
// `origin` is where the user stood, in case Thorn Coat defeats it partway through.
function hit(state, events, user, origin, target, amount) {
  const adjacent = distance(origin, target.pos) === 1;
  const { guard, shell, thornCoat } = target.status;
  delete target.status.shell; // used up by this hit
  const dealt = dealDamage(state, events, target, amount - (guard ?? 0) - (shell ?? 0), 'hit');
  if (thornCoat && adjacent) dealDamage(state, events, user, thornCoat, 'thornCoat');
  return dealt;
}

function shove(state, events, target, direction, amount) {
  for (let i = 0; i < amount && target.hp > 0; i++) {
    const to = add(target.pos, direction);
    if (isEmpty(state, to)) {
      events.push({ type: 'shove', unitId: target.id, from: target.pos, to });
      target.pos = to;
      enterSquare(state, events, target);
      continue;
    }
    const other = unitAt(state, to);
    dealDamage(state, events, target, state.rules.collisionDamage, 'collision');
    if (other) dealDamage(state, events, other, state.rules.collisionDamage, 'collision');
    return;
  }
}

export function flankBonus(state, user, target, skill) {
  if (!skill.flankBonus || distance(user.pos, target.pos) !== 1) return 0;
  const opposite = add(target.pos, straightDirection(user.pos, target.pos));
  const partner = unitAt(state, opposite);
  return partner && partner.side === user.side ? skill.flankBonus : 0;
}

const TARGET_EFFECTS = {
  burn: (state, events, target, effect) => {
    target.status.burn = { damage: effect.damage, rounds: effect.rounds };
  },
  slow: (state, events, target, effect) => {
    target.status.slow = effect.amount;
  },
  shove: (state, events, target, effect, direction) => {
    shove(state, events, target, direction, effect.amount);
  },
};

const USER_EFFECTS = {
  guard: (state, events, user, effect) => { user.status.guard = effect.amount; },
  shell: (state, events, user, effect) => { user.status.shell = effect.amount; },
  thornCoat: (state, events, user, effect) => { user.status.thornCoat = effect.amount; },
  vanish: (state, events, user) => { user.status.vanished = true; },
  bonusMove: (state, events, user, effect) => { user.bonusMove = effect.amount; },
  leech: (state, events, user, effect, { dealt }) => {
    if (dealt > 0) heal(state, events, user, effect.amount);
  },
  teleport: (state, events, user, effect, { aim }) => {
    events.push({ type: 'teleport', unitId: user.id, from: user.pos, to: aim });
    user.pos = { col: aim.col, row: aim.row };
    enterSquare(state, events, user);
  },
  retreat: () => {}, // an enemy choice, so enemies.js handles it
};

function plantThorns(state, squares, effect, user) {
  const hurts = user.side === 'ally' ? 'enemy' : 'ally';
  for (const square of squares) {
    if (isHeadstone(state, square)) continue;
    // Replace older temporary thorns here, so a new patch resets the count.
    state.thorns = state.thorns.filter((t) => t.rounds === null || !same(t, square));
    state.thorns.push({ col: square.col, row: square.row, hurts, rounds: effect.rounds });
  }
}

// Carries out a skill that has already been checked as legal.
// Returns { defeated }: how many opponents it defeated.
export function performSkill(state, events, user, skill, aim, extra = []) {
  events.push({ type: 'skill', unitId: user.id, skillId: skill.id, aim: aim ?? null });
  const origin = user.pos;
  const squares = [...patternSquares(state, skill, origin, aim), ...extra];

  // Choose everyone struck before any damage, so deaths cannot change the list.
  const struck = skill.damage
    ? living(state).filter((u) => u.side !== user.side && squares.some((s) => same(s, u.pos)))
    : [];
  const effectsOn = (who) => skill.effects.filter((e) => e.on === who);
  let dealt = 0;

  for (const target of struck) {
    const direction = straightDirection(origin, target.pos);
    dealt += hit(state, events, user, origin, target, skill.damage + flankBonus(state, user, target, skill));
    for (const effect of effectsOn('target')) {
      if (target.hp > 0) TARGET_EFFECTS[effect.type](state, events, target, effect, direction);
    }
  }

  if (skill.heal) heal(state, events, unitAt(state, aim), skill.heal);
  for (const effect of effectsOn('squares')) plantThorns(state, squares, effect, user);
  for (const effect of effectsOn('user')) {
    if (user.hp > 0) USER_EFFECTS[effect.type](state, events, user, effect, { aim, dealt });
  }
  return { defeated: struck.filter((u) => u.hp <= 0).length };
}

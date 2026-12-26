// How enemies decide what to do. Each turn: pick a target, pick a skill that
// can hit it, walk to the closest square for that skill, then use it.
import { allSquares, distance, findRoutes, isHeadstone, key, living } from './grid.js';
import { performSkill, walk } from './combat.js';
import { isAreaSkill, wouldHit } from './targeting.js';
import { chance, pick } from './random.js';

const ANY_DISTANCE = Infinity;

export function moveAllowance(unit, base = unit.move) {
  return unit.status.rooted ? 0 : Math.max(0, base - (unit.status.slow ?? 0));
}

// The items with the lowest score (more than one if tied).
function lowest(items, score) {
  const best = Math.min(...items.map(score));
  return items.filter((item) => score(item) === best);
}

// Every { route, slot } from which this enemy could hit the target. Routes with
// thorns are considered only when no thorn-free route leads to an attack.
function findAttacks(state, enemy, target) {
  for (const avoidThorns of [true, false]) {
    const attacks = [];
    for (const route of findRoutes(state, enemy, ANY_DISTANCE, { avoidThorns }).values()) {
      for (const [slot, skill] of Object.entries(enemy.skills)) {
        if (wouldHit(state, enemy, skill, route.square, target)) attacks.push({ route, slot });
      }
    }
    if (attacks.length > 0) return attacks;
  }
  return [];
}

const attacksThisTurn = (state, enemy, target) =>
  findAttacks(state, enemy, target).filter((a) => a.route.steps <= moveAllowance(enemy));

function chooseTarget(state, enemy, targets) {
  const nearest = pick(state, lowest(targets, (t) => distance(enemy.pos, t.pos)));
  const others = targets.filter(
    (t) => t !== nearest && attacksThisTurn(state, enemy, t).length > 0,
  );
  if (others.length > 0 && chance(state, state.rules.otherTargetChance)) return pick(state, others);
  return nearest;
}

function chooseSkillSlot(state, slots) {
  if (slots.length === 1) return slots[0];
  return chance(state, state.rules.usualSkillChance) ? 'usual' : 'other';
}

function useSkill(state, events, enemy, slot, aim) {
  const skill = enemy.skills[slot];
  const seen = (state.seenSkills[enemy.typeId] ??= []);
  if (!seen.includes(slot)) seen.push(slot);
  performSkill(state, events, enemy, skill, aim);
  const retreatEffect = skill.effects.find((e) => e.type === 'retreat');
  if (retreatEffect && enemy.hp > 0) retreat(state, events, enemy, retreatEffect.amount);
}

// Nip and Run: go as far from the nearest ally as possible, avoiding thorns.
function retreat(state, events, enemy, amount) {
  const allies = living(state, 'ally');
  if (allies.length === 0) return;
  const gap = (route) => Math.min(...allies.map((a) => distance(route.square, a.pos)));
  const routes = findRoutes(state, enemy, moveAllowance(enemy, amount), { avoidThorns: true });
  const farthest = lowest([...routes.values()], (route) => -gap(route));
  walk(state, events, enemy, pick(state, lowest(farthest, (route) => route.steps)).path);
}

// Steps from every square to `goal`, going around headstones but through units.
function stepsTo(state, goal) {
  const steps = new Map([[key(goal), 0]]);
  const queue = [goal];
  for (const square of queue) {
    for (const next of allSquares(state)) {
      if (distance(square, next) !== 1 || isHeadstone(state, next) || steps.has(key(next))) continue;
      steps.set(key(next), steps.get(key(square)) + 1);
      queue.push(next);
    }
  }
  return steps;
}

// Used when other units completely block the way to any attack.
function moveCloser(state, events, enemy, target) {
  const steps = stepsTo(state, target.pos);
  const routes = findRoutes(state, enemy, moveAllowance(enemy), { avoidThorns: true });
  const closest = lowest([...routes.values()], (route) => steps.get(key(route.square)));
  walk(state, events, enemy, pick(state, lowest(closest, (route) => route.steps)).path);
}

export function takeEnemyTurn(state, events, enemy) {
  const allies = living(state, 'ally');
  const targets = allies.filter((a) => !a.status.vanished);

  // Everyone left has vanished: stay put, and use an area skill only if it already reaches.
  if (targets.length === 0) {
    const slot = Object.keys(enemy.skills).find((s) => isAreaSkill(enemy.skills[s])
      && allies.some((a) => wouldHit(state, enemy, enemy.skills[s], enemy.pos, a)));
    if (slot) useSkill(state, events, enemy, slot, null);
    return;
  }

  const target = chooseTarget(state, enemy, targets);
  const now = attacksThisTurn(state, enemy, target);

  if (now.length > 0) {
    const slot = chooseSkillSlot(state, [...new Set(now.map((a) => a.slot))]);
    const options = lowest(now.filter((a) => a.slot === slot), (a) => a.route.steps);
    walk(state, events, enemy, pick(state, options).route.path);
    if (enemy.hp > 0) useSkill(state, events, enemy, slot, target.pos);
    return;
  }

  // Too far to attack this turn: walk part of the shortest route.
  const later = findAttacks(state, enemy, target);
  if (later.length > 0) {
    const { route } = pick(state, lowest(later, (a) => a.route.steps));
    walk(state, events, enemy, route.path.slice(0, moveAllowance(enemy)));
  } else {
    moveCloser(state, events, enemy, target);
  }
}

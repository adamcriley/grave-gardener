// The front door to the rules. A screen (or a test) needs only this file:
//   createBattle(...)          makes the starting state
//   applyAction(state, action) returns { state, events } after one player action
//
// State is plain data, so it can be saved as JSON. applyAction never changes
// the state it is given. It works on a copy, and throws a RuleError if the
// action is not allowed.
//
// Actions (squares are { col, row }):
//   { type: 'move', unitId, to }              add bonus: true for the Moth Wings step
//   { type: 'skill', unitId, slot, aim }      slot is basic, area or utility
//                                             add extra: [square] for Owl Skull
//   { type: 'spell', spellId, targets: [unitId, ...] }
//   { type: 'undo' }
//   { type: 'endTurn' }
import { findRoutes, includes, isEmpty, key, living } from './grid.js';
import { buildSkills } from './parts.js';
import { canAim, extraSquareChoices, legalAims, patternSquares } from './targeting.js';
import { dealDamage, heal, performSkill, walk } from './combat.js';
import { takeEnemyTurn } from './enemies.js';

export class RuleError extends Error {}

function check(condition, message) {
  if (!condition) throw new RuleError(message);
}

// ---- Setting up ----

// data: every JSON file, keyed by file name.
// team: [{ ally: 'gertie', parts: { arm, head, back }, col: 1 }, ...]
export function createBattle({ data, team, seed }) {
  const { board, rules } = data;
  check(Number.isInteger(seed), 'The seed must be a whole number');
  check(team.length === rules.teamSize, `A team needs ${rules.teamSize} allies`);
  checkNoRepeats(team.map((m) => m.ally), 'Each ally can be picked only once');
  checkNoRepeats(team.map((m) => m.col), 'Two allies cannot start on the same square');
  checkNoRepeats(
    team.flatMap((m) => Object.values(m.parts ?? {})).filter(Boolean),
    'There is only one copy of each part',
  );

  const allies = team.map(({ ally, parts = {}, col }) => {
    check(data.allies[ally], `Unknown ally: ${ally}`);
    check(Number.isInteger(col) && col >= 1 && col <= board.cols, 'Allies start on the board');
    const { name, class: classId } = data.allies[ally];
    const { health, move } = data.classes[classId];
    return makeUnit({
      id: ally, typeId: classId, side: 'ally', name, health, move, parts,
      skills: buildSkills(data, classId, parts), pos: { col, row: board.allyRow },
    });
  });

  const enemies = board.enemies.map(({ enemy, col, row }, index) => {
    const { name, health, move, skills } = data.enemies[enemy];
    return makeUnit({
      id: `${enemy}-${index + 1}`, typeId: enemy, side: 'enemy', name, health, move,
      skills: Object.fromEntries(
        Object.entries(skills).map(([slot, id]) => [slot, { id, ...data.skills[id] }]),
      ),
      pos: { col, row },
    });
  });

  return structuredClone({
    seed,
    team, // as it was chosen, for rematches
    rng: seed,
    round: 1,
    result: null, // becomes 'win' or 'lose'
    rules,
    board: { cols: board.cols, rows: board.rows, headstones: board.headstones },
    thorns: board.thorns.map((t) => ({ ...t, hurts: 'all', rounds: null })), // null = permanent
    units: [...allies, ...enemies],
    spells: data.spells,
    spellUsed: false,
    seenSkills: {}, // which enemy skills the player has seen used
    undo: [],
  });
}

function checkNoRepeats(list, message) {
  check(new Set(list).size === list.length, message);
}

function makeUnit({ health, ...rest }) {
  return {
    ...rest, hp: health, maxHp: health, moved: false, acted: false, bonusMove: 0, cooldowns: {}, status: {},
  };
}

// ---- Player actions ----

const ACTIONS = { move, skill: useSkill, spell: castSpell, undo, endTurn };

export function applyAction(state, action) {
  check(!state.result, 'The battle is over');
  check(Object.hasOwn(ACTIONS, action.type), `Unknown action: ${action.type}`);
  const next = structuredClone(state);
  const events = [];
  ACTIONS[action.type](next, events, action);
  checkForEnd(next, events);
  return { state: next, events };
}

export function getUnit(state, unitId) {
  const unit = state.units.find((u) => u.id === unitId);
  check(unit, `Unknown unit: ${unitId}`);
  return unit;
}

function getActiveAlly(state, unitId) {
  const unit = getUnit(state, unitId);
  check(unit.side === 'ally' && unit.hp > 0, 'Choose an ally still on the board');
  return unit;
}

function move(state, events, { unitId, to, bonus = false }) {
  const unit = getActiveAlly(state, unitId);
  check(bonus ? unit.bonusMove > 0 : !unit.moved, `${unit.name} has no move left`);
  const route = findRoutes(state, unit, bonus ? unit.bonusMove : unit.move).get(key(to));
  check(route && route.steps > 0, `${unit.name} cannot reach that square`);

  const undoStep = { unitId, from: unit.pos, moved: unit.moved, bonusMove: unit.bonusMove };
  const hpBefore = unit.hp;
  if (bonus) unit.bonusMove = 0;
  else unit.moved = true;
  walk(state, events, unit, route.path);
  if (unit.hp === hpBefore) {
    state.undo.push(undoStep);
  } else {
    // A move that hurt cannot be undone, and neither can this unit's step before it.
    state.undo = state.undo.filter((step) => step.unitId !== unitId);
  }
}

function undo(state, events) {
  check(state.undo.length > 0, 'There is no move to undo');
  const { unitId, from, moved, bonusMove } = state.undo.pop();
  check(isEmpty(state, from), 'Another unit is standing on that square');
  const unit = getUnit(state, unitId);
  Object.assign(unit, { pos: from, moved, bonusMove });
  events.push({ type: 'undo', unitId, to: from });
}

function useSkill(state, events, { unitId, slot, aim, extra = [] }) {
  const unit = getActiveAlly(state, unitId);
  const skill = unit.skills[slot];
  check(skill, `Unknown skill slot: ${slot}`);
  check(!unit.acted, `${unit.name} has already used a skill`);
  check(!unit.cooldowns[slot], `${skill.name} is not ready yet`);
  check(canAim(state, unit, skill, aim), `${skill.name} cannot be aimed there`);
  checkExtraSquares(state, unit, skill, aim, extra);

  unit.acted = true;
  state.undo = [];
  const { defeated } = performSkill(state, events, unit, skill, aim, extra);
  // The count drops by 1 as each round ends, including this one. So +1 makes a
  // cooldown of 1 cover the whole of the next turn.
  const refreshed = skill.noCooldownOnDefeat && defeated > 0;
  if (skill.cooldown > 0 && !refreshed) unit.cooldowns[slot] = skill.cooldown + 1;
}

function checkExtraSquares(state, unit, skill, aim, extra) {
  check(extra.length <= (skill.extraSquares ?? 0), `${skill.name} cannot add that many squares`);
  const squares = patternSquares(state, skill, unit.pos, aim);
  for (const square of extra) {
    check(includes(extraSquareChoices(state, squares), square), 'The extra square must touch the pattern');
    squares.push(square);
  }
}

const SPELL_EFFECTS = {
  root: (state, events, effect, [target]) => { target.status.rooted = true; },
  heal: (state, events, effect, [target]) => heal(state, events, target, effect.amount),
  swap: (state, events, effect, [a, b]) => { [a.pos, b.pos] = [b.pos, a.pos]; }, // no thorns
};

function castSpell(state, events, { spellId, targets }) {
  check(!state.spellUsed, 'The necromancer has already cast a spell this battle');
  check(Object.hasOwn(state.spells, spellId), `Unknown spell: ${spellId}`);
  const spell = state.spells[spellId];
  check(targets.length === spell.targets.length, `${spell.name} needs ${spell.targets.length} target(s)`);
  checkNoRepeats(targets, 'Choose two different units');
  const units = targets.map((id) => getUnit(state, id));
  units.forEach((unit, i) => {
    check(unit.hp > 0, 'That unit has left the board');
    check(['any', unit.side].includes(spell.targets[i]), `${spell.name} cannot target ${unit.name}`);
  });

  state.spellUsed = true;
  state.undo = [];
  events.push({ type: 'spell', spellId, targets });
  SPELL_EFFECTS[spell.effect.type](state, events, spell.effect, units);
}

// ---- Enemies act, then the round ends ----

function endTurn(state, events) {
  state.undo = [];
  for (const enemy of living(state, 'enemy')) {
    if (enemy.hp <= 0) continue; // fell earlier in this same phase
    takeEnemyTurn(state, events, enemy);
    delete enemy.status.rooted;
    delete enemy.status.slow;
    if (checkForEnd(state, events)) return;
  }
  endRound(state, events);
}

function endRound(state, events) {
  for (const unit of living(state)) {
    const { burn } = unit.status;
    if (!burn) continue;
    dealDamage(state, events, unit, burn.damage, 'burn');
    burn.rounds -= 1;
    if (burn.rounds === 0) delete unit.status.burn;
  }

  for (const thorns of state.thorns) {
    if (thorns.rounds !== null) thorns.rounds -= 1;
  }
  state.thorns = state.thorns.filter((t) => t.rounds !== 0);

  for (const unit of living(state, 'ally')) {
    Object.assign(unit, { moved: false, acted: false, bonusMove: 0 });
    for (const slot of Object.keys(unit.cooldowns)) {
      unit.cooldowns[slot] -= 1;
      if (unit.cooldowns[slot] === 0) delete unit.cooldowns[slot];
    }
    // These last until the ally's next turn, which is about to start.
    // Tortoise Shell is missing on purpose: it waits for the next hit.
    delete unit.status.guard;
    delete unit.status.thornCoat;
    delete unit.status.vanished;
  }

  if (checkForEnd(state, events)) return;
  state.round += 1;
  events.push({ type: 'roundStart', round: state.round });
}

// Checking enemies first means that if both sides fall at once, the player wins.
function checkForEnd(state, events) {
  if (state.result) return true;
  if (living(state, 'enemy').length === 0) state.result = 'win';
  else if (living(state, 'ally').length === 0) state.result = 'lose';
  if (!state.result) return false;
  state.undo = [];
  events.push({ type: 'battleEnd', result: state.result });
  return true;
}

// ---- Questions a screen can ask ----

// { square, path, steps, thorns } for every square an ally can move to now.
export function getMoves(state, unitId, { bonus = false } = {}) {
  const unit = getActiveAlly(state, unitId);
  const steps = bonus ? unit.bonusMove : (unit.moved ? 0 : unit.move);
  return [...findRoutes(state, unit, steps).values()].filter((r) => r.steps > 0);
}

// False if there is nothing to undo, or someone now stands on the starting square.
export function canUndo(state) {
  return state.undo.length > 0 && isEmpty(state, state.undo.at(-1).from);
}

// Every square the ally could aim this skill at now; empty if it is not ready.
export function getAims(state, unitId, slot) {
  const unit = getActiveAlly(state, unitId);
  if (unit.acted || unit.cooldowns[slot]) return [];
  return legalAims(state, unit, unit.skills[slot]);
}

// Every unit that can be the next target of a spell, given those already chosen.
export function getSpellTargets(state, spellId, chosen = []) {
  const wanted = state.spells[spellId].targets[chosen.length];
  if (state.spellUsed || !wanted) return [];
  return living(state).filter((u) => ['any', u.side].includes(wanted) && !chosen.includes(u.id));
}

// What tapping an enemy shows: skills appear only after they have been seen.
export function getEnemyInfo(state, unitId) {
  const { typeId, name, hp, maxHp, move: steps, skills } = getUnit(state, unitId);
  const seen = state.seenSkills[typeId] ?? [];
  return { name, hp, maxHp, move: steps, skills: seen.map((slot) => skills[slot]) };
}

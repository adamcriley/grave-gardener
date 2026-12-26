// Works out what taps mean. No drawing here, so it can be tested without a browser.
//
// A "selection" is what the player has picked so far but not yet done:
//   { mode: 'none' }                              nothing picked
//   { mode: 'unit', unitId, warn }                an ally; lit squares are moves
//   { mode: 'enemy', unitId }                     reading about an enemy
//   { mode: 'skill', unitId, slot, aim, extra }   aiming a skill
//   { mode: 'spells' }                            the list of spells
//   { mode: 'spell', spellId, targets }           aiming a spell
//
// `warn` is a thorny square tapped once; tapping it again walks there.
// Each tap returns { selection, action }. If action is set, main.js performs it.
import {
  applyAction, getAims, getMoves, getSpellTargets, getUnit,
} from '../rules/battle.js';
import { extraSquareChoices, patternSquares } from '../rules/targeting.js';
import { includes, same, unitAt } from '../rules/grid.js';

export const NOTHING = { mode: 'none' };
const only = (selection) => ({ selection, action: null });

export function selectUnit(unit) {
  return unit.side === 'ally' ? { mode: 'unit', unitId: unit.id, warn: null } : { mode: 'enemy', unitId: unit.id };
}

// Every move open to an ally, each with the action that makes it. A square the
// Moth Wings step can reach uses that step, which saves the longer normal move.
export function moveOptions(state, unitId) {
  const options = new Map();
  for (const bonus of [false, true]) {
    for (const { square, thorns } of getMoves(state, unitId, { bonus })) {
      const action = { type: 'move', unitId, to: square, ...(bonus && { bonus }) };
      options.set(`${square.col},${square.row}`, { square, thorns, action });
    }
  }
  return [...options.values()];
}

export function tapSkill(state, unitId, slot) {
  const unit = getUnit(state, unitId);
  // Skills like Block need no aim, so they are ready to use straight away.
  const ready = unit.skills[slot].aim === 'none' && getAims(state, unitId, slot).length > 0;
  return { mode: 'skill', unitId, slot, aim: ready ? unit.pos : null, extra: [] };
}

export function tapSpell(spellId) {
  return { mode: 'spell', spellId, targets: [] };
}

export function goBack(state, selection) {
  if (selection.mode === 'skill') return selectUnit(getUnit(state, selection.unitId));
  if (selection.mode === 'spell') return { mode: 'spells' };
  return NOTHING;
}

export function tapSquare(state, selection, square) {
  const unit = unitAt(state, square);

  if (selection.mode === 'unit') {
    const option = moveOptions(state, selection.unitId).find((o) => same(o.square, square));
    if (option) {
      const confirmed = option.thorns === 0 || (selection.warn && same(selection.warn, square));
      return confirmed
        ? { selection, action: option.action }
        : only({ ...selection, warn: square });
    }
  }

  if (selection.mode === 'skill') {
    if (selection.aim && includes(extraChoices(state, selection), square)) {
      const chosen = includes(selection.extra, square);
      return only({ ...selection, extra: chosen ? [] : [square] });
    }
    const skill = getUnit(state, selection.unitId).skills[selection.slot];
    if (skill.aim !== 'none' && includes(getAims(state, selection.unitId, selection.slot), square)) {
      return only({ ...selection, aim: square, extra: [] });
    }
  }

  if (selection.mode === 'spell' && unit) {
    const { spellId, targets } = selection;
    if (targets.includes(unit.id)) {
      return only({ ...selection, targets: targets.filter((id) => id !== unit.id) });
    }
    // With every target chosen, a new tap replaces the last one.
    const full = targets.length === state.spells[spellId].targets.length;
    const kept = full ? targets.slice(0, -1) : targets;
    if (getSpellTargets(state, spellId, kept).includes(unit)) {
      return only({ ...selection, targets: [...kept, unit.id] });
    }
    return only(selection);
  }

  if (unit) return only(selectUnit(unit));
  // While aiming, a stray tap on an empty square should not lose your place.
  return only(['skill', 'spell'].includes(selection.mode) ? selection : NOTHING);
}

// The action the Use button would perform, or null if more taps are needed.
export function readyAction(state, selection) {
  if (selection.mode === 'skill' && selection.aim) {
    const { unitId, slot, aim, extra } = selection;
    return { type: 'skill', unitId, slot, aim, extra };
  }
  if (selection.mode === 'spell'
    && selection.targets.length === state.spells[selection.spellId].targets.length) {
    return { type: 'spell', spellId: selection.spellId, targets: selection.targets };
  }
  return null;
}

// Squares Owl Skull can add right now.
export function extraChoices(state, { unitId, slot, aim }) {
  const unit = getUnit(state, unitId);
  const skill = unit.skills[slot];
  if (!skill.extraSquares || !aim) return [];
  return extraSquareChoices(state, patternSquares(state, skill, unit.pos, aim));
}

// Which squares to light up, and why.
export function highlights(state, selection) {
  const lit = { moves: [], thorny: [], aims: [], pattern: [], extras: [] };
  if (selection.mode === 'unit') {
    for (const { square, thorns } of moveOptions(state, selection.unitId)) {
      (thorns > 0 ? lit.thorny : lit.moves).push(square);
    }
  }
  if (selection.mode === 'skill') {
    const unit = getUnit(state, selection.unitId);
    const skill = unit.skills[selection.slot];
    if (skill.aim !== 'none') lit.aims = getAims(state, unit.id, selection.slot);
    if (selection.aim) {
      const covered = patternSquares(state, skill, unit.pos, selection.aim);
      // Skills without a pattern (Block, Blink, Mend) mark the square they affect.
      lit.pattern = [...(covered.length ? covered : [selection.aim]), ...selection.extra];
      lit.extras = extraChoices(state, selection).filter((s) => !includes(selection.extra, s));
    }
  }
  if (selection.mode === 'spell') {
    lit.aims = getSpellTargets(state, selection.spellId, selection.targets).map((u) => u.pos);
    lit.pattern = selection.targets.map((id) => getUnit(state, id).pos);
  }
  return lit;
}

// What an action would do, found by really doing it to a copy of the battle.
// Safe because nothing the player does is random; only enemies roll dice.
// Returns { unitId: { damage, heal, falls, to } } for the units it affects.
export function preview(state, action) {
  const { state: after, events } = applyAction(state, action);
  const result = {};
  const entry = (id) => (result[id] ??= { damage: 0, heal: 0, falls: false, to: null });
  for (const event of events) {
    if (event.type === 'damage') entry(event.unitId).damage += event.amount;
    if (event.type === 'heal') entry(event.unitId).heal += event.amount;
    if (event.type === 'defeat') entry(event.unitId).falls = true;
  }
  for (const unit of after.units) {
    const before = getUnit(state, unit.id).pos;
    if (unit.pos && before && !same(unit.pos, before)) entry(unit.id).to = unit.pos;
  }
  return result;
}

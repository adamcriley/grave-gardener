// Turns a class's skills plus its monster parts into finished skills.
// Nothing here knows about specific classes or parts: a part is only a
// change to skill data, so new classes work with old parts.

export const PART_CHANGES = { arm: 'basic', head: 'area', back: 'utility' };

export function applyPart(skill, part) {
  const { set = {}, addEffects = [] } = part.change;
  return {
    ...skill,
    ...set,
    effects: [...skill.effects, ...addEffects],
    part: { name: part.name, text: part.text }, // so a screen can explain the change
  };
}

// parts looks like { arm: 'ramFist', head: 'owlSkull', back: 'mothWings' }.
export function buildSkills(data, classId, parts = {}) {
  const skills = {};
  for (const [slot, skillId] of Object.entries(data.classes[classId].skills)) {
    skills[slot] = { id: skillId, ...data.skills[skillId] };
  }
  for (const [partSlot, partId] of Object.entries(parts)) {
    if (!partId) continue;
    const part = data.parts[partId];
    if (!part) throw new Error(`Unknown part: ${partId}`);
    if (part.slot !== partSlot) throw new Error(`${part.name} does not fit the ${partSlot} slot`);
    const skillSlot = PART_CHANGES[partSlot];
    skills[skillSlot] = applyPart(skills[skillSlot], part);
  }
  return skills;
}

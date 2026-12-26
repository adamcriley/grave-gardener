// Building a team before battle. No drawing here, and like applyAction, these
// functions return a new team instead of changing the one they are given.
//
// A team is a list of members: { ally: 'gertie', col: 1, parts: { arm, head, back } }.
// An empty slot is null. This is also exactly what createBattle needs.
export const SLOTS = ['arm', 'head', 'back'];
const NO_PARTS = { arm: null, head: null, back: null };

export const memberFor = (team, ally) => team.find((m) => m.ally === ally);
export const ownerOf = (team, part) => team.find((m) => Object.values(m.parts).includes(part));
export const partsForSlot = (data, slot) =>
  Object.keys(data.parts).filter((id) => data.parts[id].slot === slot);

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const freeColumns = (data, team) =>
  range(data.board.cols).filter((col) => !team.some((m) => m.col === col));

export function addAlly(data, team, ally) {
  if (memberFor(team, ally) || team.length >= data.rules.teamSize) return team;
  return [...team, { ally, col: freeColumns(data, team)[0], parts: { ...NO_PARTS } }];
}

export const removeAlly = (team, ally) => team.filter((m) => m.ally !== ally);

// There is one copy of each part, so attaching it takes it from anyone else.
// Attaching a part the ally already wears takes it off.
export function togglePart(data, team, ally, part) {
  const { slot } = data.parts[part];
  const wearing = memberFor(team, ally).parts[slot] === part;
  return team.map((m) => {
    if (m.ally === ally) return { ...m, parts: { ...m.parts, [slot]: wearing ? null : part } };
    if (m.parts[slot] === part) return { ...m, parts: { ...m.parts, [slot]: null } };
    return m;
  });
}

// Choose a starting square in the bottom row. If someone is there, they swap.
export function placeAlly(team, ally, col) {
  const from = memberFor(team, ally).col;
  return team.map((m) => {
    if (m.ally === ally) return { ...m, col };
    return m.col === col ? { ...m, col: from } : m;
  });
}

export function isTeamReady(data, team) {
  return team.length === data.rules.teamSize
    && team.every((m) => SLOTS.every((slot) => m.parts[slot]));
}

// Fills empty places with random allies and spare parts. Never changes a choice
// already made. `random` can be swapped for a predictable one in tests.
export function quickFill(data, team, random = Math.random) {
  const takeAny = (list) => list.splice(Math.floor(random() * list.length), 1)[0];
  let filled = team;
  const spareAllies = Object.keys(data.allies).filter((ally) => !memberFor(team, ally));
  while (filled.length < data.rules.teamSize) filled = addAlly(data, filled, takeAny(spareAllies));

  for (const slot of SLOTS) {
    const spareParts = partsForSlot(data, slot).filter((part) => !ownerOf(filled, part));
    for (const { ally, parts } of filled) {
      if (!parts[slot]) filled = togglePart(data, filled, ally, takeAny(spareParts));
    }
  }
  return filled;
}

// Rebuilds a saved team, skipping anything the data no longer has or allows.
export function repairTeam(data, saved) {
  let team = [];
  for (const member of Array.isArray(saved) ? saved : []) {
    if (!member || !Object.hasOwn(data.allies, member.ally) || memberFor(team, member.ally)) continue;
    const before = team.length;
    team = addAlly(data, team, member.ally);
    if (team.length === before) continue;
    if (freeColumns(data, team.slice(0, -1)).includes(member.col)) {
      team = placeAlly(team, member.ally, member.col);
    }
    for (const slot of SLOTS) {
      const part = member.parts?.[slot];
      if (data.parts[part]?.slot === slot && !ownerOf(team, part)) {
        team = togglePart(data, team, member.ally, part);
      }
    }
  }
  return team;
}

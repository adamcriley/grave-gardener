// Where can a skill be aimed, and which squares does it cover?
// Nothing here changes the battle, so the screen can also use it for previews.
import {
  DIRECTIONS, add, allSquares, distance, hasClearLine, includes, isEmpty, onBoard, unitAt,
} from './grid.js';

export const isAreaSkill = (skill) => !['single', 'none'].includes(skill.pattern);

// Each pattern takes the user's square and the aimed square.
const PATTERNS = {
  none: () => [],
  single: (state, skill, from, aim) => [aim],
  around: (state, skill, from) =>
    allSquares(state).filter((s) => distance(s, from) >= 1 && distance(s, from) <= skill.radius),
  plus: (state, skill, from, aim) => [aim, ...DIRECTIONS.map((d) => add(aim, d))],
  // aim is the top-left square of the four.
  twoByTwo: (state, skill, from, aim) => [
    aim,
    add(aim, { col: 1, row: 0 }),
    add(aim, { col: 0, row: 1 }),
    add(aim, { col: 1, row: 1 }),
  ],
  // The square in front, plus one to each side at a right angle.
  cleave: (state, skill, from, aim) => {
    const side = { col: aim.row - from.row, row: aim.col - from.col };
    return [aim, add(aim, side), add(aim, { col: -side.col, row: -side.row })];
  },
};

// The covered squares, before any Owl Skull extra. Squares off the board are dropped.
export function patternSquares(state, skill, from, aim) {
  return PATTERNS[skill.pattern](state, skill, from, aim).filter((s) => onBoard(state, s));
}

// Squares the player may add with Owl Skull: sides touching the pattern, not diagonals.
export function extraSquareChoices(state, squares) {
  return allSquares(state).filter(
    (s) => !includes(squares, s) && squares.some((p) => distance(p, s) === 1),
  );
}

// Can `user` aim `skill` at this square?
export function canAim(state, user, skill, aim) {
  if (skill.aim === 'none') return true;
  if (!aim || !onBoard(state, aim)) return false;

  if (skill.pattern === 'twoByTwo') {
    // All four squares must fit on the board; range is to the nearest one.
    const squares = patternSquares(state, skill, user.pos, aim);
    return squares.length === 4 && squares.some((s) => distance(user.pos, s) <= skill.range);
  }

  const steps = distance(user.pos, aim);
  if (steps > skill.range || steps < (skill.minRange ?? 0)) return false;

  const unit = unitAt(state, aim);
  switch (skill.aim) {
    case 'enemy':
      return Boolean(unit) && unit.side !== user.side && hasClearLine(state, user.pos, aim);
    case 'ally':
      return Boolean(unit) && unit.side === user.side;
    case 'emptySquare':
      return isEmpty(state, aim);
    default:
      return true; // 'square': anywhere in range
  }
}

// Every square the skill can be aimed at. Skills that need no aim give the user's own square.
export function legalAims(state, user, skill) {
  if (skill.aim === 'none') return [user.pos];
  return allSquares(state).filter((s) => canAim(state, user, skill, s));
}

// Would `skill` hit `target` if `user` stood at `from`? Used by enemies to plan.
export function wouldHit(state, user, skill, from, target) {
  if (isAreaSkill(skill)) return includes(patternSquares(state, skill, from, null), target.pos);
  return distance(from, target.pos) <= skill.range
    && hasClearLine(state, from, target.pos, user);
}

// Questions about squares: distance, neighbours, what is on them, and routes.
// A square is { col, row }, counted from 1 at the top left. Nothing here
// changes the battle.

export const DIRECTIONS = [
  { col: 0, row: -1 },
  { col: 1, row: 0 },
  { col: 0, row: 1 },
  { col: -1, row: 0 },
];

export const same = (a, b) => a.col === b.col && a.row === b.row;
export const add = (a, b) => ({ col: a.col + b.col, row: a.row + b.row });
export const key = (square) => `${square.col},${square.row}`;
export const includes = (squares, square) => squares.some((s) => same(s, square));

// Steps up, down, left or right.
export const distance = (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);

export function onBoard(state, square) {
  return square.col >= 1 && square.col <= state.board.cols
    && square.row >= 1 && square.row <= state.board.rows;
}

export function allSquares(state) {
  const squares = [];
  for (let row = 1; row <= state.board.rows; row++) {
    for (let col = 1; col <= state.board.cols; col++) squares.push({ col, row });
  }
  return squares;
}

export const living = (state, side) =>
  state.units.filter((u) => u.hp > 0 && (!side || u.side === side));

export const unitAt = (state, square) => living(state).find((u) => same(u.pos, square));

export const isHeadstone = (state, square) => includes(state.board.headstones, square);

export function isEmpty(state, square) {
  return onBoard(state, square) && !isHeadstone(state, square) && !unitAt(state, square);
}

// Briar Patch thorns hurt only enemies; the board's own thorns hurt everyone.
export function hasThornsFor(state, unit, square) {
  return state.thorns.some((t) => same(t, square) && (t.hurts === 'all' || t.hurts === unit.side));
}

// The one-step direction from a to b, or null if they are not in a straight line.
export function straightDirection(a, b) {
  if (same(a, b) || (a.col !== b.col && a.row !== b.row)) return null;
  return { col: Math.sign(b.col - a.col), row: Math.sign(b.row - a.row) };
}

// True if from -> to is a straight line with nothing in between. `ignore` is a
// unit that does not block, used when an enemy imagines standing somewhere else.
export function hasClearLine(state, from, to, ignore) {
  const step = straightDirection(from, to);
  if (!step) return false;
  for (let sq = add(from, step); !same(sq, to); sq = add(sq, step)) {
    const unit = unitAt(state, sq);
    if (isHeadstone(state, sq) || (unit && unit !== ignore)) return false;
  }
  return true;
}

// Every square a unit can walk to in at most maxSteps, with the best route to
// each: fewest thorns first, then fewest steps. The unit's own square is
// included with an empty path.
//
// It spreads outward one step at a time, like ripples. After n ripples,
// `frontier` holds the least thorny n-step path to each square.
// Returns a Map of "col,row" -> { square, path, steps, thorns }.
export function findRoutes(state, unit, maxSteps, { avoidThorns = false } = {}) {
  const start = { square: unit.pos, path: [], steps: 0, thorns: 0 };
  const best = new Map([[key(unit.pos), start]]);
  let frontier = new Map(best);
  // No best route ever needs to be longer than the number of squares.
  const limit = Math.min(maxSteps, state.board.cols * state.board.rows);

  for (let steps = 1; steps <= limit; steps++) {
    const next = new Map();
    for (const route of frontier.values()) {
      for (const direction of DIRECTIONS) {
        const square = add(route.square, direction);
        if (!isEmpty(state, square)) continue;
        const thorny = hasThornsFor(state, unit, square);
        if (thorny && avoidThorns) continue;
        const thorns = route.thorns + (thorny ? 1 : 0);
        const known = next.get(key(square));
        if (known && known.thorns <= thorns) continue;
        next.set(key(square), { square, path: [...route.path, square], steps, thorns });
      }
    }
    for (const [k, route] of next) {
      if (!best.has(k) || route.thorns < best.get(k).thorns) best.set(k, route);
    }
    frontier = next;
  }
  return best;
}

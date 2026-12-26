// Connects everything: loads the data, holds the current battle, turns taps
// into actions, saves, and asks the view to draw.
import { applyAction, createBattle } from './rules/battle.js';
import { living } from './rules/grid.js';
import { loadData } from './data.js';
import { loadBattle, saveBattle } from './storage.js';
import {
  goBack, NOTHING, readyAction, selectUnit, tapSkill, tapSpell, tapSquare,
} from './ui/selection.js';
import { createView } from './ui/view.js';

const data = await loadData().catch((error) => {
  document.getElementById('hint').textContent = `${error.message}. Try reloading the page.`;
  throw error;
});

let state = loadOrStart();
let selection = NOTHING;
let busy = false; // true while events play, so taps wait
const view = createView(data, onTap);
view.render(state, selection);

// Add ?seed=123 to the address to play a particular battle.
function loadOrStart() {
  const seed = Number.parseInt(new URLSearchParams(location.search).get('seed'), 10);
  const saved = loadBattle(data);
  if (saved && (Number.isNaN(seed) || saved.seed === seed)) return saved;
  return startBattle(Number.isNaN(seed) ? undefined : seed);
}

function startBattle(seed = 1 + Math.floor(Math.random() * 999999)) {
  const battle = createBattle({ data, team: data.starterTeam, seed });
  saveBattle(data, battle);
  return battle;
}

function onTap(tap) {
  if (busy) return;
  let action = null;
  switch (tap.tap) {
    case 'square':
      ({ selection, action } = tapSquare(state, selection, { col: Number(tap.col), row: Number(tap.row) }));
      break;
    case 'skill': selection = tapSkill(state, selection.unitId, tap.slot); break;
    case 'spells': selection = { mode: 'spells' }; break;
    case 'spell': selection = tapSpell(tap.spell); break;
    case 'back': selection = goBack(state, selection); break;
    case 'use': action = readyAction(state, selection); break;
    case 'undo': action = { type: 'undo' }; break;
    case 'endTurn': action = { type: 'endTurn' }; break;
    case 'rematch':
      state = startBattle();
      selection = NOTHING;
      break;
  }
  if (action) perform(action);
  else view.render(state, selection);
}

async function perform(action) {
  const before = state;
  const result = applyAction(state, action);
  state = result.state;
  saveBattle(data, state); // before the animation, so a refresh mid-way is safe

  // Keep the acting ally selected, so its next choice is one tap away.
  const actor = living(state, 'ally').find((u) => u.id === (action.unitId ?? selection.unitId));
  selection = actor && action.type !== 'endTurn' ? selectUnit(actor) : NOTHING;

  busy = true;
  try {
    view.render(before, NOTHING, { playing: action.type === 'endTurn' ? 'enemy' : 'ally' });
    await view.play(before, result.events);
  } finally {
    busy = false;
    view.render(state, selection);
  }
}

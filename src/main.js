// Connects everything: loads the data, holds the team and the battle, turns
// taps into changes, saves, and asks the right screen to draw.
import { applyAction, createBattle } from './rules/battle.js';
import { living } from './rules/grid.js';
import {
  addAlly, isTeamReady, memberFor, placeAlly, quickFill, removeAlly, repairTeam, togglePart,
} from './rules/team.js';
import { loadData } from './data.js';
import {
  clearBattle, loadBattle, loadTeam, saveBattle, saveTeam,
} from './storage.js';
import {
  goBack, NOTHING, readyAction, selectUnit, tapSkill, tapSpell, tapSquare,
} from './ui/selection.js';
import { renderAssembly } from './ui/assembly.js';
import { createView } from './ui/view.js';

const $ = (id) => document.getElementById(id);
const data = await loadData().catch((error) => {
  $('assembly').textContent = `${error.message}. Try reloading the page.`;
  throw error;
});

let team = repairTeam(data, loadTeam());
let chosen = { ally: team[0]?.ally ?? null, slot: 'arm' };
let seedFromAddress = readSeed();
let state = loadBattle(data); // null while the assembly screen is open
let selection = NOTHING;
let busy = false; // true while events play, so taps wait
const view = createView(data);

// Asking for a particular seed puts aside any battle with a different one.
if (state && seedFromAddress !== null && state.seed !== seedFromAddress) state = null;

document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-tap]');
  if (!button || button.disabled || busy) return;
  if (state) tapBattle(button.dataset);
  else tapAssembly(button.dataset);
});
draw();

function draw() {
  $('assembly').hidden = Boolean(state);
  $('game').hidden = !state;
  if (state) {
    view.render(state, selection);
  } else {
    $('result').hidden = true;
    renderAssembly(data, team, chosen);
  }
}

// ---- Assembly ----

function tapAssembly(tap) {
  switch (tap.tap) {
    case 'ally':
      team = addAlly(data, team, tap.ally); // does nothing if already in, or the team is full
      if (memberFor(team, tap.ally)) chosen = { ...chosen, ally: tap.ally };
      break;
    case 'remove':
      team = removeAlly(team, chosen.ally);
      chosen = { ...chosen, ally: team[0]?.ally ?? null };
      break;
    case 'slot': chosen = { ...chosen, slot: tap.slot }; break;
    case 'part': team = togglePart(data, team, chosen.ally, tap.part); break;
    case 'col': team = placeAlly(team, chosen.ally, Number(tap.col)); break;
    case 'quickFill':
      team = quickFill(data, team);
      chosen = { ...chosen, ally: chosen.ally ?? team[0].ally };
      break;
    case 'start':
      if (isTeamReady(data, team)) startBattle(team);
      break;
  }
  saveTeam(team);
  draw();
}

// ---- Battle ----

// Add ?seed=123 to the address to fight a particular battle.
function readSeed() {
  const seed = Number.parseInt(new URLSearchParams(location.search).get('seed'), 10);
  return Number.isNaN(seed) ? null : seed;
}

function startBattle(withTeam) {
  const seed = seedFromAddress ?? 1 + Math.floor(Math.random() * 999999);
  // Use an address seed once, so rematches and refreshes are not tied to it.
  seedFromAddress = null;
  history.replaceState(null, '', location.pathname);
  state = createBattle({ data, team: withTeam, seed });
  selection = NOTHING;
  saveBattle(data, state);
}

function tapBattle(tap) {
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
    case 'rematch': startBattle(state.team); break;
    case 'changeTeam':
      state = null;
      clearBattle();
      break;
  }
  if (action) perform(action);
  else draw();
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
    draw();
  }
}

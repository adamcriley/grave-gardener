// Saves the battle in the browser so a refresh or a closed tab loses nothing.
// The game data is saved beside it: if you edit a JSON file, the old battle
// (which carries the old numbers) is dropped and a new one starts.
const KEY = 'grave-gardener-battle';

export function saveBattle(data, state) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ data: JSON.stringify(data), state }));
  } catch {
    // Storage can be full or switched off. The battle still works, just unsaved.
  }
}

export function loadBattle(data) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved && saved.data === JSON.stringify(data) ? saved.state : null;
  } catch {
    return null;
  }
}

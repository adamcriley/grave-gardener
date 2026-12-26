// Saves the team and battle in the browser, so a refresh loses nothing.
const TEAM_KEY = 'grave-gardener-team';
const BATTLE_KEY = 'grave-gardener-battle';

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or switched off. The game still works, just unsaved.
  }
}

function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export const saveTeam = (team) => save(TEAM_KEY, team);
export const loadTeam = () => load(TEAM_KEY);

// The game data is saved beside the battle: if you edit a JSON file, the old
// battle (which carries the old numbers) is dropped.
export const saveBattle = (data, state) => save(BATTLE_KEY, { data: JSON.stringify(data), state });

export function loadBattle(data) {
  const saved = load(BATTLE_KEY);
  return saved?.data === JSON.stringify(data) ? saved.state : null;
}

export function clearBattle() {
  try {
    localStorage.removeItem(BATTLE_KEY);
  } catch {
    // Nothing was saved, so there is nothing to clear.
  }
}

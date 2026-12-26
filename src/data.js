// The list of JSON files in data/, and how the browser loads them.
// The tests use the same list but read the files from disk.
export const DATA_FILES = [
  'rules', 'board', 'classes', 'allies', 'enemies', 'skills', 'parts', 'spells', 'starterTeam',
];

export async function loadData() {
  const entries = await Promise.all(DATA_FILES.map(async (name) => {
    const response = await fetch(`data/${name}.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Could not load data/${name}.json`);
    return [name, await response.json()];
  }));
  return Object.fromEntries(entries);
}

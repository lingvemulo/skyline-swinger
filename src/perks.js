// Perks: special powers Carl earns by playing, switched on and off in the
// PERKS menu. Saved as save.perks = { [id]: { progress, owned, on } }.
export const PERKS = [
  {
    id: 'bigLungs', icon: '🫁', name: 'Big Lungs', goal: 180, // seconds under water, added up over all dives
    text: 'Stay underwater forever. The air never runs out.',
    how: 'Spend 3 minutes underwater in total',
  },
];
export const perkById = (id) => PERKS.find(p => p.id === id);

export function normalizePerks(saved) {
  const out = {};
  for (const p of PERKS) {
    const s = (saved && saved[p.id]) || {};
    const owned = !!s.owned;
    out[p.id] = { progress: Math.max(0, Math.min(p.goal, Number(s.progress) || 0)), owned, on: owned && s.on !== false };
  }
  return out;
}
export const clock = (secs) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;

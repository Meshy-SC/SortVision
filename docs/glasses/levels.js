// The ten worlds, and how levels.json writes a level: "par bottle bottle …". A bottle is its
// colours from the bottom up, a to l, then how many layers start out as "?"; "-" is an empty one.
export const PER_WORLD = 100;
export const WORLDS = [
  ['Iron', '#AEBBD6'], ['Bronze', '#E8985A'], ['Silver', '#E3EBFF'], ['Gold', '#FFD60A'], ['Platinum', '#8FE3FF'],
  ['Emerald', '#34D65C'], ['Diamond', '#4C9BFF'], ['Master', '#C583FF'], ['Grandmaster', '#FF5347'], ['Legend', '#FF9A1F'],
].map(([name, colour]) => ({name, colour}));

export const worldOf = (number) => Math.floor((number - 1) / PER_WORLD);
export const slotOf = (number) => ((number - 1) % PER_WORLD) + 1;
export const nameOf = (number) => `${WORLDS[worldOf(number)].name} ${slotOf(number)}`;

export function parseLevel(text, index) {
  const [par, ...tubes] = text.split(' ');
  return {
    number: index + 1, par: Number(par),
    tubes: tubes.map((t) => ({values: [...t.replace(/[^a-l]/g, '')].map((c) => c.charCodeAt(0) - 97), hidden: Number(t.replace(/\D/g, '') || 0)})),
  };
}

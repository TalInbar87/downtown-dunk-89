// Fictional teams and players. Ratings are [speed, shooting, defence, height], 1-10.
// Players can be renamed and renumbered in the roster editor (saved in the browser).

export const POS = ['PG', 'SG', 'SF', 'PF', 'C'];

/** @type {{id: string, city: string, name: string, c: string, d: string, n: string, pl: [string, number, number[]][]}[]} */
export const TEAMS = [
  { id: 'gulls', city: 'Harbor', name: 'Gulls', c: '#ff7a1a', d: '#a8430a', n: '#ffffff', pl: [
    ['Ray Vance', 12, [8, 7, 6, 3]], ['Desmond Hale', 33, [7, 8, 5, 4]], ['Corey Lindqvist', 8, [6, 6, 6, 6]],
    ['Marcus Obi', 41, [5, 5, 7, 8]], ['Theo Brandt', 50, [3, 5, 7, 10]]] },
  { id: 'stags', city: 'Summit', name: 'Stags', c: '#1fb5a6', d: '#0a6058', n: '#ffffff', pl: [
    ['Jalen Pryor', 3, [9, 6, 6, 2]], ['Nate Okoro', 21, [7, 7, 7, 4]], ['Felix Durand', 9, [6, 8, 5, 5]],
    ['Otis Crane', 44, [5, 4, 8, 8]], ['Viktor Sallo', 55, [3, 6, 6, 10]]] },
  { id: 'scorpions', city: 'Mesa', name: 'Scorpions', c: '#f2c230', d: '#8a5d00', n: '#2a1500', pl: [
    ['Sammy Quell', 1, [9, 7, 4, 2]], ['Rico Banford', 24, [7, 9, 4, 4]], ['Dale Merritt', 15, [6, 7, 6, 6]],
    ['Hugo Tamsin', 32, [4, 6, 6, 8]], ['Lou Ferraro', 0, [3, 4, 8, 10]]] },
  { id: 'herons', city: 'Lakeshore', name: 'Herons', c: '#3d7be0', d: '#1d3f80', n: '#ffffff', pl: [
    ['Kip Adair', 11, [8, 6, 8, 2]], ['Wes Calloway', 5, [8, 7, 6, 4]], ['Jonah Pell', 23, [7, 7, 7, 6]],
    ['Bram Ostrow', 34, [4, 5, 7, 9]], ['Ezra Kade', 52, [4, 5, 6, 9]]] },
  { id: 'bison', city: 'Ironwood', name: 'Bison', c: '#d23a3a', d: '#7a1414', n: '#ffffff', pl: [
    ['Tino Marsh', 4, [7, 6, 7, 3]], ['Gus Pendry', 20, [6, 8, 5, 4]], ['Leon Achebe', 13, [7, 6, 7, 6]],
    ['Royce Vandermeer', 45, [5, 5, 6, 9]], ['Abe Thornquist', 54, [3, 5, 7, 10]]] },
  { id: 'otters', city: 'Riverside', name: 'Otters', c: '#3aa35a', d: '#1a5a2c', n: '#ffffff', pl: [
    ['Milo Strand', 7, [8, 7, 5, 3]], ['Dex Harlan', 25, [7, 8, 6, 4]], ['Quincy Fairley', 30, [7, 6, 7, 6]],
    ['Arlo Mbeki', 42, [6, 4, 8, 8]], ['Nico Varga', 51, [4, 5, 7, 9]]] },
];

export const NAME_MAX = 18;

/**
 * The five players of team `tid`, with any saved custom names/numbers applied.
 * @param {number} tid
 * @param {Record<string, Array<{n?: unknown, num?: unknown}|null>>|null} saved
 */
export function rosterFor(tid, saved) {
  const T = TEAMS[tid] || TEAMS[0];
  const sv = saved && Array.isArray(saved[T.id]) ? saved[T.id] : [];
  return T.pl.map(([name, num, r], i) => {
    const s = sv[i] || {};
    const n = typeof s.n === 'string' && s.n.trim() ? s.n.trim().slice(0, NAME_MAX) : name;
    const sn = /** @type {number} */ (s.num);
    const nn = Number.isInteger(sn) && sn >= 0 && sn <= 99 ? sn : num;
    return { n, num: nn, v: r[0], s: r[1], d: r[2], h: r[3] };
  });
}

import { describe, it, expect } from 'vitest';
import { TEAMS, rosterFor, POS } from './teams.js';

describe('teams', () => {
  it('has six teams with unique ids and five rated players each', () => {
    expect(TEAMS).toHaveLength(6);
    expect(new Set(TEAMS.map((t) => t.id)).size).toBe(6);
    for (const t of TEAMS) {
      expect(t.pl).toHaveLength(5);
      const nums = t.pl.map((p) => p[1]);
      expect(new Set(nums).size).toBe(5);
      for (const [name, num, r] of t.pl) {
        expect(typeof name).toBe('string');
        expect(num).toBeGreaterThanOrEqual(0);
        expect(num).toBeLessThanOrEqual(99);
        expect(r).toHaveLength(4);
        r.forEach((v) => {
          expect(v).toBeGreaterThanOrEqual(1);
          expect(v).toBeLessThanOrEqual(10);
        });
      }
    }
    expect(POS).toEqual(['PG', 'SG', 'SF', 'PF', 'C']);
  });

  it('builds a default roster with ratings', () => {
    const r = rosterFor(0, {});
    expect(r).toHaveLength(5);
    expect(r[0]).toMatchObject({ n: TEAMS[0].pl[0][0], num: TEAMS[0].pl[0][1] });
    expect(r[0].v).toBe(TEAMS[0].pl[0][2][0]);
  });

  it('applies saved names and numbers, ignoring bad values', () => {
    const saved = { [TEAMS[0].id]: [{ n: 'A very long custom player name here', num: 77 }, { n: '', num: 300 }, null] };
    const r = rosterFor(0, saved);
    expect(r[0].n).toBe('A very long custom');
    expect(r[0].num).toBe(77);
    expect(r[1].n).toBe(TEAMS[0].pl[1][0]);
    expect(r[1].num).toBe(TEAMS[0].pl[1][1]);
    expect(r[2].n).toBe(TEAMS[0].pl[2][0]);
  });

  it('falls back to team 0 for an unknown team index', () => {
    expect(rosterFor(99, null)[0].n).toBe(TEAMS[0].pl[0][0]);
  });
});

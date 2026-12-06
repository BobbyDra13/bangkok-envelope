import { describe, it, expect } from 'vitest';
import { area, regionOf, ensureCCW, type Ring } from '../src/geom';
import { envelope, buildable, type Site } from '../src/envelope';
import { generateDesigns } from '../src/designs';
import { checkDesign, allPass } from '../src/checks';
import { roadSetback } from '../src/rules';

// Plot 40 m along the road (edge 0, along +x, road to the south), 60 m deep.
const rect: Ring = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 60 }, { x: 0, y: 60 }];
const site = (over: Partial<Site> = {}): Site => ({ plot: rect, frontEdge: 0, roadWidth: 12, type: 'condo', bonus: 0, nearStation: false, ...over });

describe('rules', () => {
  it('road setback bands (MR 55 ข้อ 41)', () => {
    expect(roadSetback(8).value).toBeCloseTo(2); // 6 m from centreline of an 8 m road
    expect(roadSetback(12).value).toBeCloseTo(1.2);
    expect(roadSetback(20).value).toBeCloseTo(2);
    expect(roadSetback(30).value).toBeCloseTo(2);
  });
});

describe('envelope', () => {
  it('high-rise footprint is plot inset 6 m on all sides', () => {
    const b = buildable(site(), 'high');
    expect(area(b.region)).toBeCloseTo(28 * 48, -1);
  });

  it('low-rise footprint uses road 1.2 m, sides 3 m', () => {
    const b = buildable(site(), 'low');
    expect(area(b.region)).toBeCloseTo((40 - 6) * (60 - 1.2 - 3), -1);
  });

  it('max height = 2 × (road width + depth) at the back', () => {
    const e = envelope(site(), 'high');
    expect(e.maxHeight).toBeCloseTo(2 * (12 + 54), 1);
    expect(e.maxGfa).toBeCloseTo(8 * 2400, 0);
  });

  it('bonus raises FAR but caps at 20%', () => {
    expect(envelope(site({ bonus: 0.5 }), 'high').farEffective).toBeCloseTo(9.6);
  });
});

describe('designs', () => {
  it('every design passes its own checklist on a normal plot', () => {
    for (const d of generateDesigns(site())) {
      const cs = checkDesign(site(), d);
      expect(allPass(cs), `${d.id}: ${cs.filter(c => !c.ok).map(c => c.id + ' ' + c.value).join(', ')}`).toBe(true);
    }
  });

  it('floor areas add up to GFA', () => {
    for (const d of generateDesigns(site())) {
      expect(d.floors.reduce((s, f) => s + f.area, 0)).toBeCloseTo(d.gfa, 6);
    }
  });

  it('high-rise planting sits off the 6 m fire road (MR 33 ข้อ 3)', () => {
    const s = site();
    const ring = area(regionOf(s.plot)) - area(buildable(s, 'high').region);
    for (const d of generateDesigns(s).filter(x => x.intendedClass === 'high')) {
      expect(d.permeableArea).toBeLessThanOrEqual(d.openArea - ring + 1e-6);
      expect(d.permeableArea).toBeGreaterThanOrEqual(d.openArea * 0.5 - 1e-3);
    }
    // A design that fills the whole high-rise footprint leaves only the fire road open, so it must fail.
    const full = generateDesigns(s)[0];
    const fp = buildable(s, 'high').region;
    const fake = { ...full, coverage: fp, coverageArea: area(fp), openArea: ring };
    expect(checkDesign(s, fake).find(c => c.id === 'perm')?.ok).toBe(false);
  });

  it('a narrow road blocks a high-rise and the checklist says so', () => {
    const s = site({ roadWidth: 6 });
    const a = generateDesigns(s).find(d => d.id === 'A')!;
    const access = checkDesign(s, a).find(c => c.id === 'access');
    expect(access?.ok).toBe(false);
  });

  it('mid-rise stays under 23 m and 10,000 m²', () => {
    const big: Ring = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }, { x: 0, y: 120 }];
    const d = generateDesigns(site({ plot: big }))[1];
    expect(d.height).toBeLessThan(23);
    expect(d.gfa).toBeLessThan(10000);
  });
});

// Random plots: generated designs must never fail geometric checks.
function randomPlot(seed: number): Ring {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const n = 4 + Math.floor(rnd() * 5);
  const r: Ring = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const rad = 25 + rnd() * 45;
    r.push({ x: Math.cos(ang) * rad, y: Math.sin(ang) * rad });
  }
  return ensureCCW(r);
}

describe('fuzz', () => {
  it('irregular plots, all types and road widths: geometry checks hold', () => {
    const geo = ['road', 'side', 'plane', 'far', 'osr', 'open', 'far10', 'fire', 'class'];
    for (let seed = 1; seed <= 40; seed++) {
      const plot = randomPlot(seed);
      for (const type of ['condo', 'hotel', 'office'] as const) {
        for (const roadWidth of [6, 12, 24]) {
          const s: Site = { plot, frontEdge: seed % plot.length, roadWidth, type, bonus: 0.1, nearStation: false };
          for (const d of generateDesigns(s)) {
            if (!d.floors.length) continue;
            const bad = checkDesign(s, d).filter(c => geo.includes(c.id) && !c.ok);
            expect(bad.map(c => `${seed}/${type}/${roadWidth}/${d.id}: ${c.id} ${c.value} vs ${c.required}`)).toEqual([]);
          }
        }
      }
    }
    expect(area(regionOf(rect))).toBe(2400);
  });
});

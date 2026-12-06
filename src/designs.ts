import { type Region, type Pt, area, intersect, difference, halfPlane, regionOf, shrinkToArea, union, vertices, sub, dot } from './geom';
import { type Site, envelope, buildable, roadFrame, sliceAt, farEffective } from './envelope';
import { TYPES, ZONE, openRate, classify, HIGH_RISE_HEIGHT, EXTRA_LARGE_AREA, maxHotelGfa, type BuildingClass } from './rules';

export interface Floor { index: number; base: number; top: number; region: Region; area: number; part: 'podium' | 'tower' | 'block' }

export interface Design {
  id: string;
  name: string;
  idea: string;
  intendedClass: BuildingClass;
  floors: Floor[];
  gfa: number;
  height: number;
  coverage: Region; // ground projection of everything built
  coverageArea: number;
  openArea: number;
  permeableArea: number; // open land that can be planted (outside the MR 33 fire road for high-rise)
}

const MIN_FLOOR = 120; // m², smallest floor worth building

function stack(site: Site, tpl: Region, part: Floor['part'], startH: number, ftf: number, startIndex: number, gfaLeft: number, heightCap: number, maxFloors = 120): Floor[] {
  const f = roadFrame(site);
  const out: Floor[] = [];
  let h = startH;
  let left = gfaLeft;
  for (let i = 0; i < maxFloors; i++) {
    const top = h + ftf;
    if (top > heightCap + 1e-9) break;
    const region = sliceAt(site, f, tpl, top);
    const a = area(region);
    if (a < MIN_FLOOR || a > left + 1e-6) break;
    out.push({ index: startIndex + i, base: h, top, region, area: a, part });
    left -= a;
    h = top;
  }
  return out;
}

function finish(site: Site, base: Omit<Design, 'gfa' | 'height' | 'coverage' | 'coverageArea' | 'openArea' | 'permeableArea'>): Design {
  const floors = base.floors;
  const gfa = floors.reduce((s, x) => s + x.area, 0);
  const height = floors.length ? Math.max(...floors.map(x => x.top)) : 0;
  let coverage: Region = [];
  for (const fl of floors) coverage = union(coverage, fl.region);
  const plotArea = area(regionOf(site.plot));
  const coverageArea = area(coverage);
  const openArea = plotArea - coverageArea;
  // MR 33 ข้อ 3: a high-rise needs a paved 6 m fire road around it, so only open land inside that ring can be planted.
  const maxFloor = floors.reduce((m, f) => Math.max(m, f.area), 0);
  const plantZone = classify(height, gfa, maxFloor) === 'high' ? buildable(site, 'high').region : regionOf(site.plot);
  const permeableArea = area(difference(plantZone, coverage));
  return { ...base, gfa, height, coverage, coverageArea, openArea, permeableArea };
}

/** Largest ground coverage that still leaves the open land both rules need. */
function coverageLimit(site: Site, plotArea: number, gfaTarget: number, cls: BuildingClass, floorsGuess: number, footprintArea = 0): number {
  const rate = openRate(site.type);
  if (cls === 'high') {
    // MR 33 ข้อ 6: % of plot. Plan ข้อ 17 (2): half the open land planted, and for a high-rise that planting
    // must sit inside the 6 m fire road (MR 33 ข้อ 3): F - c >= share·(A - c)  =>  c <= (F - share·A) / (1 - share).
    const s = ZONE.permeableShareOfOpen;
    const planted = (footprintArea - s * plotArea) / (1 - s);
    return Math.min(plotArea - Math.max(rate * plotArea, ZONE.osr * gfaTarget), planted);
  }
  // MR 55 ข้อ 33: open land >= rate × largest floor. With floors ≈ coverage c: A - c >= max(rate·c, osr·n·c)
  return plotArea / (1 + Math.max(rate, ZONE.osr * floorsGuess));
}

/** Rear part of a footprint with area <= target, cut parallel to the road (keeps the tallest part of the plane). */
function rearToArea(site: Site, region: Region, target: number): Region {
  if (area(region) <= target) return region;
  if (target <= 0) return [];
  const f = roadFrame(site);
  let lo = -500, hi = 0; // dot(p - a, n) <= c; n points into the road
  let best: Region = [];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const r = intersect(region, halfPlane(f.a, f.n, mid));
    if (area(r) <= target) { best = r; lo = mid; } else hi = mid;
  }
  return best;
}

function towerTemplate(site: Site, tpl: Region, depth: number, plate: number): Region {
  const f = roadFrame(site);
  const vs = vertices(tpl);
  if (!vs.length) return [];
  const u = (p: Pt) => dot(sub(p, f.a), f.t);
  const v = (p: Pt) => -dot(sub(p, f.a), f.n); // depth into plot
  const us = vs.map(u), ds = vs.map(v);
  const umin = Math.min(...us), umax = Math.max(...us), vmin = Math.min(...ds), vmax = Math.max(...ds);
  const D = Math.min(depth, vmax - vmin);
  const W = Math.min(plate / Math.max(D, 1), umax - umin);
  const uc = Math.min(Math.max((umin + umax) / 2, umin + W / 2), umax - W / 2);
  const P = (uu: number, vv: number): Pt => ({ x: f.a.x + f.t.x * uu - f.n.x * vv, y: f.a.y + f.t.y * uu - f.n.y * vv });
  const rect = [P(uc - W / 2, vmax - D), P(uc + W / 2, vmax - D), P(uc + W / 2, vmax), P(uc - W / 2, vmax)];
  return intersect(tpl, regionOf(rect));
}

export function generateDesigns(site: Site): Design[] {
  const spec = TYPES[site.type];
  const high = envelope(site, 'high');
  const low = envelope(site, 'low');
  const plotArea = high.plotArea;
  // MR 33 ข้อ 2: above 30,000 m² a high-rise needs an 18 m road. On narrower roads, stop at 30,000 m².
  // Plan ข้อ 17 (8), (10): without a 12 m road or a nearby station, hotels stay ≤ 80 rooms and offices ≤ 10,000 m².
  const access = site.roadWidth >= 12 || site.nearStation;
  const useCap = access ? Infinity : site.type === 'hotel' ? maxHotelGfa(80) : site.type === 'office' ? 10000 : Infinity;
  const gfaCap = Math.min(farEffective(site) * plotArea, site.roadWidth >= 18 ? Infinity : 30000, useCap);
  const designs: Design[] = [];

  // A — tower at the back. Footprint is the rear strip of the allowed area, where the road plane is highest.
  {
    const cov = coverageLimit(site, plotArea, gfaCap, 'high', 0, area(high.footprint));
    const podTpl = rearToArea(site, high.footprint, cov - 1);
    const podium = stack(site, podTpl, 'podium', 0, spec.podiumFloorToFloor, 1, gfaCap, Infinity, 3);
    const used = podium.reduce((s, x) => s + x.area, 0);
    const startH = podium.length ? podium[podium.length - 1].top : 0;
    // Widen the plate on big plots so the tower reaches the floor-area target in about 40 storeys.
    const plate = Math.max(spec.towerPlate, (gfaCap - used) / 40);
    const tower = stack(site, towerTemplate(site, podTpl, spec.towerDepth, plate), 'tower', startH, spec.floorToFloor, podium.length + 1, gfaCap - used, Infinity);
    designs.push(finish(site, {
      id: 'A', name: 'Tower at the back', intendedClass: 'high', floors: [...podium, ...tower],
      idea: 'A slim tower on the rear strip of the plot, where the road-width height rule allows the most height. Coverage stays small so half the open land can be planted inside the paved 6 m fire road.',
    }));
  }

  // B — mid-rise kept under 23 m and under 10,000 m², so MR 33 does not apply.
  {
    const floorsMax = Math.floor((HIGH_RISE_HEIGHT - 0.01) / spec.floorToFloor);
    const cap = Math.min(gfaCap, EXTRA_LARGE_AREA - 1);
    const cov = coverageLimit(site, plotArea, cap, 'low', floorsMax);
    const tpl = shrinkToArea(low.footprint, Math.min(cov, EXTRA_LARGE_AREA - 1) - 1);
    const floors = stack(site, tpl, 'block', 0, spec.floorToFloor, 1, cap, HIGH_RISE_HEIGHT - 0.01, floorsMax);
    designs.push(finish(site, {
      id: 'B', name: 'Mid-rise under 23 m', intendedClass: 'low', floors,
      idea: 'It stays below the high-rise and extra-large thresholds, so the setbacks are smaller and the MR 33 road rules don\'t apply. The trade-off is that it leaves floor area unused.',
    }));
  }

  // C — stepped block: one plate shape, cut back floor by floor by the sloped plane.
  {
    const cov = coverageLimit(site, plotArea, gfaCap, 'high', 0, area(high.footprint));
    const tpl = shrinkToArea(high.footprint, cov - 1);
    const floors = stack(site, tpl, 'block', 0, spec.floorToFloor, 1, gfaCap, Infinity);
    designs.push(finish(site, {
      id: 'C', name: 'Stepped block', intendedClass: 'high', floors,
      idea: 'The same coverage centred on the plot, stepped back from the road as the 2:1 height plane rises. It shows how much floor area is lost when the tower is not pushed to the back.',
    }));
  }

  return designs;
}

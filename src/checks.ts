// Independent compliance checks. They read only the design's geometry and the rules, not the generator.
import { area, difference, regionOf, regionSegDist, ringEdges, vertices } from './geom';
import { type Site, buildable, roadFrame, planeHeight, farEffective } from './envelope';
import { classify, openRate, setbacksFor, usePermitted, requiredRoadForHigh, ZONE, MR33_MAX_FAR, MR33_CLEARANCE, FRONTAGE_MIN, HIGH_RISE_HEIGHT, EXTRA_LARGE_AREA } from './rules';
import type { Design } from './designs';

export interface Check { id: string; label: string; cite: string; ok: boolean; value: string; required: string; note?: string }

const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const EPS = 1e-3;

export function checkDesign(site: Site, d: Design): Check[] {
  const plotArea = area(regionOf(site.plot));
  const maxFloor = d.floors.reduce((m, f) => Math.max(m, f.area), 0);
  const cls = classify(d.height, d.gfa, maxFloor);
  const out: Check[] = [];
  const f = roadFrame(site);

  if (!d.floors.length) {
    return [{ id: 'empty', label: 'Buildable floor', cite: '—', ok: false, value: 'none', required: '≥ 1 floor', note: 'Setbacks and the road-width height rule leave no usable floor.' }];
  }

  const use = usePermitted(site.type, d.gfa, site.roadWidth, site.nearStation);
  out.push({ id: 'use', label: 'Use allowed in ย.10', cite: 'Plan ข้อ 17', ok: use.ok, value: use.ok ? 'allowed' : 'restricted', required: 'allowed', note: use.text });

  const far = d.gfa / plotArea;
  const farMax = farEffective(site);
  out.push({ id: 'far', label: 'Floor area ratio', cite: site.bonus > 0 ? 'Plan ข้อ 17 (1) + bonus ข้อ 51–57' : 'Plan ข้อ 17 (1)', ok: far <= farMax + EPS, value: `${fmt(far, 2)} : 1`, required: `≤ ${fmt(farMax, 2)} : 1` });

  const osr = d.openArea / d.gfa;
  out.push({ id: 'osr', label: 'Open space ratio (open land ÷ floor area)', cite: 'Plan ข้อ 17 (2)', ok: osr >= ZONE.osr - EPS, value: `${fmt(osr * 100, 1)}%`, required: `≥ ${ZONE.osr * 100}%` });

  const plantable = cls === 'high' ? area(difference(buildable(site, 'high').region, d.coverage)) : d.openArea;
  const needPlant = d.openArea * ZONE.permeableShareOfOpen;
  out.push({ id: 'perm', label: 'Permeable planted ground', cite: cls === 'high' ? 'Plan ข้อ 17 (2), MR 33 ข้อ 3' : 'Plan ข้อ 17 (2)', ok: plantable >= needPlant - EPS, value: `${fmt(plantable)} m² plantable`, required: `≥ 50% of open land (${fmt(needPlant)} m²)`, note: cls === 'high' ? 'Counts only open land inside the 6 m fire road, which must be paved. The planted half must stay unpaved.' : 'The planted half of the open land must stay unpaved.' });

  const rate = openRate(site.type);
  if (cls === 'high') {
    const need = rate * plotArea;
    out.push({ id: 'open', label: 'Open space, high-rise / extra-large', cite: 'MR 33 ข้อ 6', ok: d.openArea >= need - EPS, value: `${fmt(d.openArea)} m²`, required: `≥ ${rate * 100}% of plot (${fmt(need)} m²)` });
  } else {
    const need = rate * maxFloor;
    out.push({ id: 'open', label: 'Open space, ordinary building', cite: 'MR 55 ข้อ 33', ok: d.openArea >= need - EPS, value: `${fmt(d.openArea)} m²`, required: `≥ ${rate * 100}% of largest floor (${fmt(need)} m²)` });
  }

  const sb = setbacksFor(cls, site.roadWidth);
  const roadDist = Math.min(...d.floors.map(fl => regionSegDist(fl.region, f.a, f.b)));
  out.push({ id: 'road', label: 'Setback from road', cite: cls === 'high' ? 'MR 55 ข้อ 41, MR 33 ข้อ 4' : 'MR 55 ข้อ 41', ok: roadDist >= sb.road - 0.01, value: `${fmt(roadDist, 2)} m`, required: `≥ ${fmt(sb.road, 2)} m` });

  let sideDist = Infinity;
  ringEdges(site.plot).forEach(([a, b], i) => {
    if (i === site.frontEdge) return;
    for (const fl of d.floors) sideDist = Math.min(sideDist, regionSegDist(fl.region, a, b));
  });
  out.push({ id: 'side', label: 'Distance to neighbouring plots', cite: cls === 'high' ? 'MR 33 ข้อ 4' : 'MR 55 ข้อ 50', ok: sideDist >= sb.side - 0.01, value: `${fmt(sideDist, 2)} m`, required: `≥ ${fmt(sb.side, 2)} m` });

  let worst = Infinity;
  for (const fl of d.floors) for (const p of vertices(fl.region)) worst = Math.min(worst, planeHeight(site, f, p) - fl.top);
  out.push({ id: 'plane', label: 'Height ≤ 2 × distance to far side of road', cite: 'MR 55 ข้อ 44', ok: worst >= -0.01, value: worst >= -0.01 ? `${fmt(Math.max(0, worst), 2)} m spare` : `${fmt(-worst, 2)} m over`, required: 'no part above the plane' });

  if (cls === 'high') {
    const needRoad = requiredRoadForHigh(d.gfa);
    const frontLen = Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y);
    out.push({ id: 'access', label: 'Road access for high-rise', cite: 'MR 33 ข้อ 2', ok: site.roadWidth >= needRoad && frontLen >= FRONTAGE_MIN, value: `road ${fmt(site.roadWidth, 1)} m, frontage ${fmt(frontLen, 1)} m`, required: `road ≥ ${needRoad} m, frontage ≥ ${FRONTAGE_MIN} m`, note: 'The road must also connect to another road of the same width. Check this on site.' });
    const ring = Math.min(roadDist, sideDist);
    out.push({ id: 'fire', label: '6 m fire lane around building', cite: 'MR 33 ข้อ 3', ok: ring >= MR33_CLEARANCE - 0.01, value: `${fmt(ring, 2)} m clear`, required: '≥ 6 m, open to sky', note: 'The 6 m ring is the fire road: paved, open to the sky. No planting counted here.' });
    out.push({ id: 'far10', label: 'High-rise floor area ratio cap', cite: 'MR 33 ข้อ 5', ok: far <= MR33_MAX_FAR + EPS, value: `${fmt(far, 2)} : 1`, required: '≤ 10 : 1' });
  }

  if (d.intendedClass === 'low') {
    out.push({ id: 'class', label: 'Stays below high-rise / extra-large', cite: 'MR 33 ข้อ 1', ok: cls === 'low', value: `${fmt(d.height, 1)} m, ${fmt(d.gfa)} m²`, required: `< ${HIGH_RISE_HEIGHT} m and < ${fmt(EXTRA_LARGE_AREA)} m²` });
  }
  return out;
}

export const allPass = (cs: Check[]) => cs.every(c => c.ok);

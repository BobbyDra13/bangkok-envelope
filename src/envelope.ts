import { type Pt, type Ring, type Region, regionOf, difference, intersect, bufferSegments, halfPlane, area, sub, dot, len, vertices, ringEdges } from './geom';
import { type BuildingType, type BuildingClass, setbacksFor, ZONE, MR33_MAX_FAR, HIGH_RISE_HEIGHT, type Setbacks } from './rules';

export interface Site {
  plot: Ring; // local metres, counter-clockwise
  frontEdge: number; // index i: edge plot[i] -> plot[i+1] faces the road
  roadWidth: number; // legal right-of-way (เขตทาง), metres
  type: BuildingType;
  bonus: number; // claimed FAR bonus, 0..0.2
  nearStation: boolean;
}

/** Road frame. n points out of the plot, into the road. */
export interface RoadFrame { a: Pt; b: Pt; t: Pt; n: Pt }

export function roadFrame(site: Site): RoadFrame {
  const a = site.plot[site.frontEdge];
  const b = site.plot[(site.frontEdge + 1) % site.plot.length];
  const v = sub(b, a);
  const l = len(v) || 1;
  const t = { x: v.x / l, y: v.y / l };
  return { a, b, t, n: { x: t.y, y: -t.x } };
}

/** Horizontal distance from p to the far side of the road (MR 55 ข้อ 44). */
export function farDist(site: Site, f: RoadFrame, p: Pt): number {
  return site.roadWidth - dot(sub(p, f.a), f.n);
}

/** Max height allowed at p by the road-width rule: 2 × distance to the far road edge. */
export const planeHeight = (site: Site, f: RoadFrame, p: Pt) => 2 * farDist(site, f, p);

export function buildable(site: Site, cls: BuildingClass): { region: Region; setbacks: Setbacks } {
  const sb = setbacksFor(cls, site.roadWidth);
  const segs = ringEdges(site.plot).map(([a, b], i) => ({ a, b, r: i === site.frontEdge ? sb.road : sb.side }));
  return { region: difference(regionOf(site.plot), bufferSegments(segs)), setbacks: sb };
}

/** Part of a footprint where a building may reach height h (sloped plane). */
export function sliceAt(site: Site, f: RoadFrame, region: Region, h: number): Region {
  return intersect(region, halfPlane(f.a, f.n, site.roadWidth - h / 2));
}

export interface EnvelopePiece { region: Region; top: (p: Pt) => number }

export interface Envelope {
  cls: BuildingClass;
  footprint: Region;
  setbacks: Setbacks;
  pieces: EnvelopePiece[];
  maxHeight: number;
  plotArea: number;
  maxGfa: number;
  farEffective: number;
}

export function farEffective(site: Site): number {
  return Math.min(ZONE.far * (1 + Math.min(site.bonus, ZONE.bonusCap)), MR33_MAX_FAR);
}

export function envelope(site: Site, cls: BuildingClass): Envelope {
  const f = roadFrame(site);
  const { region, setbacks } = buildable(site, cls);
  const plotArea = area(regionOf(site.plot));
  const fe = farEffective(site);
  const pieces: EnvelopePiece[] = [];
  let maxHeight = 0;
  const verts = vertices(region);
  const planeMax = verts.length ? Math.max(...verts.map(p => planeHeight(site, f, p))) : 0;
  if (cls === 'high') {
    pieces.push({ region, top: p => Math.max(0, planeHeight(site, f, p)) });
    maxHeight = planeMax;
  } else {
    const cap = HIGH_RISE_HEIGHT;
    const capLine = site.roadWidth - cap / 2; // dot(p - a, n) <= capLine  <=>  plane >= cap
    const flat = intersect(region, halfPlane(f.a, f.n, capLine));
    const sloped = difference(region, halfPlane(f.a, f.n, capLine));
    if (sloped.length) pieces.push({ region: sloped, top: p => Math.max(0, planeHeight(site, f, p)) });
    if (flat.length) pieces.push({ region: flat, top: () => cap });
    maxHeight = Math.min(cap, planeMax);
  }
  return { cls, footprint: region, setbacks, pieces, maxHeight, plotArea, maxGfa: fe * plotArea, farEffective: fe };
}

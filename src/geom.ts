// Planar geometry in local metres (x = east, y = north), backed by Clipper.
import ClipperLib from 'clipper-lib';

export interface Pt { x: number; y: number }
export type Ring = Pt[];
export interface Polygon { outer: Ring; holes: Ring[] }
/** A region is a set of non-overlapping polygons with holes. */
export type Region = Polygon[];

const SCALE = 1000; // millimetre precision
const ARC_TOL = 0.005 * SCALE; // 5 mm arc tolerance for round buffers

type CPath = { X: number; Y: number }[];

const toPath = (r: Ring): CPath => r.map(p => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
const fromPath = (p: CPath): Ring => p.map(q => ({ x: q.X / SCALE, y: q.Y / SCALE }));

function toPaths(region: Region): CPath[] {
  const out: CPath[] = [];
  for (const poly of region) {
    out.push(toPath(poly.outer));
    for (const h of poly.holes) out.push(toPath(h));
  }
  return out;
}

function fromTree(tree: any): Region {
  const out: Region = [];
  const walk = (node: any) => {
    for (const child of node.Childs()) {
      // child is an outer contour; its children are holes; holes' children are islands.
      const poly: Polygon = { outer: fromPath(child.Contour()), holes: [] };
      for (const hole of child.Childs()) {
        poly.holes.push(fromPath(hole.Contour()));
        walk(hole);
      }
      if (poly.outer.length >= 3) out.push(poly);
    }
  };
  walk(tree);
  return out;
}

type Op = 'intersection' | 'union' | 'difference';
const CT: Record<Op, number> = {
  intersection: ClipperLib.ClipType.ctIntersection,
  union: ClipperLib.ClipType.ctUnion,
  difference: ClipperLib.ClipType.ctDifference,
};

function run(op: Op, a: CPath[], b: CPath[], fillA = ClipperLib.PolyFillType.pftEvenOdd, fillB = ClipperLib.PolyFillType.pftEvenOdd): Region {
  const c = new ClipperLib.Clipper();
  c.AddPaths(a, ClipperLib.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(CT[op], tree, fillA, fillB);
  return fromTree(tree);
}

export const intersect = (a: Region, b: Region): Region => run('intersection', toPaths(a), toPaths(b));
export const difference = (a: Region, b: Region): Region => run('difference', toPaths(a), toPaths(b));
export const union = (a: Region, b: Region): Region => run('union', toPaths(a), toPaths(b));

export const regionOf = (ring: Ring): Region => run('union', [toPath(ring)], [], ClipperLib.PolyFillType.pftNonZero);

export function ringArea(r: Ring): number {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j].x * r[i].y - r[i].x * r[j].y);
  return s / 2;
}

export function area(region: Region): number {
  let s = 0;
  for (const p of region) {
    s += Math.abs(ringArea(p.outer));
    for (const h of p.holes) s -= Math.abs(ringArea(h));
  }
  return s;
}

/** Uniform offset. Negative delta insets. Mitred corners keep straight setbacks crisp. */
export function offset(region: Region, delta: number): Region {
  const co = new ClipperLib.ClipperOffset(2, ARC_TOL);
  co.AddPaths(toPaths(region), ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  co.Execute(tree, delta * SCALE);
  return fromTree(tree);
}

/** Union of round buffers around segments: every point within r of its segment. */
export function bufferSegments(segs: { a: Pt; b: Pt; r: number }[]): Region {
  const paths: CPath[] = [];
  for (const s of segs) {
    if (s.r <= 0) continue;
    const co = new ClipperLib.ClipperOffset(2, ARC_TOL);
    co.AddPath(toPath([s.a, s.b]), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound);
    const sol: CPath[] = [];
    // Pad by the arc tolerance so polygonised arcs never cut inside the true radius.
    co.Execute(sol, s.r * SCALE + ARC_TOL + 1);
    paths.push(...sol);
  }
  if (!paths.length) return [];
  return run('union', paths, [], ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
}

/** Region {p : dot(p - origin, n) <= c}, n a unit vector. Bounded to a 20 km square. */
export function halfPlane(origin: Pt, n: Pt, c: number): Region {
  const L = 1e4;
  const q = { x: origin.x + n.x * c, y: origin.y + n.y * c };
  const t = { x: -n.y, y: n.x };
  const ring: Ring = [
    { x: q.x + t.x * L, y: q.y + t.y * L },
    { x: q.x - t.x * L, y: q.y - t.y * L },
    { x: q.x - t.x * L - n.x * 2 * L, y: q.y - t.y * L - n.y * 2 * L },
    { x: q.x + t.x * L - n.x * 2 * L, y: q.y + t.y * L - n.y * 2 * L },
  ];
  return regionOf(ring);
}

export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const len = (a: Pt) => Math.hypot(a.x, a.y);

export function pointSegDist(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return len(sub(p, { x: a.x + ab.x * t, y: a.y + ab.y * t }));
}

function segsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

export function segSegDist(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segsIntersect(a, b, c, d)) return 0;
  return Math.min(pointSegDist(a, c, d), pointSegDist(b, c, d), pointSegDist(c, a, b), pointSegDist(d, a, b));
}

export function ringEdges(r: Ring): [Pt, Pt][] {
  return r.map((p, i) => [p, r[(i + 1) % r.length]] as [Pt, Pt]);
}

/** Minimum distance from any edge of a region to a segment. */
export function regionSegDist(region: Region, a: Pt, b: Pt): number {
  let m = Infinity;
  for (const poly of region) for (const ring of [poly.outer, ...poly.holes]) for (const [p, q] of ringEdges(ring)) m = Math.min(m, segSegDist(p, q, a, b));
  return m;
}

export function vertices(region: Region): Pt[] {
  return region.flatMap(p => [...p.outer, ...p.holes.flat()]);
}

/** Inset until area <= target (binary search on uniform inset distance). */
export function shrinkToArea(region: Region, target: number): Region {
  if (area(region) <= target) return region;
  if (target <= 0) return [];
  let lo = 0, hi = 200;
  let best: Region = [];
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const r = offset(region, -mid);
    if (area(r) <= target) { best = r; hi = mid; } else lo = mid;
  }
  return best;
}

export function isSimple(r: Ring): boolean {
  const n = r.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
      if (segsIntersect(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n])) return false;
    }
  }
  return true;
}

export function ensureCCW(r: Ring): Ring {
  return ringArea(r) < 0 ? [...r].reverse() : r;
}

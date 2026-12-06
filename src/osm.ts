// Site context: buildings, roads and rail stations around the plot.
// Near the test site it reads baked snapshots (Overture footprints + OSM roads). Elsewhere it asks Overpass live.

export type LL = [number, number]; // [lon, lat]

export interface CtxBuilding { ring: LL[]; height: number; estimated: boolean; source: string }
export interface OsmRoad { coords: LL[]; name: string; highway: string; width?: number }
export interface OsmStation { lon: number; lat: number; name: string }
export interface SiteContext { buildings: CtxBuilding[]; roads: OsmRoad[]; stations: OsmStation[]; source: string }

const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

/** Right-of-way defaults by road class. Assumptions: OSM does not record legal width (เขตทาง). */
export const DEFAULT_ROW: Record<string, number> = {
  motorway: 40, trunk: 40, primary: 30, secondary: 20, tertiary: 16,
  unclassified: 10, residential: 8, living_street: 6, service: 6,
};

const FLOOR_H = 3.2;

/** Footprint-size guess when no height is recorded. Labelled as an estimate in the UI. */
export function estimateHeight(footprintM2: number): number {
  if (footprintM2 < 150) return 7; // house or shophouse, 2 storeys
  if (footprintM2 < 600) return 10; // 3 storeys
  if (footprintM2 < 2000) return 13; // 4 storeys
  return 16; // large low block: warehouse, market, car park
}

function ringAreaM2(r: LL[]): number {
  const lat0 = (r[0][1] * Math.PI) / 180;
  const kx = 111320 * Math.cos(lat0), ky = 110574;
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] * kx) * (r[i][1] * ky) - (r[i][0] * kx) * (r[j][1] * ky);
  return Math.abs(s / 2);
}

function osmHeight(tags: Record<string, string>): number | null {
  const h = parseFloat(tags.height);
  if (isFinite(h) && h > 0) return h;
  const lv = parseFloat(tags['building:levels']);
  if (isFinite(lv) && lv > 0) return lv * FLOOR_H;
  return null;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Public Overpass servers are often at capacity, and some mirrors answer 200 with an XML error. */
async function overpass(query: string): Promise<any> {
  let last: unknown;
  for (let round = 0; round < 3; round++) {
    for (const url of ENDPOINTS) {
      try {
        const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(25000) });
        const type = res.headers.get('content-type') ?? '';
        if (res.ok && type.includes('json')) return await res.json();
        last = new Error(`${url}: HTTP ${res.status} ${type}`);
      } catch (e) { last = e; }
    }
    await sleep(1500 * (round + 1));
  }
  throw last;
}

const SNAPSHOT = {
  lon: 100.56657, lat: 13.7353, radius: 600,
  osm: 'data/site-osm.json', buildings: 'data/site-buildings.json',
};

function metres(lon1: number, lat1: number, lon2: number, lat2: number) {
  return Math.hypot((lon2 - lon1) * 111320 * Math.cos((lat1 * Math.PI) / 180), (lat2 - lat1) * 110574);
}

const cache = new Map<string, Promise<SiteContext>>();
const base = () => import.meta.env.BASE_URL;

export function fetchContext(lon: number, lat: number, radius = 400): Promise<SiteContext> {
  if (metres(lon, lat, SNAPSHOT.lon, SNAPSHOT.lat) + radius <= SNAPSHOT.radius) {
    const hit = cache.get('snap');
    if (hit) return hit;
    const p = Promise.all([
      fetch(base() + SNAPSHOT.osm).then(r => r.json()),
      fetch(base() + SNAPSHOT.buildings).then(r => r.json()),
    ]).then(([osm, ov]) => {
      const c = parseOsm(osm);
      c.buildings = parseOverture(ov);
      c.source = 'Overture Maps 2026-11-18 footprints (OSM, Google, Microsoft) and OSM roads, baked into the app';
      return c;
    });
    p.catch(() => cache.delete('snap'));
    cache.set('snap', p);
    return p;
  }
  const key = `${(lon * 500) | 0},${(lat * 500) | 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const q = `[out:json][timeout:25];
(
  way["building"](around:${radius},${lat},${lon});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)$"](around:${radius},${lat},${lon});
);
out geom tags;
(
  node["railway"~"^(station|halt)$"](around:1200,${lat},${lon});
  node["public_transport"="station"](around:1200,${lat},${lon});
);
out body;`;
  const p = overpass(q).then(parseOsm);
  p.catch(() => cache.delete(key));
  cache.set(key, p);
  return p;
}

function parseOverture(fc: any): CtxBuilding[] {
  const out: CtxBuilding[] = [];
  for (const f of fc.features ?? []) {
    const g = f.geometry;
    const polys: LL[][][] = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const poly of polys) {
      const ring = poly[0] as LL[];
      if (ring.length < 4) continue;
      const est = !!f.properties.est;
      out.push({ ring, height: est ? estimateHeight(ringAreaM2(ring)) : f.properties.h, estimated: est, source: f.properties.src });
    }
  }
  return out;
}

function parseOsm(json: any): SiteContext {
  const buildings: CtxBuilding[] = [];
  const roads: OsmRoad[] = [];
  const stations: OsmStation[] = [];
  const seen = new Set<string>();
  for (const el of json.elements ?? []) {
    const tags = el.tags ?? {};
    if (el.type === 'way' && el.geometry) {
      const coords: LL[] = el.geometry.map((g: any) => [g.lon, g.lat]);
      if (tags.building) {
        const h = osmHeight(tags);
        buildings.push({ ring: coords, height: h ?? estimateHeight(ringAreaM2(coords)), estimated: h === null, source: 'OpenStreetMap' });
      } else if (tags.highway) {
        const w = parseFloat(tags.width);
        roads.push({ coords, name: tags['name:en'] || tags.name || '', highway: tags.highway, width: isFinite(w) ? w : undefined });
      }
    } else if (el.type === 'node' && isFinite(el.lon) && isFinite(el.lat)) {
      const name = tags['name:en'] || tags.name || 'Station';
      if (seen.has(name)) continue;
      seen.add(name);
      stations.push({ lon: el.lon, lat: el.lat, name });
    }
  }
  return { buildings, roads, stations, source: 'OpenStreetMap via Overpass (live)' };
}

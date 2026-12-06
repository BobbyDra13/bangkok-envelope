import './style.css';
import { Scene, centroidLL } from './scene';
import { fetchContext, DEFAULT_ROW, type LL, type SiteContext } from './osm';
import { type Ring, type Pt, area, regionOf, ringArea, isSimple, pointSegDist } from './geom';
import { envelope, type Site } from './envelope';
import { generateDesigns, type Design } from './designs';
import { checkDesign, type Check } from './checks';
import { TYPES, ZONE, setbacksFor, roadSetback, openRate, type BuildingType, type BuildingClass } from './rules';

// Test plot: east side of Soi Sukhumvit 31. The zone (ย.10) and the 12 m road come from a JLL listing,
// not from the official BMA map. The parcel outline is illustrative.
const TEST = {
  roadCentre: [100.56657, 13.7353] as LL,
  roadDir: { x: 0.211, y: 0.977 }, // Soi 31 runs roughly north, from OSM geometry
  roadWidth: 12,
  // (u along the road, v away from its centreline), metres
  shape: [[-22, 6], [22, 6], [26, 50], [10, 64], [-24, 60]] as [number, number][],
};

type ZoneSource = 'listing' | 'assumed';

interface State {
  ring: LL[];
  frontEdge: number;
  roadWidth: number;
  roadLabel: string;
  zoneSource: ZoneSource;
  type: BuildingType;
  bonus: number;
  station: { name: string; dist: number } | null;
  nearStation: boolean;
  stationTouched: boolean;
  envClass: BuildingClass;
  selected: string;
  ctx: SiteContext | null;
}

const st: State = {
  ring: [], frontEdge: 0, roadWidth: 12, roadLabel: '', zoneSource: 'listing', type: 'condo', bonus: 0,
  station: null, nearStation: false, stationTouched: false, envClass: 'high', selected: 'A', ctx: null,
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

const scene = new Scene($('map'), {
  onPlotEdited(ring, final) {
    st.ring = ring;
    if (final) scene.refreshContext(st.ring);
    schedule();
  },
  onFrontEdge(i) { st.frontEdge = i; st.roadLabel = 'Road side set by hand. Enter its legal right-of-way width.'; syncControls(); schedule(); },
  onDrawFinished(ring) { st.zoneSource = 'assumed'; void loadPlot(ring, null); },
});

if (import.meta.env.DEV) (window as unknown as { __scene: Scene }).__scene = scene;

let toastTimer = 0;
function toast(msg: string, ms = 3500) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), ms);
}

// ---------- geometry helpers ----------
const localPlot = (): Ring => st.ring.map(ll => scene.toLocal(ll));

/** Keep the ring counter-clockwise in local space and remap the road edge if it flips. */
function normalizeRing() {
  if (ringArea(localPlot()) < 0) {
    const n = st.ring.length;
    st.ring = st.ring.slice().reverse();
    st.frontEdge = ((n - 2 - st.frontEdge) % n + n) % n;
  }
}

const site = (): Site => ({ plot: localPlot(), frontEdge: st.frontEdge, roadWidth: st.roadWidth, type: st.type, bonus: st.bonus, nearStation: st.nearStation });

// ---------- context: road and station ----------
function applyContext(ctx: SiteContext, pickRoad: boolean) {
  st.ctx = ctx;
  const plot = localPlot();
  if (pickRoad) {
    let best: { edge: number; d: number; name: string; hw: string; width?: number } | null = null;
    for (const r of ctx.roads) {
      const pts = r.coords.map(ll => scene.toLocal(ll));
      plot.forEach((p, i) => {
        const q = plot[(i + 1) % plot.length];
        const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        for (let k = 0; k + 1 < pts.length; k++) {
          const d = pointSegDist(m, pts[k], pts[k + 1]);
          if (!best || d < best.d) best = { edge: i, d, name: r.name, hw: r.highway, width: r.width };
        }
      });
    }
    const b = best as { edge: number; d: number; name: string; hw: string; width?: number } | null;
    if (b && b.d < 40) {
      st.frontEdge = b.edge;
      st.roadWidth = DEFAULT_ROW[b.hw] ?? 8;
      st.roadLabel = `Nearest road in OSM: <b>${b.name || 'unnamed'}</b> (${b.hw}). ${st.roadWidth} m is a default for this road class. Enter the legal right-of-way from the title deed.`;
    } else {
      st.roadLabel = 'No OSM road within 40 m. Click an edge dot to set the road side, then enter its legal width.';
    }
  }
  const q = scene.toLocal(centroidLL(st.ring));
  let near: { name: string; dist: number } | null = null;
  for (const s of ctx.stations) {
    const p = scene.toLocal([s.lon, s.lat]);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (!near || d < near.dist) near = { name: s.name, dist: d };
  }
  st.station = near;
  if (!st.stationTouched) st.nearStation = !!near && near.dist <= 500;
  scene.setContext(ctx, st.ring);
  $('ctx-src').textContent = ctx.source;
  syncControls();
  schedule();
}

async function loadPlot(ring: LL[], frontEdge: number | null) {
  scene.setOrigin(centroidLL(ring));
  st.ring = ring;
  st.frontEdge = frontEdge ?? 0;
  normalizeRing();
  st.stationTouched = false;
  if (frontEdge === null) st.roadLabel = 'Looking up the road and stations…';
  syncControls();
  schedule();
  const c = centroidLL(st.ring);
  try {
    applyContext(await fetchContext(c[0], c[1]), frontEdge === null);
  } catch (e) {
    console.warn(e);
    if (frontEdge === null) st.roadLabel = 'The OSM lookup failed. Click an edge dot to set the road side, then enter its width.';
    syncControls();
  }
}

async function loadTestPlot(fly = true) {
  scene.setOrigin(TEST.roadCentre);
  const t = TEST.roadDir, n = { x: t.y, y: -t.x }; // n points east, away from the soi
  const ring = TEST.shape.map(([u, v]) => scene.toLL({ x: t.x * u + n.x * v, y: t.y * u + n.y * v } as Pt));
  st.zoneSource = 'listing';
  st.roadWidth = TEST.roadWidth;
  st.roadLabel = '<b>Soi Sukhumvit 31</b>. The 12 m right-of-way is from the listing. Edit it if the title deed says otherwise.';
  await loadPlot(ring, 0);
  if (fly) { update(); scene.fitPlot(st.ring, lastHeight); }
}

// ---------- controls ----------
function syncControls() {
  ($('road-width') as HTMLInputElement).value = String(Math.min(60, st.roadWidth));
  const num = $('road-width-num') as HTMLInputElement;
  if (document.activeElement !== num) num.value = String(st.roadWidth);
  ($('near-station') as HTMLInputElement).checked = st.nearStation;
  $('station-text').innerHTML = st.station
    ? `Mass-transit station within 500 m <span class="muted">· nearest ${st.station.name}, about ${fmt(st.station.dist)} m from the plot centre. The law measures from the platform edge.</span>`
    : 'Mass-transit station within 500 m <span class="muted">· none found within 1.2 km</span>';
  $('road-src').innerHTML = st.roadLabel;
  $('bonus-val').textContent = `+${Math.round(st.bonus * 100)}%`;
  ($('bonus') as HTMLInputElement).value = String(Math.round(st.bonus * 100));
  document.querySelectorAll<HTMLButtonElement>('#type-seg button').forEach(b => b.classList.toggle('on', b.dataset.type === st.type));
  document.querySelectorAll<HTMLButtonElement>('#env-seg button').forEach(b => b.classList.toggle('on', b.dataset.env === st.envClass));
  $('zone-note').innerHTML = st.zoneSource === 'listing'
    ? '<b>Zone source: JLL listing.</b> Not verified on the official BMA zoning map.'
    : '<b>Zone source: assumed.</b> This tool covers ย.10 only. Check the plot on the official BMA zoning map.';
}

function bindControls() {
  $('btn-draw').onclick = () => { scene.startDraw(); toast('Click the plot corners. Double-click or press Enter to finish.'); };
  $('btn-test').onclick = () => void loadTestPlot();
  $('btn-fit').onclick = () => scene.fitPlot(st.ring, lastHeight, 800);
  document.querySelectorAll<HTMLButtonElement>('#base-seg button').forEach(b => (b.onclick = () => {
    scene.setBasemap(b.dataset.base as 'sat' | 'street');
    document.querySelectorAll('#base-seg button').forEach(x => x.classList.toggle('on', x === b));
  }));
  const setRoad = (v: number) => { if (isFinite(v) && v > 0) { st.roadWidth = v; syncControls(); schedule(); } };
  $('road-width').oninput = e => setRoad(parseFloat((e.target as HTMLInputElement).value));
  $('road-width-num').oninput = e => setRoad(parseFloat((e.target as HTMLInputElement).value));
  $('near-station').onchange = e => { st.nearStation = (e.target as HTMLInputElement).checked; st.stationTouched = true; schedule(); };
  $('bonus').oninput = e => { st.bonus = parseFloat((e.target as HTMLInputElement).value) / 100; syncControls(); schedule(); };
  document.querySelectorAll<HTMLButtonElement>('#type-seg button').forEach(b => (b.onclick = () => { st.type = b.dataset.type as BuildingType; syncControls(); schedule(); }));
  document.querySelectorAll<HTMLButtonElement>('#env-seg button').forEach(b => (b.onclick = () => { st.envClass = b.dataset.env as BuildingClass; syncControls(); schedule(); }));
}

// ---------- update loop ----------
let pending = false;
let lastHeight = 100;
function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; update(); });
}

function update() {
  if (st.ring.length < 3) return;
  normalizeRing();
  const s = site();
  const plotArea = area(regionOf(s.plot));
  $('plot-area').textContent = `${fmt(plotArea)} m² · ${fmt(plotArea / 1600, 2)} rai`;
  if (!isSimple(s.plot)) {
    $('rules').innerHTML = '<p class="warn">The plot edges cross each other. Drag a corner to fix the shape.</p>';
    $('design-tabs').innerHTML = '';
    $('design-body').innerHTML = '';
    return;
  }
  const env = envelope(s, st.envClass);
  const designs = generateDesigns(s);
  const checks = new Map(designs.map(d => [d.id, checkDesign(s, d)]));
  if (!designs.find(d => d.id === st.selected)) st.selected = designs[0]?.id ?? 'A';
  const sel = designs.find(d => d.id === st.selected) ?? null;
  lastHeight = Math.max(sel?.height ?? 0, Math.min(env.maxHeight, 200));
  scene.renderSite({ ring: st.ring, plot: s.plot, frontEdge: s.frontEdge, roadWidth: s.roadWidth, env, design: sel, showEnvelope: true });
  renderRules(s, plotArea, env);
  renderDesigns(s, plotArea, designs, checks);
}

function renderRules(s: Site, plotArea: number, env: ReturnType<typeof envelope>) {
  const hi = setbacksFor('high', s.roadWidth);
  const lo = setbacksFor('low', s.roadWidth);
  const rate = openRate(s.type);
  const access = s.roadWidth >= 18 ? 'any size' : s.roadWidth >= 10 ? 'up to 30,000 m²' : 'not allowed';
  const rows: [string, string, string][] = [
    ['Floor area ratio', `${fmt(env.farEffective, 2)} : 1, so <b>${fmt(env.maxGfa)} m²</b> at most`, `Plan ข้อ 17 (1)${s.bonus ? ', bonus ข้อ 51–57' : ''}`],
    ['Open space ratio', `${ZONE.osr * 100}% of floor area: ${fmt(ZONE.osr * env.maxGfa)} m² of open land at full FAR`, 'Plan ข้อ 17 (2)'],
    ['Permeable ground', 'half of the open land, planted. For a high-rise, not on the 6 m fire road', 'Plan ข้อ 17 (2), MR 33 ข้อ 3'],
    ['Open space, high-rise', `${rate * 100}% of the plot: ${fmt(rate * plotArea)} m²`, 'MR 33 ข้อ 6'],
    ['Open space, under 23 m', `${rate * 100}% of the largest floor`, 'MR 55 ข้อ 33'],
    ['Road setback', `${fmt(hi.road, 2)} m high-rise, ${fmt(lo.road, 2)} m under 23 m <span class="muted">(${roadSetback(s.roadWidth).text})</span>`, 'MR 55 ข้อ 41, MR 33 ข้อ 4'],
    ['Side and rear', '6 m high-rise, 3 m under 23 m (walls with windows)', 'MR 33 ข้อ 4, MR 55 ข้อ 50'],
    ['Height and road', `twice the distance to the far side of the road: ${fmt(2 * s.roadWidth)} m at the plot edge, <b>${fmt(env.maxHeight, 1)} m</b> at the back`, 'MR 55 ข้อ 44'],
    ['High-rise on this road', `<b class="${s.roadWidth >= 10 ? '' : 'bad'}">${access}</b> <span class="muted">(10 m road, 18 m above 30,000 m², 12 m frontage)</span>`, 'MR 33 ข้อ 2'],
  ];
  $('rules').innerHTML = `
    <table class="rules">${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}<div class="cite">${r[2]}</div></td></tr>`).join('')}</table>
    <div class="legend"><span><i class="sw env"></i>Allowed space, ${env.cls === 'high' ? 'high-rise' : 'under 23 m'} (${fmt(area(env.footprint))} m² footprint)</span><span><i class="sw sb"></i>Setback</span><span><i class="sw rd"></i>Road</span></div>`;
}

function renderDesigns(s: Site, plotArea: number, designs: Design[], checks: Map<string, Check[]>) {
  $('design-tabs').innerHTML = designs.map(d => {
    const fails = checks.get(d.id)!.filter(c => !c.ok).length;
    return `<button class="tab ${d.id === st.selected ? 'on' : ''}" data-id="${d.id}"><span class="tid">${d.id}</span> ${d.name}<span class="tstat ${fails ? 'bad' : 'ok'}">${fails ? `${fails} ${fails === 1 ? 'issue' : 'issues'}` : 'complies'}</span></button>`;
  }).join('');
  document.querySelectorAll<HTMLButtonElement>('#design-tabs .tab').forEach(b => (b.onclick = () => { st.selected = b.dataset.id!; schedule(); }));
  const d = designs.find(x => x.id === st.selected);
  if (!d) { $('design-body').innerHTML = ''; return; }
  const cs = checks.get(d.id)!;
  const spec = TYPES[s.type];
  const metrics: [string, string][] = [
    ['Floor area', `${fmt(d.gfa)} m²`],
    ['FAR', fmt(d.gfa / plotArea, 2)],
    ['Height', `${fmt(d.height, 1)} m`],
    ['Storeys', `${d.floors.length}`],
    ['Coverage', `${fmt((100 * d.coverageArea) / plotArea)}%`],
    ['Open land', `${fmt(d.openArea)} m²`],
  ];
  const rows = d.floors.map(f => `<tr><td>${f.index}</td><td>${f.part}</td><td>${fmt(f.base, 1)}–${fmt(f.top, 1)}</td><td class="num">${fmt(f.area)}</td></tr>`).join('');
  $('design-body').innerHTML = `
    <p class="idea">${d.idea}</p>
    <dl class="metrics">${metrics.map(m => `<div><dt>${m[0]}</dt><dd>${m[1]}</dd></div>`).join('')}</dl>
    <ul class="checks">${cs.map(c => `<li class="${c.ok ? 'ok' : 'bad'}"><span class="mark">${c.ok ? 'Pass' : 'Fail'}</span><div><div class="cl">${c.label} <span class="cite">${c.cite}</span></div><div class="cv">${c.value} <span class="muted">· needs ${c.required}</span></div>${c.note ? `<div class="cn">${c.note}</div>` : ''}</div></li>`).join('')}</ul>
    <details class="floors"><summary>Floor areas, storey by storey</summary>
      <table><thead><tr><th>#</th><th>Part</th><th>Level, m</th><th class="num">Area, m²</th></tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><td colspan="3">Total</td><td class="num">${fmt(d.floors.reduce((a, f) => a + f.area, 0))}</td></tr></tfoot></table>
      <p class="muted small">Floor-to-floor ${spec.floorToFloor} m, podium ${spec.podiumFloorToFloor} m. Floor area includes balconies and excludes the roof deck (MR 33 ข้อ 1).</p>
    </details>`;
}

// ---------- boot ----------
async function boot() {
  bindControls();
  syncControls();
  await scene.whenReady();
  await loadTestPlot(true);
}

void boot();

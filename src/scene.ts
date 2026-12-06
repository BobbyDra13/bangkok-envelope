/// <reference types="geojson" />
// Map and 3D view. MapLibre draws the base map, nearby buildings and the plot handles.
// three.js (in a MapLibre custom layer) draws the exact allowed space, with its sloped top, and the design floors.
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, CustomLayerInterface } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(workerUrl);
import 'maplibre-gl/dist/maplibre-gl.css';
import * as THREE from 'three';
import earcut from 'earcut';
import type { Pt, Ring, Polygon } from './geom';
import type { Envelope } from './envelope';
import type { Design } from './designs';
import type { SiteContext, LL } from './osm';

export interface SceneCallbacks {
  onPlotEdited(ring: LL[], final: boolean): void;
  onFrontEdge(i: number): void;
  onDrawFinished(ring: LL[]): void;
}

export interface SiteRender {
  ring: LL[]; plot: Ring; frontEdge: number; roadWidth: number;
  env: Envelope; design: Design | null; showEnvelope: boolean;
}

const COL = {
  envelope: 0x4a7fa3, envelopeEdge: 0x2f5f80,
  podium: 0xd8ccb8, tower: 0xf5f2ec, block: 0xebe5da, slab: 0x5b6475,
};

type FC = GeoJSON.FeatureCollection;
const fc = (features: GeoJSON.Feature[]): FC => ({ type: 'FeatureCollection', features });

export class Scene {
  map: maplibregl.Map;
  origin: LL = [100.56657, 13.7353];
  private kx = 1;
  private ky = 1;
  private cb: SceneCallbacks;
  private loaded: Promise<void>;
  private renderer: THREE.WebGLRenderer | null = null;
  private tscene = new THREE.Scene();
  private camera = new THREE.Camera();
  private envGroup = new THREE.Group();
  private designGroup = new THREE.Group();
  private ring: LL[] = [];
  private ctx: SiteContext | null = null;
  private mode: 'idle' | 'draw' = 'idle';
  private drawPts: LL[] = [];
  private dragIndex = -1;
  private markers: maplibregl.Marker[] = [];
  private roadMarker: maplibregl.Marker | null = null;

  constructor(container: HTMLElement, cb: SceneCallbacks) {
    this.cb = cb;
    this.setOrigin(this.origin);
    this.map = new maplibregl.Map({
      container,
      center: this.origin,
      zoom: 17,
      pitch: 55,
      bearing: -20,
      maxPitch: 78,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
      // OpenFreeMap: OSM vector tiles, no key. Its flat building layer is replaced by our own 3D buildings.
      style: 'https://tiles.openfreemap.org/styles/positron',
    });
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-left');
    this.tscene.add(this.envGroup, this.designGroup);
    this.tscene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-0.5, -0.8, 1.4);
    this.tscene.add(sun);
    this.loaded = new Promise(res => this.map.on('load', () => { this.addLayers(); this.bindInput(); res(); }));
  }

  whenReady() { return this.loaded; }

  setBasemap(kind: 'sat' | 'street') {
    this.map.setLayoutProperty('sat', 'visibility', kind === 'sat' ? 'visible' : 'none');
  }

  // ---------- local metric frame ----------
  setOrigin(o: LL) {
    this.origin = o;
    const p = (o[1] * Math.PI) / 180;
    this.ky = 111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
    this.kx = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
  }
  toLocal(ll: LL): Pt { return { x: (ll[0] - this.origin[0]) * this.kx, y: (ll[1] - this.origin[1]) * this.ky }; }
  toLL(p: Pt): LL { return [this.origin[0] + p.x / this.kx, this.origin[1] + p.y / this.ky]; }

  // ---------- layers ----------
  private addLayers() {
    const m = this.map;
    const empty = fc([]);
    const styleLayers = m.getStyle().layers;
    for (const l of styleLayers) if (l.id.includes('building')) m.setLayoutProperty(l.id, 'visibility', 'none');
    m.setPaintProperty('background', 'background-color', '#f4f2ec');
    m.setLight({ anchor: 'viewport', color: '#ffffff', intensity: 0.32, position: [1.3, 200, 40] });
    // Satellite sits just above the background, so roads and labels stay on top of it.
    m.addSource('sat', { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
    m.addLayer({ id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' }, paint: { 'raster-saturation': -0.2 } }, styleLayers[1]?.id);
    for (const id of ['ctx', 'setback', 'road', 'faredge', 'plot', 'handles', 'draw']) m.addSource(id, { type: 'geojson', data: empty });
    m.addLayer({ id: 'road-fill', type: 'fill', source: 'road', paint: { 'fill-color': '#8b93a7', 'fill-opacity': 0.45 } });
    m.addLayer({ id: 'faredge', type: 'line', source: 'faredge', paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [2, 2] } });
    m.addLayer({ id: 'setback', type: 'fill', source: 'setback', paint: { 'fill-color': '#ff5a5f', 'fill-opacity': 0.32 } });
    m.addLayer({ id: 'plot-line', type: 'line', source: 'plot', paint: { 'line-color': '#ffd23f', 'line-width': 3 } });
    const ctxColor: maplibregl.ExpressionSpecification = ['case', ['get', 'est'], '#efebe3', '#e2ddd1'];
    m.addLayer({ id: 'ctx-far', type: 'fill-extrusion', source: 'ctx', filter: ['!', ['get', 'near']], paint: { 'fill-extrusion-color': ctxColor, 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': false } });
    // Neighbours next to the plot are see-through, so the plot and its setbacks stay readable.
    m.addLayer({ id: 'ctx-near', type: 'fill-extrusion', source: 'ctx', filter: ['get', 'near'], paint: { 'fill-extrusion-color': ctxColor, 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.38 } });
    m.addLayer(this.threeLayer());
    m.addLayer({ id: 'draw-line', type: 'line', source: 'draw', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#ffd23f', 'line-width': 2.5, 'line-dasharray': [2, 1] } });
    m.addLayer({ id: 'draw-pts', type: 'circle', source: 'draw', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#ffd23f', 'circle-stroke-color': '#111827', 'circle-stroke-width': 1.5 } });
    m.addLayer({ id: 'h-mid', type: 'circle', source: 'handles', filter: ['==', ['get', 'k'], 'e'], paint: { 'circle-radius': ['case', ['get', 'front'], 7, 5], 'circle-color': ['case', ['get', 'front'], '#60a5fa', '#ffffff'], 'circle-stroke-color': '#111827', 'circle-stroke-width': 1.5, 'circle-pitch-alignment': 'viewport' } });
    m.addLayer({ id: 'h-vert', type: 'circle', source: 'handles', filter: ['==', ['get', 'k'], 'v'], paint: { 'circle-radius': 7, 'circle-color': '#ffd23f', 'circle-stroke-color': '#111827', 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' } });
  }

  private threeLayer(): CustomLayerInterface {
    return {
      id: 'three', type: 'custom', renderingMode: '3d',
      onAdd: (map, gl) => {
        this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
        this.renderer.autoClear = false;
      },
      render: (_gl, args) => {
        if (!this.renderer) return;
        const mc = maplibregl.MercatorCoordinate.fromLngLat(this.origin, 0);
        const s = mc.meterInMercatorCoordinateUnits();
        const m = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]);
        const l = new THREE.Matrix4().makeTranslation(mc.x, mc.y, mc.z ?? 0).scale(new THREE.Vector3(s, -s, s));
        this.camera.projectionMatrix = m.multiply(l);
        this.renderer.resetState();
        this.renderer.render(this.tscene, this.camera);
      },
    };
  }

  private set(id: string, data: FC) { (this.map.getSource(id) as GeoJSONSource | undefined)?.setData(data); }

  private llRing(r: Ring): LL[] { const c = r.map(p => this.toLL(p)); return [...c, c[0]]; }

  // ---------- context ----------
  setContext(ctx: SiteContext, plotLL: LL[]) {
    this.ctx = ctx;
    this.refreshContext(plotLL);
    for (const mk of this.markers) mk.remove();
    this.markers = ctx.stations.map(s => {
      const el = document.createElement('div');
      el.className = 'station';
      el.textContent = s.name;
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([s.lon, s.lat]).addTo(this.map);
    });
  }

  /** Hide buildings standing on the plot: the project replaces them. */
  refreshContext(plotLL: LL[]) {
    if (!this.ctx) return;
    const feats: GeoJSON.Feature[] = [];
    const c = this.toLocal(centroidLL(plotLL));
    const R = Math.max(...plotLL.map(p => { const q = this.toLocal(p); return Math.hypot(q.x - c.x, q.y - c.y); })) + 35;
    for (const b of this.ctx.buildings) {
      const bc = centroidLL(b.ring);
      if (pointInRing(bc, plotLL)) continue;
      const q = this.toLocal(bc);
      const near = Math.hypot(q.x - c.x, q.y - c.y) < R;
      feats.push({ type: 'Feature', properties: { h: b.height, est: b.estimated, near }, geometry: { type: 'Polygon', coordinates: [b.ring] } });
    }
    this.set('ctx', fc(feats));
  }

  // ---------- site ----------
  renderSite(o: SiteRender) {
    this.ring = o.ring;
    const { plot, frontEdge, roadWidth } = o;
    const plotLL = this.llRing(plot);
    this.set('plot', fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: plotLL } }]));

    // Setback band: plot minus the allowed footprint.
    const holes = o.env.footprint.map(p => this.llRing(p.outer));
    this.set('setback', fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [plotLL, ...holes] } }]));

    // Road ribbon and its far edge, which the height rule measures to.
    const a = plot[frontEdge], b = plot[(frontEdge + 1) % plot.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const t = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, n = { x: t.y, y: -t.x };
    const P = (q: Pt, s: number, k: number): Pt => ({ x: q.x + t.x * s + n.x * k, y: q.y + t.y * s + n.y * k });
    const ext = 25;
    const ribbon = [P(a, -ext, 0), P(b, ext, 0), P(b, ext, roadWidth), P(a, -ext, roadWidth)];
    this.set('road', fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [this.llRing(ribbon)] } }]));
    this.set('faredge', fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [P(a, -ext, roadWidth), P(b, ext, roadWidth)].map(p => this.toLL(p)) } }]));
    const mid = P({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 0, roadWidth / 2);
    if (!this.roadMarker) {
      const el = document.createElement('div');
      el.className = 'road-tag';
      this.roadMarker = new maplibregl.Marker({ element: el }).setLngLat(this.toLL(mid)).addTo(this.map);
    }
    this.roadMarker.setLngLat(this.toLL(mid));
    this.roadMarker.getElement().textContent = `road ${roadWidth.toFixed(1)} m`;

    this.renderHandles(plot, frontEdge);
    this.buildEnvelope(o.showEnvelope ? o.env : null);
    this.buildDesign(o.design);
    this.map.triggerRepaint();
  }

  private renderHandles(plot: Ring, frontEdge: number) {
    if (this.mode === 'draw') { this.set('handles', fc([])); return; }
    const feats: GeoJSON.Feature[] = [];
    plot.forEach((p, i) => {
      const q = plot[(i + 1) % plot.length];
      feats.push({ type: 'Feature', properties: { k: 'e', i, front: i === frontEdge }, geometry: { type: 'Point', coordinates: this.toLL({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }) } });
    });
    plot.forEach((p, i) => feats.push({ type: 'Feature', properties: { k: 'v', i }, geometry: { type: 'Point', coordinates: this.toLL(p) } }));
    this.set('handles', fc(feats));
  }

  private clear(g: THREE.Group) {
    for (const c of [...g.children]) {
      g.remove(c);
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | undefined;
      mat?.dispose();
    }
  }

  private buildEnvelope(env: Envelope | null) {
    this.clear(this.envGroup);
    if (!env) return;
    for (const piece of env.pieces) {
      for (const poly of piece.region) {
        const geo = prism(poly, piece.top, 0);
        this.envGroup.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: COL.envelope, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })));
        this.envGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: COL.envelopeEdge, transparent: true, opacity: 0.85 })));
      }
    }
  }

  private buildDesign(d: Design | null) {
    this.clear(this.designGroup);
    if (!d) return;
    for (const f of d.floors) {
      const color = f.part === 'podium' ? COL.podium : f.part === 'tower' ? COL.tower : COL.block;
      for (const poly of f.region) {
        const slabTop = f.base + 0.35;
        // Glass band and a thin slab per floor, so storeys read clearly.
        const glass = prism(poly, () => f.top - 0.02, slabTop);
        this.designGroup.add(new THREE.Mesh(glass, new THREE.MeshLambertMaterial({ color, flatShading: true, side: THREE.DoubleSide })));
        const slab = prism(poly, () => slabTop, f.base);
        this.designGroup.add(new THREE.Mesh(slab, new THREE.MeshLambertMaterial({ color: COL.slab, flatShading: true, side: THREE.DoubleSide })));
      }
    }
  }

  // ---------- camera ----------
  fitPlot(ring: LL[], height: number, duration = 1200) {
    if (!ring.length) return;
    const b = new maplibregl.LngLatBounds();
    ring.forEach(p => b.extend(p));
    const cam = this.map.cameraForBounds(b, { padding: 70, bearing: -20, pitch: 55, maxZoom: 18.8 });
    if (!cam) return;
    // Pull back for tall buildings so the top stays in view.
    const zoom = (cam.zoom ?? 17) - Math.log2(1 + Math.max(height, 20) / 320);
    this.map.easeTo({ center: cam.center, zoom, bearing: -20, pitch: 55, duration });
  }

  // ---------- interaction ----------
  startDraw() {
    this.mode = 'draw';
    this.drawPts = [];
    this.map.doubleClickZoom.disable();
    this.map.getCanvas().style.cursor = 'crosshair';
    this.set('handles', fc([]));
    this.updateDraw(null);
  }

  cancelDraw() {
    this.mode = 'idle';
    this.drawPts = [];
    this.map.getCanvas().style.cursor = '';
    this.set('draw', fc([]));
    setTimeout(() => this.map.doubleClickZoom.enable(), 300);
  }

  private finishDraw() {
    const pts = dedupe(this.drawPts);
    if (pts.length < 3) return;
    this.cancelDraw();
    this.cb.onDrawFinished(pts);
  }

  private updateDraw(hover: LL | null) {
    const pts = hover ? [...this.drawPts, hover] : this.drawPts;
    const feats: GeoJSON.Feature[] = this.drawPts.map(p => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
    if (pts.length >= 2) feats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...pts, pts[0]] } });
    this.set('draw', fc(feats));
  }

  private bindInput() {
    const m = this.map;
    m.on('click', e => {
      if (this.mode !== 'draw') return;
      const ll: LL = [e.lngLat.lng, e.lngLat.lat];
      if (this.drawPts.length >= 3) {
        const p0 = m.project(this.drawPts[0]);
        if (Math.hypot(p0.x - e.point.x, p0.y - e.point.y) < 12) return this.finishDraw();
      }
      this.drawPts.push(ll);
      this.updateDraw(null);
    });
    m.on('dblclick', e => { if (this.mode === 'draw') { e.preventDefault(); this.finishDraw(); } });
    m.on('contextmenu', () => { if (this.mode === 'draw') this.finishDraw(); });
    m.on('click', 'h-mid', e => { if (this.mode === 'idle' && e.features?.[0]) this.cb.onFrontEdge(Number(e.features[0].properties!.i)); });
    m.on('mouseenter', 'h-vert', () => { if (this.mode === 'idle') m.getCanvas().style.cursor = 'grab'; });
    m.on('mouseleave', 'h-vert', () => { if (this.mode === 'idle' && this.dragIndex < 0) m.getCanvas().style.cursor = ''; });
    m.on('mouseenter', 'h-mid', () => { if (this.mode === 'idle') m.getCanvas().style.cursor = 'pointer'; });
    m.on('mouseleave', 'h-mid', () => { if (this.mode === 'idle') m.getCanvas().style.cursor = ''; });
    const startDrag = (e: maplibregl.MapLayerMouseEvent | maplibregl.MapLayerTouchEvent) => {
      if (this.mode !== 'idle' || !e.features?.[0]) return;
      e.preventDefault();
      this.dragIndex = Number(e.features[0].properties!.i);
      m.dragPan.disable();
      m.getCanvas().style.cursor = 'grabbing';
    };
    m.on('mousedown', 'h-vert', startDrag);
    m.on('touchstart', 'h-vert', startDrag);
    const move = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      if (this.mode === 'draw') { this.updateDraw([e.lngLat.lng, e.lngLat.lat]); return; }
      if (this.dragIndex < 0) return;
      const ring = this.ring.slice();
      ring[this.dragIndex] = [e.lngLat.lng, e.lngLat.lat];
      this.ring = ring;
      this.cb.onPlotEdited(ring, false);
    };
    m.on('mousemove', move);
    m.on('touchmove', move);
    const end = () => {
      if (this.dragIndex < 0) return;
      this.dragIndex = -1;
      m.dragPan.enable();
      m.getCanvas().style.cursor = '';
      this.cb.onPlotEdited(this.ring, true);
    };
    m.on('mouseup', end);
    m.on('touchend', end);
    window.addEventListener('keydown', ev => {
      if (this.mode !== 'draw') return;
      if (ev.key === 'Escape') this.cancelDraw();
      if (ev.key === 'Enter') this.finishDraw();
      if (ev.key === 'Backspace') { this.drawPts.pop(); this.updateDraw(null); }
    });
  }
}

/** Closed prism: bottom at z = bottom, top at z = top(p) per vertex (exact for planar tops). */
function prism(poly: Polygon, top: (p: Pt) => number, bottom: number): THREE.BufferGeometry {
  const rings = [poly.outer, ...poly.holes];
  const flat: number[] = [];
  const holeIdx: number[] = [];
  const pts: Pt[] = [];
  rings.forEach((r, i) => {
    if (i > 0) holeIdx.push(pts.length);
    for (const p of r) { flat.push(p.x, p.y); pts.push(p); }
  });
  const tri = earcut(flat, holeIdx, 2);
  const n = pts.length;
  const pos: number[] = [];
  for (const p of pts) pos.push(p.x, p.y, top(p));
  for (const p of pts) pos.push(p.x, p.y, bottom);
  const idx: number[] = [];
  for (let i = 0; i < tri.length; i += 3) {
    idx.push(tri[i], tri[i + 1], tri[i + 2]);
    idx.push(n + tri[i + 2], n + tri[i + 1], n + tri[i]);
  }
  let offset = 0;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const a = offset + i, b = offset + ((i + 1) % r.length);
      idx.push(a, n + a, n + b, a, n + b, b);
    }
    offset += r.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  return ng;
}

function dedupe(pts: LL[]): LL[] {
  const out: LL[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 1e-7 || Math.abs(q[1] - p[1]) > 1e-7) out.push(p);
  }
  return out;
}

export function centroidLL(r: LL[]): LL {
  let x = 0, y = 0;
  for (const p of r) { x += p[0]; y += p[1]; }
  return [x / r.length, y / r.length];
}

export function pointInRing(p: LL, r: LL[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

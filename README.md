# Plot feasibility · Bangkok ย.10

A browser tool that answers one question for a plot in Bangkok: **what can be built here?**

Draw a plot on the map and choose the side that faces the road. Enter the road's legal width and pick a building type. The tool then shows:

- the rules that apply, each with the clause it comes from
- the allowed building space in 3D, among the real surrounding buildings
- three concept designs, each with a pass/fail checklist

Everything updates live as you edit.

**Live:** https://bobbydra13.github.io/bangkok-envelope/

## Scope

- **Zone:** ย.10, high-density residential, under the Bangkok Comprehensive Plan B.E. 2556 (2013). The 2026 draft plan is not in force yet.
- **Building types:** condominium, hotel, office.
- **Test plot:** east side of Soi Sukhumvit 31, 12 m right-of-way. The zone comes from a JLL listing. It has **not** been checked on the official BMA zoning map. The parcel outline is illustrative.

## Rules used

All numbers were read from the primary legal text. See [docs/research.md](docs/research.md) for clauses, quotes and a corrections log.

| Rule | Source |
|---|---|
| FAR ≤ 8, open space ≥ 4% of floor area, half of open land planted | Plan ข้อ 17 (1), (2) |
| Hotels > 80 rooms and offices > 10,000 m² need a 12 m road or a station within 500 m | Plan ข้อ 17 (8), (10) |
| FAR bonus up to +20% (affordable housing, retention, green building) | Plan ข้อ 51–57 |
| Road setback by road width | MR 55 ข้อ 41 |
| Height ≤ 2 × distance to the far side of the road (sloped plane) | MR 55 ข้อ 44 |
| Open space: 30% of largest floor (10% non-residential), below 23 m | MR 55 ข้อ 33 |
| High-rise (≥ 23 m) or extra-large (≥ 10,000 m²): road access, 6 m clearances, paved 6 m fire road, FAR ≤ 10, open space 30% of plot | MR 33 ข้อ 2–6 |

Not used: the Bangkok Building Control Ordinance B.E. 2544. Only a consolidated copy was available, so it has not been checked against the official text.

## Assumptions

- The road's legal width (เขตทาง) is entered by the user. OpenStreetMap gives only a default for each road class.
- Planting for a high-rise is counted only inside the paved 6 m fire road. Half of **all** open land must be planted. This is the strict reading of ข้อ 17 (2).
- Hotel room count is estimated from floor area (55% efficiency, 36 m² per room). Office operating area is taken as floor area.
- The distance to a station is measured from the plot centre. The law measures from around the station.
- Surrounding buildings come from Overture Maps (OSM, Google, Microsoft footprints). Most have no recorded height, so heights are estimated and drawn lighter.

This is a feasibility study, not a permit check.

## Run locally

Requires Node 20.19+ or 22.12+.

```bash
npm ci
npm run dev       # http://localhost:5173
npm test          # engine tests (vitest)
npm run build     # production build in dist/
```

No API keys are needed. The map uses OpenFreeMap tiles. Context near the test plot is baked into `public/data/`. Elsewhere, roads and stations are fetched live from Overpass.

## Code

| File | What it does |
|---|---|
| `src/rules.ts` | Zone numbers, building classes, setbacks, use limits |
| `src/envelope.ts` | Allowed space: setbacks and the sloped road plane |
| `src/designs.ts` | Generates the three concept designs |
| `src/checks.ts` | Independent compliance checks for each design |
| `src/geom.ts` | Polygon operations (clipper-lib) |
| `src/scene.ts` | MapLibre map with a three.js layer for 3D |
| `src/osm.ts` | Road, station and building data |
| `src/main.ts` | UI and live update loop |

The checks do not reuse the generator's logic. They measure each design's geometry against the rules.

## Stack

TypeScript, Vite, MapLibre GL, three.js, clipper-lib, Vitest. Deployed to GitHub Pages by `.github/workflows/pages.yml`.

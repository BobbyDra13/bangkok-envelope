# Bangkok plot feasibility — research notes

Started 2026-12-05 09:21 UTC. Deadline 2026-12-07 09:21 UTC.
All numbers below were read from primary legal text (PDF → pdftotext), not summaries, unless marked.

## 1. Legal stack (which law sets what)

| Layer | Law | Sets |
|---|---|---|
| Zoning | Ministerial Regulation on Bangkok Comprehensive Plan B.E. 2556 (Royal Gazette vol.130 ตอน 41 ก, 16 May 2013) | Allowed uses, FAR, OSR, permeable area, FAR bonus |
| Building control (national) | MR 55 (B.E. 2543), as amended to MR 68 (2563) | Road setbacks, height vs road, boundary distances (<23 m), open space % |
| High-rise / extra-large | MR 33 (B.E. 2535), as amended by MR 50 (2540) | Road access, 6 m clearances, fire lane, FAR ≤ 10 |
| Bangkok local | Bangkok Building Control Ordinance B.E. 2544 | Bangkok versions of setback / height / open-space rules. **Unverified:** read only from an ASA consolidated copy, not checked against the gazette or the BMA text. Do not use in calculations until verified. |

Status: 2013 plan still in force. 4th revision is a draft (public hearing Aug–Nov 2026, enforcement expected 2027). Build on 2013, note the draft.

## 2. Zone table (2013 plan, verified from gazette)

| Zone | Max FAR | Min OSR (% of GFA) | FAR×OSR = open land as % of plot |
|---|---|---|---|
| ย.8 high-density residential | 6 | 5.0 | 30% |
| ย.9 | 7 | 4.5 | 31.5% |
| ย.10 | 8 | 4.0 | 32% |
| พ.1 commercial | 5 | 6.0 | 30% |
| พ.2 | 6 | 5.0 | 30% |
| พ.3 | 7 | 4.5 | 31.5% |
| พ.5 | 10 | 3.0 | 30% |

Lower: ย.1 1/40%, ย.2 1.5/20%, ย.3 2.5/12.5%, ย.4 3, ย.5 4/7.5%, ย.6 4.5/6.5%, ย.7 5.

Rules in every zone clause:
- OSR = uncovered open land ÷ total GFA of all buildings. It may not fall below the building-control minimum.
- ≥ 50% of the open space must be permeable, planted ground.
- Subdivided plots share the original plot's FAR and OSR.

Insight: FAR × OSR ≈ 30% everywhere. At full FAR, the zone plan's open-land need roughly equals MR 33's "30% of plot" rule for high-rise / extra-large buildings (see §5). It is not the same as MR 55's rule, which is 30% of the largest floor, not of the plot. Below max FAR, OSR needs less open land, and the building-control rule for that building class may then bind.

## 3. Condo use by zone (gazette)

- ย.5–ย.7: condo (อาคารอยู่อาศัยรวม) > 10,000 m² only on road ≥ 30 m wide, or within 500 m of a mass-transit station.
- ย.4: condo > 2,000 m² on the prohibited list. ย.3: > 1,000 m². Exceptions not yet read.
- พ.1–พ.3: condo > 5,000 m² restricted (read exact clause before using).
- ย.10 is ข้อ 17 (verified 2026-12-06). Its prohibited list includes (8) hotels > 80 rooms and (10) offices > 10,000 m² of operating area (พื้นที่ประกอบการ), unless on a public road with right-of-way ≥ 12 m or within 500 m of a mass-transit station. The app approximates operating area with GFA and room count from GFA (55% efficiency, 36 m² per key). Those two are assumptions, not law.
- **ย.8–ย.10, พ.4–พ.5: no zoning limit on condo size.** Road access is governed only by MR 33.
- 500 m from station is measured from the station platform edge (ข้อ 37).

## 4. FAR bonus (ข้อ 51–57)

| Clause | Bonus | Condition | Applies to condo? |
|---|---|---|---|
| 52 | ≤ +20% | Affordable / original-resident housing; added GFA ≤ 4× the affordable area | Yes |
| 53 | ≤ +20% | Public open space; added GFA ≤ 5× that space; only in ย.8–10, พ.2–5 | **No — public buildings only** |
| 54 | ≤ +20% | Public parking near stations, ≤ 30 m² per added space | **No — public buildings only** |
| 55 | 5% per 1 m³ retention per 50 m² land, max 20% | Rainwater retention | Yes |
| 56 | 5 / 10 / 15 / 20% | Green building certification level 1–4 | Yes |
| 57 | Total cap +20% | — | — |

Trap: summaries often say "+20% for public open space" without the public-building restriction.

## 5. Building control rules (verified)

Bangkok ordinance (BKK) clauses below are **unverified** (ASA consolidated copy only). Calculations use MR 55 / MR 33.

Road setback (MR 55 ข้อ 41; BKK ข้อ 50 unverified), for buildings > 2 storeys / > 8 m:
- Road < 10 m: 6 m from road centreline.
- Road 10–20 m: 1/10 of road width from road boundary.
- Road > 20 m: 2 m from road boundary.

Height vs road (MR 55 ข้อ 44; BKK ข้อ 49 unverified): height at any point ≤ 2 × horizontal distance from that point to the far edge of the nearest public road. This is a sloped plane (sky-exposure plane), not a flat cap.
- Two roads flanking, ≤ 60 m apart: measure to the wider road (MR 55 ข้อ 45).
- Corner plot: wider road governs, and the frontage on the narrower road is ≤ 60 m (ข้อ 46).
- BKK ข้อ 49 (unverified): within 100 m of a road ≥ 80 m wide, with a ≥ 12 m access, use the widest road.

High-rise (≥ 23 m) or extra-large (≥ 10,000 m²) — MR 33:
- ข้อ 2: GFA ≤ 30,000 m² needs a plot side ≥ 12 m on a public road ≥ 10 m right-of-way, continuous to another ≥ 10 m road. GFA > 30,000 m² needs the same with ≥ 18 m.
- ข้อ 3: a road with a ≥ 6.00 m traffic surface (ผิวการจราจร) around the building, uncovered, for fire trucks. It may lie inside a road setback zone. Because it is a paved surface, it cannot also count as planted ground.
- ข้อ 4: the outer edge of the building, above and below ground, ≥ 6 m from neighbours' land and from the public road.
- ข้อ 5: FAR ≤ 10. ข้อ 6: open space ≥ 30% of plot (residential), ≥ 10% (non-residential).

Low/mid-rise (< 23 m): openings ≥ 2 m from boundary (≤ 9 m tall), ≥ 3 m (9–23 m) (MR 55 ข้อ 50; BKK ข้อ 54 unverified). BKK ข้อ 55 (unverified): ≥ 1 m all round (≤ 15 m), ≥ 2 m (> 15 m).

Building-control open space depends on building class (cross-checked against source PDFs by Manas):

| Building | Rule | Residential minimum | Base |
|---|---|---|---|
| High-rise (≥ 23 m) **or** extra-large (≥ 10,000 m² total or on any one floor) | MR 33 ข้อ 6 | 30% | Plot area |
| Everything else (< 23 m and < 10,000 m²) | MR 55 ข้อ 33(1) | 30% | Largest single floor of the building |

Non-residential: 10% on the same base. A mixed-use building with residential use takes the residential rate.
Hotels: MR 55 ข้อ 1 lists โรงแรม as an example of อาคารสาธารณะ (public building), so hotels take the 10% rate under MR 55 ข้อ 33(2) and MR 33 ข้อ 6(2). Verified 2026-12-06.

Calculator logic:
1. Classify by height first, then GFA. Extra-large status alone also switches to MR 33.
2. Required open land = max(building-control rule above, zone OSR × total GFA).
3. ≥ 50% of the open land must be permeable, planted ground (zone clause). For a high-rise, the 6 m fire road (MR 33 ข้อ 3) is paved, so planting is counted only on open land inside that ring. This caps coverage at (F − 0.5·A) / 0.5, with F = area inside the 6 m ring and A = plot area.

The 23 m line matters in the design options: a 22 m mid-rise is held to 30% of its largest floor, while a 23 m+ tower is held to 30% of the plot and also triggers the 6 m clearances and road rules.

BKK ข้อ 52 (unverified) reads as 30% of land for residential. Not used until checked against the official text.

Trap: MR 55 ข้อ 51 (H/8, min 3 m, max 6 m) applies to **tanks, towers and structures**, not buildings. Some summaries apply it to buildings.

Definitions:
- High-rise = ≥ 23.00 m, measured from ground to roof-deck floor.
- GFA (MR 33) includes balconies, excludes roof deck.

## 6. Site data (measured)

Bbox Sukhumvit / Thonglor (13.715–13.745 N, 100.565–100.600 E):

| Source | Buildings | With height or levels |
|---|---|---|
| OSM (Overpass) | 14,045 | 360 (3%) |
| Overture 2026-11-18 | 23,053 | 335 (1.5%) |

Overture sources: OSM, Microsoft ML Buildings, Google Open Buildings.

Google Open Buildings 2.5D: covers Thailand, but heights are capped at 0–100 m (2016–2023) and need Earth Engine. Bangkok towers exceed 100 m.

Conclusion: footprints are good, heights are poor in open data. Options:
1. Google Photorealistic 3D Tiles: real geometry, needs a Map Tiles API key with a referrer limit. Verify Bangkok coverage.
2. OSM/Overture footprints, with heights where tagged plus a fallback, labelled as estimated.
3. Both: photoreal context plus clean footprints for analysis.

Roads: OSM geometry is good. Legal right-of-way width (เขตทาง) is not in OSM. The user enters it, with a default by road class.

Zone map: no open GIS layer for the 2013 plan found. The official viewer is at cpd.bangkok.go.th. Plan: the user picks or confirms the zone, and the tool is scoped to one zone.

## 7. Open decisions

- Which zone (ย.8 / ย.9 / ย.10)?
- 3D context source (Google 3D Tiles vs OSM extrusions).
- Stack (MapLibre + three.js / deck.gl / Cesium).

## Sources

- Gazette 2013 plan: https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf
- MR 55 (consolidated 2568): https://download.asa.or.th/03media/04law/cba/mr/mr43-55-upd68.pdf
- MR 33 (consolidated 2569): https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf
- Bangkok Building Control Ordinance 2544 (consolidated copy, unverified): https://download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf
- Plan status: https://en.wikipedia.org/wiki/Bangkok_Comprehensive_Plan, https://www.lad.co.th/en/post/what-changes-in-the-draft-bangkok-comprehensive-plan-2026-10-key-issues-to-review-before-the-90-day
- Overture release 2026-11-18.0 (S3), Overpass API
- Open Buildings 2.5D: https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings-temporal_v1

## Corrections log

- 2026-12-05: The notes said "residential ≥ 30% of the plot" for all buildings, citing MR 55 ข้อ 33. Manas checked the source PDFs. MR 55 ข้อ 33(1) is 30% of the **largest floor**, and only MR 33 ข้อ 6 (high-rise / extra-large) is 30% of the **plot**. Fixed in §2 and §5, and the calculator now switches rule by building class.
- 2026-12-05: Bangkok ordinance clauses were marked unverified. They were read only from an ASA consolidated copy.
- 2026-12-06: Verified from source text: ย.10 = Plan ข้อ 17 (FAR 8, OSR 4%, 50% permeable, prohibited items 8 and 10); hotel = public building (MR 55 ข้อ 1); MR 33 ข้อ 3 fire road is a paved traffic surface.
- 2026-12-06: Bug fixed. High-rise designs used the whole 6 m ring as open land and counted half of it as planted, but that ring is the paved fire road. Planting is now counted only inside the ring, which caps coverage (18% on the test plot). Design A moved to the rear strip to keep height: FAR 6.36 on a 12 m road, 7.96 on 25 m. Reading used: 50% of all open land (strict). The looser practice reading (50% of the OSR minimum) and grass-block fire lanes were not adopted, because neither could be confirmed from the text.

## 8. Build decisions (2026-12-05)

- **No Google billing.** MapLibre GL with OpenFreeMap vector tiles (no key). Esri imagery is an optional satellite layer.
- **3D context:** Overture 2026-11-18 footprints around the test site. 2,213 buildings: 1,117 from OSM, 912 from Google Open Buildings, 184 from Microsoft. Only 161 have a recorded height. The rest are estimated from footprint size (7 / 10 / 13 / 16 m) and drawn lighter. Baked into `public/data/site-buildings.json`, so there are no runtime calls.
- **Roads and stations:** OSM extract around the test site (`public/data/site-osm.json`). Elsewhere: live Overpass with retries. The public servers were often at capacity during the build.
- **Allowed space and designs** are drawn with three.js in a MapLibre custom layer, so the sloped road-height plane is exact (no stepping).
- **Test plot:** east side of Soi Sukhumvit 31, 12 m right-of-way. The zone is ย.10 **per a JLL listing, not verified on the official BMA map** (cityplangis.bangkok.go.th resets connections from outside Thailand). The parcel outline is illustrative.

// Every number here was read from the primary legal text. See docs/research.md.

export type BuildingType = 'condo' | 'hotel' | 'office';
export type BuildingClass = 'high' | 'low';

export const SOURCES = {
  plan: 'Bangkok Comprehensive Plan MR B.E. 2556 (2013)',
  mr55: 'Ministerial Regulation No. 55 (B.E. 2543)',
  mr33: 'Ministerial Regulation No. 33 (B.E. 2535)',
};

export const ZONE = {
  code: 'ย.10',
  name: 'High-density residential (inner city, next to the CBD and transit)',
  clause: 'Plan ข้อ 17',
  far: 8, // ข้อ 17 (1)
  osr: 0.04, // ข้อ 17 (2), open land ÷ total floor area
  permeableShareOfOpen: 0.5, // ข้อ 17 (2)
  bonusCap: 0.2, // ข้อ 57 (sum of ข้อ 51–56)
};

export const HIGH_RISE_HEIGHT = 23; // MR 33 ข้อ 1: ≥ 23.00 m
export const EXTRA_LARGE_AREA = 10000; // MR 33 ข้อ 1: ≥ 10,000 m² total or on any floor
export const MR33_MAX_FAR = 10; // MR 33 ข้อ 5
export const MR33_CLEARANCE = 6; // MR 33 ข้อ 4 (and fire lane width, ข้อ 3)
export const LOW_SIDE_SETBACK = 3; // MR 55 ข้อ 50 (2): walls with openings, 9–23 m tall
export const FRONTAGE_MIN = 12; // MR 33 ข้อ 2

export interface TypeSpec {
  label: string;
  residential: boolean; // drives the 30% vs 10% open-space rate
  floorToFloor: number;
  podiumFloorToFloor: number;
  towerDepth: number;
  towerPlate: number;
}

export const TYPES: Record<BuildingType, TypeSpec> = {
  condo: { label: 'Condominium', residential: true, floorToFloor: 3.0, podiumFloorToFloor: 4.0, towerDepth: 22, towerPlate: 1000 },
  hotel: { label: 'Hotel', residential: false, floorToFloor: 3.2, podiumFloorToFloor: 4.5, towerDepth: 20, towerPlate: 1100 },
  office: { label: 'Office', residential: false, floorToFloor: 4.0, podiumFloorToFloor: 4.5, towerDepth: 28, towerPlate: 1500 },
};

/** Hotels are public buildings under MR 55 ข้อ 1, so they take the non-residential rate. */
export const openRate = (t: BuildingType) => (TYPES[t].residential ? 0.3 : 0.1);

/** Road setback measured from the plot's road boundary (MR 55 ข้อ 41, buildings > 2 storeys / > 8 m). */
export function roadSetback(roadWidth: number): { value: number; text: string } {
  if (roadWidth < 10) {
    const v = Math.max(0, 6 - roadWidth / 2);
    return { value: v, text: `Road < 10 m: 6 m from centreline = ${v.toFixed(2)} m from plot edge` };
  }
  if (roadWidth <= 20) {
    const v = roadWidth / 10;
    return { value: v, text: `Road 10–20 m: 1/10 of road width = ${v.toFixed(2)} m` };
  }
  return { value: 2, text: 'Road > 20 m: 2 m from road boundary' };
}

export interface Setbacks { road: number; side: number; roadText: string; sideText: string }

export function setbacksFor(cls: BuildingClass, roadWidth: number): Setbacks {
  const r = roadSetback(roadWidth);
  if (cls === 'high') {
    return {
      road: Math.max(r.value, MR33_CLEARANCE),
      side: MR33_CLEARANCE,
      roadText: `max(MR 55 ข้อ 41: ${r.value.toFixed(2)} m, MR 33 ข้อ 4: 6 m)`,
      sideText: 'MR 33 ข้อ 4: 6 m from neighbours (also gives the 6 m fire lane, ข้อ 3)',
    };
  }
  return {
    road: r.value,
    side: LOW_SIDE_SETBACK,
    roadText: `MR 55 ข้อ 41: ${r.text}`,
    sideText: 'MR 55 ข้อ 50 (2): walls with openings, 9–23 m tall: 3 m',
  };
}

/** Use permission in ย.10 (Plan ข้อ 17, prohibited list items 8 and 10). Condos are not limited. */
export function usePermitted(type: BuildingType, gfa: number, roadWidth: number, nearStation: boolean): { ok: boolean; text: string } {
  const access = roadWidth >= 12 || nearStation;
  if (type === 'condo') return { ok: true, text: 'Condominiums are not restricted by size in ย.10' };
  if (type === 'hotel') {
    const rooms = hotelRooms(gfa);
    if (rooms <= 80) return { ok: true, text: `≈${rooms} rooms ≤ 80` };
    return { ok: access, text: `≈${rooms} rooms > 80: needs road ≥ 12 m or a station within 500 m (ข้อ 17 (8))` };
  }
  if (gfa <= 10000) return { ok: true, text: 'Office ≤ 10,000 m²' };
  return { ok: access, text: 'Office > 10,000 m²: needs road ≥ 12 m or a station within 500 m (ข้อ 17 (10))' };
}

/** Rough room count: 55% efficiency, 36 m² gross per key. An assumption, not law. */
export const hotelRooms = (gfa: number) => Math.floor((gfa * 0.55) / 36);

/** MR 33 ข้อ 2: road right-of-way needed for high-rise / extra-large buildings. */
export const requiredRoadForHigh = (gfa: number) => (gfa > 30000 ? 18 : 10);

export function classify(height: number, gfa: number, maxFloor: number): BuildingClass {
  return height >= HIGH_RISE_HEIGHT || gfa >= EXTRA_LARGE_AREA || maxFloor >= EXTRA_LARGE_AREA ? 'high' : 'low';
}

/** Largest hotel floor area that stays within a room count, using the same assumption as hotelRooms. */
export const maxHotelGfa = (rooms: number) => Math.floor(((rooms + 1) * 36) / 0.55) - 1;

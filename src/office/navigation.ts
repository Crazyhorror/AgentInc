import type { OfficeZone } from '../../shared/types';
import { deskOwner } from '../../shared/company';

export interface Vec2 {
  x: number;
  z: number;
}

export interface ZoneSlot {
  x: number;
  z: number;
  facingYaw: number; // radians around Y axis (0 = facing +Z, Math.PI = facing -Z)
  seated?: boolean;
}

/** Where every desk sits for the current team; built once per roster in OfficeScene. */
export interface OfficeLayout {
  count: number;
  /** Desk centres in roster order. */
  desks: Vec2[];
  deskIndexById: Record<string, number>;
  /** How far the east wing extends past the original room edge (x = 7). */
  wingWidth: number;
}

// Original 4 desks in the main room, then an east wing filled column by column (3 desks each).
const MAIN_DESKS: Vec2[] = [
  { x: -4.2, z: -3.55 },
  { x: 3.8, z: -3.55 },
  { x: -4.2, z: 0.55 },
  { x: 3.8, z: 0.55 },
];
const WING_START_X = 7.6;
const WING_COL_SPACING = 3.2;
const WING_ROWS = [-3.55, 0.55, 3.9];
const SEAT_OFFSET_Z = 0.95;

export function deskPosition(index: number): Vec2 {
  if (index < MAIN_DESKS.length) return MAIN_DESKS[index];
  const k = index - MAIN_DESKS.length;
  return { x: WING_START_X + Math.floor(k / WING_ROWS.length) * WING_COL_SPACING, z: WING_ROWS[k % WING_ROWS.length] };
}

export function buildOfficeLayout(agentIds: string[]): OfficeLayout {
  const desks = agentIds.map((_, i) => deskPosition(i));
  const deskIndexById: Record<string, number> = {};
  agentIds.forEach((id, i) => (deskIndexById[id] = i));
  const wingCols = Math.ceil(Math.max(0, agentIds.length - MAIN_DESKS.length) / WING_ROWS.length);
  return { count: agentIds.length, desks, deskIndexById, wingWidth: wingCols * WING_COL_SPACING };
}

const facing = (from: Vec2, to: Vec2) => Math.atan2(to.x - from.x, to.z - from.z);

// Spots around the CEO desk, nearest first, so whoever arrives first stands closest.
const CEO_SPOTS: Vec2[] = [
  { x: 2.05, z: 3.7 },
  { x: 2.05, z: 4.5 },
  { x: 3.2, z: 2.95 },
  { x: 4.4, z: 2.95 },
  { x: 2.05, z: 5.3 },
  { x: 5.5, z: 2.95 },
  { x: 2.6, z: 2.4 },
  { x: 3.8, z: 2.35 },
  { x: 5.0, z: 2.35 },
  { x: 1.4, z: 3.1 },
  { x: 1.4, z: 4.1 },
  { x: 1.4, z: 5.1 },
];
const CEO_CHAIR: Vec2 = { x: 4.0, z: 4.4 };
const MEETING_CENTER: Vec2 = { x: -0.2, z: -1.1 };
const LOUNGE_CENTER: Vec2 = { x: -4.2, z: 3.85 };

/** Standing/seating slot for one employee (`index` in roster order) in a zone; slots never overlap. */
export function getZoneSlot(zone: OfficeZone, index: number, layout: OfficeLayout): ZoneSlot {
  const n = Math.max(layout.count, 1);
  const owner = deskOwner(zone);
  if (owner !== null) {
    const ownerIndex = layout.deskIndexById[owner];
    const desk = layout.desks[ownerIndex ?? index] ?? deskPosition(index);
    const seat = { x: desk.x, z: desk.z + SEAT_OFFSET_Z };
    if (ownerIndex === undefined || ownerIndex === index) {
      return { ...seat, facingYaw: Math.PI, seated: true };
    }
    // Visiting a teammate: stand beside their chair, facing them.
    const spot = { x: seat.x + 0.78, z: seat.z + 0.1 };
    return { ...spot, facingYaw: facing(spot, seat), seated: false };
  }

  switch (zone) {
    case 'task_board': {
      const perRow = 6;
      const spot = { x: -1.5 + (index % perRow) * 0.6, z: -4.55 + Math.floor(index / perRow) * 0.6 };
      return { ...spot, facingYaw: Math.PI, seated: false };
    }
    case 'meeting_room': {
      const radius = n <= 4 ? 1.35 : 1.75;
      const angle = -Math.PI / 2 + (index / n) * Math.PI * 2;
      const spot = { x: MEETING_CENTER.x + Math.cos(angle) * radius, z: MEETING_CENTER.z + Math.sin(angle) * radius };
      return { ...spot, facingYaw: facing(spot, MEETING_CENTER), seated: false };
    }
    case 'coffee_lounge': {
      // Ellipse keeps people off the sofa (south) and the coffee counter (west).
      const angle = 0.4 + (index / Math.max(n, 4)) * Math.PI * 2;
      const spot = { x: LOUNGE_CENTER.x + Math.cos(angle) * 1.3, z: LOUNGE_CENTER.z + Math.sin(angle) * 0.85 };
      return { ...spot, facingYaw: facing(spot, LOUNGE_CENTER), seated: false };
    }
    case 'ceo_desk': {
      const spot = CEO_SPOTS[index % CEO_SPOTS.length];
      return { ...spot, facingYaw: facing(spot, CEO_CHAIR), seated: false };
    }
  }
  // Unknown or legacy zone names: send them home to their own desk.
  const desk = layout.desks[index] ?? deskPosition(index);
  return { x: desk.x, z: desk.z + SEAT_OFFSET_Z, facingYaw: Math.PI, seated: true };
}

// Grid parameters for A* pathfinding; the east edge grows with the desk wing.
const MIN_X = -6.25;
const BASE_MAX_X = 6.25;
const MIN_Z = -5.25;
const MAX_Z = 5.25;
const CELL = 0.5;

// Fixed furniture [minX, maxX, minZ, maxZ]; desks are added per layout.
const FIXED_OBSTACLES: Array<[number, number, number, number]> = [
  // Central Meeting Table
  [-1.25, 0.85, -1.9, -0.3],
  // Coffee counter along West wall
  [-6.7, -5.65, 3.1, 5.3],
  // Architectural File Shelf along West wall
  [-6.95, -5.9, 0.5, 2.8],
  // Coffee table in lounge
  [-4.75, -3.65, 3.55, 4.2],
  // CEO Executive Desk
  [2.85, 5.2, 3.7, 5.1],
];

interface NavGrid {
  cols: number;
  rows: number;
  blocked: boolean[][];
}

const gridCache = new Map<number, NavGrid>();

function getGrid(deskCount: number): NavGrid {
  const cached = gridCache.get(deskCount);
  if (cached) return cached;
  const desks = Array.from({ length: deskCount }, (_, i) => deskPosition(i));
  const maxX = Math.max(BASE_MAX_X, ...desks.map((d) => d.x + 1.6));
  const cols = Math.round((maxX - MIN_X) / CELL) + 1;
  const rows = Math.round((MAX_Z - MIN_Z) / CELL) + 1;
  const obstacles = [
    ...FIXED_OBSTACLES,
    ...desks.map((d): [number, number, number, number] => [d.x - 1.25, d.x + 1.25, d.z - 0.55, d.z + 0.5]),
  ];
  const blocked = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const x = MIN_X + c * CELL;
      const z = MIN_Z + r * CELL;
      return obstacles.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
    })
  );
  const grid = { cols, rows, blocked };
  gridCache.set(deskCount, grid);
  return grid;
}

export function findOfficePath(from: Vec2, to: Vec2, deskCount = 4): Vec2[] {
  const { cols: COLS, rows: ROWS, blocked: blockedGrid } = getGrid(deskCount);
  const worldToGrid = (x: number, z: number): [number, number] => [
    Math.max(0, Math.min(ROWS - 1, Math.round((z - MIN_Z) / CELL))),
    Math.max(0, Math.min(COLS - 1, Math.round((x - MIN_X) / CELL))),
  ];
  const gridToWorld = (r: number, c: number): Vec2 => ({ x: MIN_X + c * CELL, z: MIN_Z + r * CELL });
  const findNearestWalkable = (r0: number, c0: number): [number, number] => {
    if (!blockedGrid[r0][c0]) return [r0, c0];
    for (let rad = 1; rad <= 5; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nr = r0 + dr;
          const nc = c0 + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && !blockedGrid[nr][nc]) return [nr, nc];
        }
      }
    }
    return [r0, c0];
  };

  const distDirect = Math.hypot(to.x - from.x, to.z - from.z);
  if (distDirect < 0.35) return [to];

  const [sr0, sc0] = worldToGrid(from.x, from.z);
  const [gr0, gc0] = worldToGrid(to.x, to.z);
  const [sr, sc] = findNearestWalkable(sr0, sc0);
  const [gr, gc] = findNearestWalkable(gr0, gc0);

  const key = (r: number, c: number) => r * COLS + c;
  const startKey = key(sr, sc);
  const goalKey = key(gr, gc);

  const open = new Set<number>([startKey]);
  const cameFrom = new Map<number, number>();
  const gScore = new Map<number, number>([[startKey, 0]]);
  const fScore = new Map<number, number>([[startKey, Math.hypot(gr - sr, gc - sc)]]);

  const dirs: Array<[number, number, number]> = [
    [-1, 0, 1],
    [1, 0, 1],
    [0, -1, 1],
    [0, 1, 1],
    [-1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [1, 1, Math.SQRT2],
  ];

  while (open.size > 0) {
    let current = -1;
    let bestF = Infinity;
    for (const k of open) {
      const f = fScore.get(k) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        current = k;
      }
    }

    if (current === goalKey) {
      const raw: Vec2[] = [];
      let curr: number | undefined = current;
      while (curr !== undefined) {
        const r = Math.floor(curr / COLS);
        const c = curr % COLS;
        raw.push(gridToWorld(r, c));
        curr = cameFrom.get(curr);
      }
      raw.reverse();
      // Drop first point if very close to start, append exact destination
      if (raw.length > 1) raw.shift();
      raw[raw.length - 1] = to;
      return simplifyPath(raw);
    }

    open.delete(current);
    const cr = Math.floor(current / COLS);
    const cc = current % COLS;
    const cg = gScore.get(current) ?? Infinity;

    for (const [dr, dc, cost] of dirs) {
      const nr = cr + dr;
      const nc = cc + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
      if (blockedGrid[nr][nc]) continue;
      // Prevent diagonal corner cutting through furniture
      if (dr !== 0 && dc !== 0 && (blockedGrid[cr + dr][cc] || blockedGrid[cr][cc + dc])) continue;

      const nk = key(nr, nc);
      const tentative = cg + cost;
      if (tentative < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, current);
        gScore.set(nk, tentative);
        fScore.set(nk, tentative + Math.hypot(gr - nr, gc - nc));
        open.add(nk);
      }
    }
  }

  return [to];
}

function simplifyPath(points: Vec2[]): Vec2[] {
  if (points.length <= 2) return points;
  const result: Vec2[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = result[result.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    const dx1 = curr.x - prev.x;
    const dz1 = curr.z - prev.z;
    const dx2 = next.x - curr.x;
    const dz2 = next.z - curr.z;
    const cross = Math.abs(dx1 * dz2 - dz1 * dx2);
    if (cross > 0.01) {
      result.push(curr);
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

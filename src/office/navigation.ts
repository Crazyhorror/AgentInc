import type { AgentRole, OfficeZone } from '../../shared/types';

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

// Per-role standing/seating slots for every zone so multiple agents never clip
export function getZoneSlot(zone: OfficeZone, role: AgentRole): ZoneSlot {
  switch (zone) {
    case 'desk_pm':
      return { x: -4.2, z: -2.6, facingYaw: Math.PI, seated: true };
    case 'desk_engineer':
      return { x: 3.8, z: -2.6, facingYaw: Math.PI, seated: true };
    case 'desk_designer':
      return { x: -4.2, z: 1.5, facingYaw: Math.PI, seated: true };
    case 'desk_qa':
      return { x: 3.8, z: 1.5, facingYaw: Math.PI, seated: true };

    case 'task_board': {
      const offsets: Record<AgentRole, number> = { pm: -0.9, engineer: -0.3, designer: 0.3, qa: 0.9 };
      return { x: offsets[role], z: -4.55, facingYaw: Math.PI, seated: false };
    }

    case 'meeting_room': {
      const slots: Record<AgentRole, ZoneSlot> = {
        pm: { x: -0.2, z: -2.45, facingYaw: 0, seated: false },
        engineer: { x: 1.45, z: -1.1, facingYaw: -Math.PI / 2, seated: false },
        designer: { x: -1.85, z: -1.1, facingYaw: Math.PI / 2, seated: false },
        qa: { x: -0.2, z: 0.35, facingYaw: Math.PI, seated: false },
      };
      return slots[role];
    }

    case 'coffee_lounge': {
      const slots: Record<AgentRole, ZoneSlot> = {
        pm: { x: -5.1, z: 3.6, facingYaw: -Math.PI / 2, seated: false },
        engineer: { x: -3.2, z: 3.7, facingYaw: Math.PI / 3, seated: false },
        designer: { x: -4.5, z: 4.5, facingYaw: Math.PI, seated: false },
        qa: { x: -2.8, z: 4.6, facingYaw: -Math.PI / 3, seated: false },
      };
      return slots[role];
    }

    case 'ceo_desk': {
      const offsets: Record<AgentRole, Vec2> = {
        pm: { x: 2.05, z: 3.7 },
        engineer: { x: 2.05, z: 4.5 },
        designer: { x: 3.2, z: 2.95 },
        qa: { x: 4.4, z: 2.95 },
      };
      const pos = offsets[role];
      const yaw = Math.atan2(4.0 - pos.x, 4.4 - pos.z);
      return { x: pos.x, z: pos.z, facingYaw: yaw, seated: false };
    }
  }
}

// Grid parameters for A* pathfinding across the 14x12 office floor
const MIN_X = -6.25;
const MAX_X = 6.25;
const MIN_Z = -5.25;
const MAX_Z = 5.25;
const CELL = 0.5;
const COLS = Math.round((MAX_X - MIN_X) / CELL) + 1; // 26
const ROWS = Math.round((MAX_Z - MIN_Z) / CELL) + 1; // 22

// Axis-aligned solid obstacle rectangles [minX, maxX, minZ, maxZ]
const OBSTACLES: Array<[number, number, number, number]> = [
  // PM Desk
  [-5.45, -2.95, -4.1, -3.05],
  // Engineer Desk
  [2.55, 5.05, -4.1, -3.05],
  // Designer Desk
  [-5.45, -2.95, 0.0, 1.05],
  // QA Desk
  [2.55, 5.05, 0.0, 1.05],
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

const blockedGrid: boolean[][] = Array.from({ length: ROWS }, (_, r) =>
  Array.from({ length: COLS }, (_, c) => {
    const x = MIN_X + c * CELL;
    const z = MIN_Z + r * CELL;
    return OBSTACLES.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  })
);

function worldToGrid(x: number, z: number): [number, number] {
  const c = Math.max(0, Math.min(COLS - 1, Math.round((x - MIN_X) / CELL)));
  const r = Math.max(0, Math.min(ROWS - 1, Math.round((z - MIN_Z) / CELL)));
  return [r, c];
}

function gridToWorld(r: number, c: number): Vec2 {
  return { x: MIN_X + c * CELL, z: MIN_Z + r * CELL };
}

function findNearestWalkable(r0: number, c0: number): [number, number] {
  if (!blockedGrid[r0][c0]) return [r0, c0];
  for (let rad = 1; rad <= 5; rad++) {
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        const nr = r0 + dr;
        const nc = c0 + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && !blockedGrid[nr][nc]) {
          return [nr, nc];
        }
      }
    }
  }
  return [r0, c0];
}

export function findOfficePath(from: Vec2, to: Vec2): Vec2[] {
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

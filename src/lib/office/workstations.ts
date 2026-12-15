export type WorkstationLayout = {
  deskPixelX: number;
  deskPixelY: number;
  worldX: number;
  worldZ: number;
  seatWorldX: number;
  seatWorldZ: number;
  approachPoint: { x: number; y: number };
  seatPoint: { x: number; y: number };
  collisionId: string;
};

/** Resolve a workstation by its persisted desk assignment, never by query-array position. */
export function getWorkstationLayoutForDesk(desk: { workstationSlot: number } | null | undefined): WorkstationLayout | null {
  return desk ? getWorkstationLayout(desk.workstationSlot) : null;
}

/** Compact 2x4 layout sized to fit the real work area without overlapping rows. */
export function getWorkstationLayout(index: number): WorkstationLayout | null {
  if (!Number.isInteger(index) || index < 0 || index >= 8) return null;
  const deskPixelX = index % 2 === 0 ? 190 : 420;
  const deskPixelY = 112 + Math.floor(index / 2) * 78;
  const worldX = (deskPixelX - 550) / 50;
  const worldZ = (deskPixelY - 365) / 50;
  const seatPixelY = deskPixelY + 34;
  const approachPixelX = deskPixelX + (index % 2 === 0 ? 70 : -70);
  const approachPixelY = seatPixelY;
  return {
    deskPixelX,
    deskPixelY,
    worldX,
    worldZ,
    seatWorldX: worldX,
    seatWorldZ: (seatPixelY - 365) / 50,
    approachPoint: {
      x: (approachPixelX - 20) / 1.04,
      y: (approachPixelY - 20) / 0.69,
    },
    seatPoint: {
      x: (deskPixelX - 20) / 1.04,
      y: (seatPixelY - 20) / 0.69,
    },
    collisionId: `workstation-chair-${index + 1}`,
  };
}

export function getWorkstationSeat(index: number): { x: number; z: number } | null {
  const layout = getWorkstationLayout(index);
  return layout ? { x: layout.seatWorldX, z: layout.seatWorldZ } : null;
}

/**
 * Single source of truth for workstation mesh dimensions and their 2D navigation footprints.
 * Scene geometry is in Three.js world units; navigation converts world units to scene pixels.
 */
export const WORKSTATION_GEOMETRY = {
  deskTop: { width: 1.8, depth: 0.55, height: 0.12, centerY: 0.82 },
  deskLeg: { width: 0.07, depth: 0.07, height: 0.78, centerY: 0.39, offsetX: 0.7, offsetZ: 0.2 },
  monitorStand: { width: 0.66, height: 0.44, depth: 0.06, centerY: 1.23, offsetZ: -0.19 },
  monitorScreen: { width: 0.58, height: 0.34, depth: 0.025, centerY: 1.23, offsetZ: -0.15 },
  keyboard: { width: 0.48, height: 0.035, depth: 0.16, centerY: 0.91, offsetZ: 0.08 },
  chairSeat: { width: 0.65, height: 0.12, depth: 0.5, centerY: 0.43, offsetZ: 0.62 },
  chairBack: { width: 0.65, height: 0.58, depth: 0.1, centerY: 0.72, offsetZ: 0.8 },
} as const;

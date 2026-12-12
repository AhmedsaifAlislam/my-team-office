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

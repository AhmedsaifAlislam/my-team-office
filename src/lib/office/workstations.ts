export type WorkstationLayout = {
  deskPixelX: number;
  deskPixelY: number;
  worldX: number;
  worldZ: number;
  seatWorldX: number;
  seatWorldZ: number;
  approachPoint: { x: number; y: number };
};

/** Keep the logical seat, approach waypoint, and rendered furniture in one layout. */
export function getWorkstationLayout(index: number): WorkstationLayout | null {
  if (!Number.isInteger(index) || index < 0 || index >= 8) return null;
  const deskPixelX = 80 + 25 + (index % 2) * 195 + 61;
  const deskPixelY = 90 + 45 + Math.floor(index / 2) * 58 + 26;
  const worldX = (deskPixelX - 550) / 50;
  const worldZ = (deskPixelY - 365) / 50;
  const seatPixelY = deskPixelY + 52.5;
  const approachPixelY = deskPixelY + 112;
  return {
    deskPixelX,
    deskPixelY,
    worldX,
    worldZ,
    seatWorldX: worldX,
    seatWorldZ: (seatPixelY - 365) / 50,
    approachPoint: {
      x: (deskPixelX - 20) / 1.04,
      y: (approachPixelY - 20) / 0.69,
    },
  };
}

/** Convert a desk's stable position in the rendered workstation list to a seat. */
export function getWorkstationSeat(index: number): { x: number; z: number } | null {
  const layout = getWorkstationLayout(index);
  return layout ? { x: layout.seatWorldX, z: layout.seatWorldZ } : null;
}

export type OfficeWorldPoint = { x: number; z: number };

export const OFFICE_ZONE_BOUNDS = [
  { id: 'desk', x: 80, y: 90, w: 450, h: 315 },
  { id: 'boardroom', x: 625, y: 75, w: 310, h: 220 },
  { id: 'cafeteria', x: 665, y: 390, w: 270, h: 195 },
  { id: 'lazy_room', x: 255, y: 485, w: 310, h: 145 },
] as const;

const pxToWorldX = (px: number) => (px - 550) / 50;
const pxToWorldZ = (px: number) => (px - 365) / 50;

/** Matches the interim scene's 1100x730 coordinate placement exactly. */
export function officePointToWorld(point: { x: number; y: number }, index = 0): OfficeWorldPoint {
  const offsetX = ((index % 3) - 1) * 18;
  const offsetZ = ((Math.floor(index / 3) % 3) - 1) * 12;
  return {
    x: pxToWorldX(20 + point.x * 1.04 + offsetX),
    z: pxToWorldZ(20 + point.y * 0.69 + offsetZ),
  };
}

/** Resolve a WebGL floor hit to the same logical zone bounds as the CSS office. */
export function officeWorldPointToZone(x: number, z: number): string | null {
  const sceneX = (x * 50 + 550 - 20) / 1.04;
  const sceneY = (z * 50 + 365 - 20) / 0.69;
  return OFFICE_ZONE_BOUNDS.find((zone) =>
    sceneX >= zone.x && sceneX <= zone.x + zone.w &&
    sceneY >= zone.y && sceneY <= zone.y + zone.h
  )?.id ?? null;
}

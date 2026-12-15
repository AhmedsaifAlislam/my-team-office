'use client';

import { useEffect, useRef } from 'react';
import type { OfficeMovementVisual } from '@/lib/office/movement-visualization';
import type { OfficeWorldPoint } from '@/lib/office/scene-coordinates';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { getAgentZoneAnchor, isOfficeZone } from '@/lib/office/movement-planner';
import { officeMovementDirection, officeMovementPosition, parseOfficeWaypoints } from '@/lib/office/movement-visualization';
import { OFFICE_ZONE_BOUNDS, officePointToWorld, officeWorldPointToZone } from '@/lib/office/scene-coordinates';
import { getWorkstationLayout, getWorkstationSeat, WORKSTATION_GEOMETRY } from '@/lib/office/workstations';

type OfficeZone = 'desk' | 'boardroom' | 'cafeteria' | 'lazy_room';
type SceneAgent = { id: string; name: string; roleCode: string; color: string; zone: string; status: string };
type SceneDesk = { id: string; label: string; agentId: string; x: number; y: number; workstationSlot: number; isOccupied: boolean };
type SceneProps = {
  agents: SceneAgent[]; desks: SceneDesk[]; movements: OfficeMovementVisual[];
  selectedAgentId: string | null; manual: boolean; filter?: string; zoom: number;
  onSelectAgent?: (id: string) => void; onMoveAgent?: (id: string, zone: OfficeZone) => Promise<void> | void;
  onReady?: () => void; onFallback?: (error: Error) => void;
};
type SharedAgentAssets = { bodyGeometry: any; headGeometry: any; armGeometry: any; legGeometry: any; selectionGeometry: any; selectionMaterial: any; skin: any; dark: any };
type RuntimeApi = { syncFromProps: () => void; setZoom: (value: number) => void };
type PointerStart = { x: number; y: number; id: string | null };
type MovementVisualGroup = { group: any; marker: any; target: any };

const WORLD_WIDTH = 22;
const WORLD_DEPTH = 14.6;
const ZONE_COLORS: Record<string, number> = { desk: 0x29445b, boardroom: 0x344b62, cafeteria: 0x354a45, lazy_room: 0x354b48 };
const ZONES = OFFICE_ZONE_BOUNDS.map((zone) => ({ ...zone, color: ZONE_COLORS[zone.id] }));
const ROLE_COLORS: Record<string, number> = {
  ops_lead: 0xf5b84b,
  elaraby_sys: 0x51b9ed,
  idea_scout: 0xb68af5,
  app_auditor: 0x62d6a0,
};

function pxToWorldX(px: number) { return (px - 550) / 50; }
function pxToWorldZ(px: number) { return (px - 365) / 50; }
function normalizedForAgent(
  agent: SceneAgent,
  index: number,
  movements: OfficeMovementVisual[],
  desks: SceneDesk[],
  now: number,
  allAgents: SceneAgent[],
): OfficeWorldPoint | null {
  const movement = movements.find((item) => item.agentId === agent.id &&
    ['queued', 'moving', 'arrived'].includes(item.status));
  if (movement && !(movement.status === 'arrived' && movement.targetZone === 'desk')) {
    return officePointToWorld(officeMovementPosition(movement, now), 0);
  }
  const assignedDesk = desks.find((desk) => desk.agentId === agent.id);
  if (agent.zone === 'desk') {
    if (!assignedDesk) return null;
    const seat = getWorkstationSeat(assignedDesk.workstationSlot);
    return seat;
  }
  const zoneIndex = Math.max(0, allAgents.filter((item) => item.zone === agent.zone).findIndex((item) => item.id === agent.id));
  const point = getAgentZoneAnchor(isOfficeZone(agent.zone) ? agent.zone : 'desk', zoneIndex);
  return point ? officePointToWorld(point, 0) : null;
}
function box(parent: any, x: number, y: number, z: number, width: number, height: number, depth: number, material: any, castShadow = true): any {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function makeTextSprite(text: string): any {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas context is unavailable');
  context.fillStyle = 'rgba(8,16,26,.82)';
  context.beginPath();
  context.roundRect(8, 8, 496, 112, 24);
  context.fill();
  context.font = 'bold 42px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#eaf3fb';
  context.fillText(String(text).slice(0, 22), 256, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.65, 0.42, 1);
  sprite.position.y = 1.95;
  return sprite;
}
function addPlant(scene: any, x: number, z: number, materials: ReturnType<typeof buildEnvironment>) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.28, 8), materials.wood);
  pot.position.set(x, 0.14, z);
  pot.castShadow = true;
  scene.add(pot);
  for (let i = 0; i < 5; i += 1) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 5), materials.leaf);
    leaf.position.set(x + Math.cos(i * 1.25) * 0.12, 0.53, z + Math.sin(i * 1.25) * 0.12);
    leaf.rotation.z = (i - 2) * 0.18;
    leaf.castShadow = true;
    scene.add(leaf);
  }
}
function buildEnvironment(scene: any, desks: SceneDesk[] = []) {
  const materials = {
    floor: new THREE.MeshStandardMaterial({ color: 0x1a2d40, roughness: 0.92 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x52728c, roughness: 0.78 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x80694f, roughness: 0.76 }),
    darkWood: new THREE.MeshStandardMaterial({ color: 0x4b4a43, roughness: 0.8 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x536779, metalness: 0.42, roughness: 0.5 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x142431, emissive: 0x1c6070, emissiveIntensity: 0.5, roughness: 0.35 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x34566a, roughness: 0.82 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x8bd9e4, roughness: 0.18, metalness: 0.12, transparent: true, opacity: 0.2, transmission: 0.12 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x4ac9a7, emissive: 0x1c806d, emissiveIntensity: 0.65, roughness: 0.38 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x4f9d70, roughness: 0.8 }),
    zone: ZONES.map((zone) => new THREE.MeshStandardMaterial({ color: zone.color, roughness: 0.9 })),
  };

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_DEPTH), materials.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.08;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(22, 44, 0x426079, 0x294258);
  grid.position.y = -0.065;
  grid.material.transparent = true;
  grid.material.opacity = 0.22;
  scene.add(grid);

  const perimeter = new THREE.Group();
  const wallHeight = 1.15;
  box(perimeter, 0, wallHeight / 2, -WORLD_DEPTH / 2, WORLD_WIDTH, wallHeight, 0.12, materials.wall);
  box(perimeter, -WORLD_WIDTH / 2, wallHeight / 2, 0, 0.12, wallHeight, WORLD_DEPTH, materials.wall);
  box(perimeter, WORLD_WIDTH / 2, wallHeight / 2, 0, 0.12, wallHeight, WORLD_DEPTH, materials.wall);
  scene.add(perimeter);

  ZONES.forEach((zone, index) => {
    const x = pxToWorldX(zone.x + zone.w / 2);
    const z = pxToWorldZ(zone.y + zone.h / 2);
    const width = zone.w / 50;
    const depth = zone.h / 50;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, depth), materials.zone[index]);
    slab.position.set(x, 0.015, z);
    slab.receiveShadow = true;
    scene.add(slab);
    // Do not add a full-width raised trim here: it visually forms a solid
    // barrier across the room entrance but has no matching navigation collider.
    // The glass divider below is the only partition; its end gaps are walkable doorways.
    const label = makeTextSprite(zone.id === 'desk' ? 'FOCUS AREA' : zone.id === 'boardroom' ? 'MEETING ROOM' : zone.id === 'cafeteria' ? 'CAFETERIA' : 'LOUNGE');
    label.position.set(x, 1.02, z - depth / 2 + 0.45);
    label.scale.set(1.5, 0.34, 1);
    scene.add(label);
  });

  // Architectural glass dividers and illuminated zone thresholds.
  ZONES.forEach((zone) => {
    const x = pxToWorldX(zone.x + zone.w / 2);
    const z = pxToWorldZ(zone.y + zone.h / 2);
    const width = zone.w / 50;
    const depth = zone.h / 50;
    const dividerX = x + width / 2 - 0.04;
    box(scene, dividerX, 0.78, z - depth * 0.08, 0.055, 1.45, depth * 0.72, materials.glass, false);
    box(scene, dividerX, 1.53, z - depth * 0.08, 0.11, 0.055, depth * 0.72, materials.accent, false);
    const threshold = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.025, 0.055), materials.accent);
    threshold.position.set(x - width * 0.08, 0.075, z + depth / 2 - 0.06);
    threshold.material = materials.accent;
    scene.add(threshold);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.75, 8), materials.metal);
      post.position.set(x + side * (width / 2 - 0.04), 0.88, z - depth / 2 + 0.08);
      post.castShadow = true;
      scene.add(post);
    }
  });

  // Eight reusable workstations.
  for (const desk of desks) {
    const workstation = getWorkstationLayout(desk.workstationSlot);
    if (!workstation) continue;
    const x = workstation.worldX;
    const z = workstation.worldZ;
    const g = WORKSTATION_GEOMETRY;
    box(scene, x, g.deskTop.centerY, z, g.deskTop.width, g.deskTop.height, g.deskTop.depth, materials.wood);
    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        box(scene, x + sideX * g.deskLeg.offsetX, g.deskLeg.centerY, z + sideZ * g.deskLeg.offsetZ,
          g.deskLeg.width, g.deskLeg.height, g.deskLeg.depth, materials.metal);
      }
    }
    box(scene, x, g.monitorStand.centerY, z + g.monitorStand.offsetZ,
      g.monitorStand.width, g.monitorStand.height, g.monitorStand.depth, materials.metal);
    box(scene, x, g.monitorScreen.centerY, z + g.monitorScreen.offsetZ,
      g.monitorScreen.width, g.monitorScreen.height, g.monitorScreen.depth, materials.screen);
    box(scene, x, g.keyboard.centerY, z + g.keyboard.offsetZ,
      g.keyboard.width, g.keyboard.height, g.keyboard.depth, materials.darkWood);
    box(scene, x, g.chairSeat.centerY, z + g.chairSeat.offsetZ,
      g.chairSeat.width, g.chairSeat.height, g.chairSeat.depth, materials.seat);
    box(scene, x, g.chairBack.centerY, z + g.chairBack.offsetZ,
      g.chairBack.width, g.chairBack.height, g.chairBack.depth, materials.seat);
  }

  // Meeting table and six seats.
  const table = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.16, 32), materials.wood);
  table.position.set(pxToWorldX(780), 0.86, pxToWorldZ(185));
  table.castShadow = true;
  scene.add(table);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    box(scene, pxToWorldX(780) + Math.cos(angle) * 2.15, 0.48, pxToWorldZ(185) + Math.sin(angle) * 1.4, 0.72, 0.8, 0.72, materials.seat);
  }

  // Cafeteria counter, cafe table, and stools.
  box(scene, pxToWorldX(730), 0.66, pxToWorldZ(455), 2.2, 0.95, 0.62, materials.darkWood);
  const cafeTable = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.12, 20), materials.wood);
  cafeTable.position.set(pxToWorldX(860), 0.82, pxToWorldZ(520));
  scene.add(cafeTable);
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.45, 10), materials.seat);
    stool.position.set(pxToWorldX(860) + Math.cos(angle) * 1.25, 0.24, pxToWorldZ(520) + Math.sin(angle) * 1.1);
    scene.add(stool);
  }

  // Lounge sofa and accent plants.
  box(scene, pxToWorldX(390), 0.5, pxToWorldZ(555), 2.6, 0.65, 0.82, materials.seat);
  box(scene, pxToWorldX(390), 0.82, pxToWorldZ(590), 2.6, 0.68, 0.18, materials.seat);
  box(scene, pxToWorldX(355), 0.82, pxToWorldZ(555), 0.16, 0.55, 0.82, materials.seat);
  box(scene, pxToWorldX(425), 0.82, pxToWorldZ(555), 0.16, 0.55, 0.82, materials.seat);
  addPlant(scene, pxToWorldX(535), pxToWorldZ(590), materials);
  addPlant(scene, pxToWorldX(900), pxToWorldZ(270), materials);
  return materials;
}

function createAgent(agent: SceneAgent, shared: SharedAgentAssets): any {
  const group = new THREE.Group();
  group.userData.agentId = agent.id;
  const roleColor = ROLE_COLORS[agent.roleCode] ?? new THREE.Color(agent.color || '#65bce5').getHex();
  const uniform = new THREE.MeshStandardMaterial({ color: roleColor, roughness: 0.72 });
  const skin = shared.skin;
  const dark = shared.dark;
  const body = new THREE.Mesh(shared.bodyGeometry, uniform);
  body.position.y = 0.82;
  body.castShadow = true;
  group.add(body);
  const head = new THREE.Mesh(shared.headGeometry, skin);
  head.position.y = 1.43;
  head.castShadow = true;
  group.add(head);

  // Stylized but readable character details: hair, face, collar, ID badge and shoes.
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.195, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48), shared.dark);
  hair.position.set(0, 1.52, -0.025);
  group.add(hair);
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x263746 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), eyeMaterial);
    eye.position.set(side * 0.065, 1.445, 0.17);
    group.add(eye);
  }
  const collar = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.13, 4), shared.skin);
  collar.position.set(0, 1.16, 0.015);
  collar.rotation.y = Math.PI / 4;
  group.add(collar);
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.025), shared.selectionMaterial);
  badge.position.set(0.105, 0.98, 0.205);
  group.add(badge);
  const shoeMaterial = new THREE.MeshStandardMaterial({ color: 0x172635, roughness: 0.86 });
  for (const side of [-1, 1]) {
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.24), shoeMaterial);
    shoe.position.set(side * 0.13, 0.12, 0.055);
    group.add(shoe);
  }
  const leftArm = new THREE.Mesh(shared.armGeometry, uniform);
  leftArm.position.set(-0.29, 0.88, 0);
  leftArm.rotation.z = -0.2;
  group.add(leftArm);
  const rightArm = new THREE.Mesh(shared.armGeometry, uniform);
  rightArm.position.set(0.29, 0.88, 0);
  rightArm.rotation.z = 0.2;
  group.add(rightArm);
  const leftLeg = new THREE.Mesh(shared.legGeometry, dark);
  leftLeg.position.set(-0.13, 0.34, 0);
  group.add(leftLeg);
  const rightLeg = new THREE.Mesh(shared.legGeometry, dark);
  rightLeg.position.set(0.13, 0.34, 0);
  group.add(rightLeg);
  const ring = new THREE.Mesh(shared.selectionGeometry, shared.selectionMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.035;
  ring.visible = false;
  group.add(ring);
  const label = makeTextSprite(agent.name);
  group.add(label);
  group.userData.parts = { body, head, leftLeg, rightLeg, leftArm, rightArm, ring, uniform, label };
  group.traverse((item: any) => { if (item.isMesh) { item.castShadow = true; item.receiveShadow = true; } });
  return group;
}

export default function VirtualOfficeWebGLScene(props: SceneProps) {
  const { agents, desks, movements, selectedAgentId, manual, filter = 'all', zoom, onSelectAgent, onMoveAgent, onReady, onFallback } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimeRef = useRef<RuntimeApi | null>(null);
  const latestRef = useRef<SceneProps>(props);

  latestRef.current = { agents, desks, movements, selectedAgentId, manual, filter, zoom, onSelectAgent, onMoveAgent, onReady, onFallback };

  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return undefined;
    const canvas: HTMLCanvasElement = canvasElement;
    let renderer: any;
    let controls: any;
    let observer: ResizeObserver | null = null;
    let frame = 0;
    let disposed = false;
    let dragAgentId: string | null = null;
    let pointerStart: PointerStart | null = null;
    let wasControlsEnabled = true;

    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (error) {
      latestRef.current.onFallback?.(error instanceof Error ? error : new Error('WebGL renderer initialization failed'));
      return undefined;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1521);
    scene.fog = new THREE.Fog(0x0b1521, 22, 42);
    const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 90);
    camera.position.set(14.5, 17, 18);
    camera.lookAt(0, 0.2, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(canvas.clientWidth || 900, canvas.clientHeight || 580, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    scene.add(new THREE.HemisphereLight(0xbad8ee, 0x152331, 2.05));
    const keyLight = new THREE.DirectionalLight(0xffe4c3, 2.5);
    keyLight.position.set(-8, 16, 9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const materials = buildEnvironment(scene, latestRef.current.desks);
    const shared = {
      bodyGeometry: new THREE.CapsuleGeometry(0.22, 0.48, 4, 8),
      headGeometry: new THREE.SphereGeometry(0.19, 12, 10),
      armGeometry: new THREE.CapsuleGeometry(0.055, 0.28, 3, 6),
      legGeometry: new THREE.CapsuleGeometry(0.075, 0.28, 3, 6),
      selectionGeometry: new THREE.TorusGeometry(0.43, 0.025, 6, 24),
      selectionMaterial: new THREE.MeshBasicMaterial({ color: 0xffd166 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xe7b995, roughness: 0.82 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x263746, roughness: 0.8 }),
    };
    const agentGroups = new Map();
    const movementVisuals = new Map<string, MovementVisualGroup>();
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 0.3, 0);
    controls.enableDamping = false;
    controls.enablePan = true;
    controls.enableZoom = false;
    controls.minDistance = 11;
    controls.maxDistance = 45;
    controls.minPolarAngle = 0.55;
    controls.maxPolarAngle = 1.28;
    controls.maxAzimuthAngle = Math.PI * 0.85;
    controls.minAzimuthAngle = -Math.PI * 0.85;
    controls.addEventListener('change', renderOnce);

    function resize() {
      if (disposed) return;
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderOnce();
    }
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize);

    function renderOnce() {
      if (!disposed) renderer.render(scene, camera);
    }
    function updateMovementVisuals(now: number) {
      const current = latestRef.current;
      const activeIds = new Set<string>();
      for (const movement of current.movements) {
        if (movement.status !== 'queued' && movement.status !== 'moving') continue;
        activeIds.add(movement.id);
        const agentIndex = current.agents.findIndex((agent) => agent.id === movement.agentId);
        const agent = current.agents[agentIndex];
        if (agentIndex < 0 || !agent) continue;
        let visual = movementVisuals.get(movement.id);
        if (!visual) {
          const origin = { x: movement.originX, y: movement.originY };
          const destination = { x: movement.destinationX, y: movement.destinationY };
          const waypoints = parseOfficeWaypoints(movement.waypointsJson, origin, destination);
          const routePoints = waypoints.map((point) => {
            const world = officePointToWorld(point, 0);
            return new THREE.Vector3(world.x, 0.075, world.z);
          });
          const routeGeometry = new THREE.BufferGeometry().setFromPoints(routePoints);
          const roleColor = ROLE_COLORS[agent.roleCode] ?? new THREE.Color(agent.color || '#65bce5').getHex();
          const routeMaterial = new THREE.LineDashedMaterial({
            color: roleColor, dashSize: 0.22, gapSize: 0.12, transparent: true, opacity: 0.72,
          });
          const route = new THREE.Line(routeGeometry, routeMaterial);
          route.computeLineDistances();
          const group = new THREE.Group();
          group.add(route);
          const targetWorld = officePointToWorld(destination, 0);
          const target = new THREE.Mesh(
            new THREE.TorusGeometry(0.34, 0.035, 8, 32),
            new THREE.MeshBasicMaterial({ color: roleColor, transparent: true, opacity: 0.88 }),
          );
          target.rotation.x = -Math.PI / 2;
          target.position.set(targetWorld.x, 0.095, targetWorld.z);
          group.add(target);
          const marker = new THREE.Mesh(
            new THREE.SphereGeometry(0.105, 12, 10),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 }),
          );
          marker.position.y = 0.16;
          group.add(marker);
          scene.add(group);
          visual = { group, marker, target };
          movementVisuals.set(movement.id, visual);
        }
        const point = officeMovementPosition(movement, now);
        const world = officePointToWorld(point, 0);
        visual.marker.position.set(world.x, 0.16, world.z);
        const pulse = 1 + Math.sin(now * 0.006) * 0.12;
        visual.target.scale.setScalar(pulse);
        visual.group.visible = current.filter === 'all' || movement.sourceZone === current.filter || movement.targetZone === current.filter;
      }
      for (const [id, visual] of movementVisuals) {
        if (activeIds.has(id)) continue;
        scene.remove(visual.group);
        visual.group.traverse((object: any) => {
          object.geometry?.dispose?.();
          if (object.material) {
            if (Array.isArray(object.material)) object.material.forEach((material: any) => material.dispose());
            else object.material.dispose();
          }
        });
        movementVisuals.delete(id);
      }
    }

    function updateAgents(now: number) {
      const current = latestRef.current;
      const active = current.movements.filter((item) => item.status === 'queued' || item.status === 'moving');
      current.agents.forEach((agent, index) => {
        let group = agentGroups.get(agent.id);
        if (!group) {
          group = createAgent(agent, shared);
          agentGroups.set(agent.id, group);
          scene.add(group);
        }
        const position = normalizedForAgent(agent, index, current.movements, current.desks, now, current.agents);
        if (!position) {
          group.visible = false;
          return;
        }
        group.position.set(position.x, 0, position.z);
        const assignedDesk = current.desks.find((desk) => desk.agentId === agent.id);
        const latestMovement = current.movements.find((item) => item.agentId === agent.id &&
          ['queued', 'moving', 'arrived'].includes(item.status));
        const seatedAtAssignedDesk = agent.zone === 'desk' && Boolean(assignedDesk) &&
          (!latestMovement || (latestMovement.status === 'arrived' && latestMovement.targetZone === 'desk'));
        const currentMovement = active.find((item) => item.agentId === agent.id);
        group.visible = current.filter === 'all' || agent.zone === current.filter || currentMovement?.targetZone === current.filter;
        group.userData.parts.ring.visible = current.selectedAgentId === agent.id;
        const movement = active.find((item) => item.agentId === agent.id);
        const started = movement?.startedAt ? Date.parse(movement.startedAt) : Number.NaN;
        const movingNow = movement && Number.isFinite(started) && now < started + Math.max(1, movement.durationMs);
        if (seatedAtAssignedDesk && !movingNow) {
          group.rotation.y = Math.PI;
          group.userData.parts.body.position.y = 0.68;
          group.userData.parts.head.position.y = 1.25;
          group.userData.parts.leftLeg.position.set(-0.13, 0.36, -0.22);
          group.userData.parts.rightLeg.position.set(0.13, 0.36, -0.22);
          group.userData.parts.leftLeg.rotation.x = -1.18;
          group.userData.parts.rightLeg.rotation.x = -1.18;
          group.userData.parts.leftArm.position.set(-0.27, 0.78, -0.08);
          group.userData.parts.rightArm.position.set(0.27, 0.78, -0.08);
          group.userData.parts.leftArm.rotation.set(-0.82, 0, -0.12);
          group.userData.parts.rightArm.rotation.set(-0.82, 0, 0.12);
        } else {
          group.userData.parts.body.position.y = 0.82;
          group.userData.parts.head.position.y = 1.43;
          group.userData.parts.leftLeg.position.set(-0.13, 0.34, 0);
          group.userData.parts.rightLeg.position.set(0.13, 0.34, 0);
          group.userData.parts.leftLeg.rotation.x = 0;
          group.userData.parts.rightLeg.rotation.x = 0;
          group.userData.parts.leftArm.position.set(-0.29, 0.88, 0);
          group.userData.parts.rightArm.position.set(0.29, 0.88, 0);
          group.userData.parts.leftArm.rotation.set(0, 0, -0.2);
          group.userData.parts.rightArm.rotation.set(0, 0, 0.2);
        }
        if (movingNow && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const direction = officeMovementDirection(movement, now);
          const worldX = direction.x * 1.04;
          const worldZ = direction.y * 0.69;
          if (Math.hypot(worldX, worldZ) > 0.0001) group.rotation.y = Math.atan2(worldX, worldZ);
          const gait = Math.sin(now * 0.014) * 0.62;
          group.userData.parts.leftLeg.rotation.x = gait;
          group.userData.parts.rightLeg.rotation.x = -gait;
          group.userData.parts.leftArm.rotation.x = -gait * 0.42;
          group.userData.parts.rightArm.rotation.x = gait * 0.42;
        }
      });
      updateMovementVisuals(now);
      for (const [id, group] of agentGroups) {
        if (!current.agents.some((agent) => agent.id === id)) {
          scene.remove(group);
          group.userData.parts.uniform.dispose();
          group.userData.parts.label.material.map?.dispose();
          group.userData.parts.label.material.dispose();
          agentGroups.delete(id);
        }
      }
    }
    function hasAnimatingMovement(now: number) {
      return latestRef.current.movements.some((movement) => {
        if (movement.status !== 'moving' || !movement.startedAt) return false;
        const start = Date.parse(movement.startedAt);
        return Number.isFinite(start) && now < start + Math.max(1, movement.durationMs);
      });
    }
    function animate(now: number) {
      if (disposed) return;
      updateAgents(now);
      renderer.render(scene, camera);
      if (hasAnimatingMovement(Date.now()) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        frame = window.requestAnimationFrame(animate);
      } else {
        frame = 0;
      }
    }
    function syncFromProps() {
      updateAgents(Date.now());
      renderOnce();
      if (!frame && hasAnimatingMovement(Date.now()) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        frame = window.requestAnimationFrame(animate);
      }
    }
    function pickAgent(event: PointerEvent): string | null {
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const roots = [...agentGroups.values()];
      const hit = raycaster.intersectObjects(roots, true)[0];
      if (!hit) return null;
      let node = hit.object;
      while (node && !node.userData.agentId) node = node.parent;
      return node?.userData.agentId ?? null;
    }
    function onPointerDown(event: PointerEvent) {
      const id = pickAgent(event);
      pointerStart = { x: event.clientX, y: event.clientY, id };
      if (latestRef.current.manual && id) {
        dragAgentId = id;
        wasControlsEnabled = controls.enabled;
        controls.enabled = false;
        canvas.setPointerCapture?.(event.pointerId);
      }
    }
    function onPointerUp(event: PointerEvent) {
      const moved = Boolean(pointerStart && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 6);
      const draggedAgentId = dragAgentId;
      if (draggedAgentId && moved) {
        const rect = canvas.getBoundingClientRect();
        pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
        const hit = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(floorPlane, hit)) {
          const target = officeWorldPointToZone(hit.x, hit.z);
          if (target && isOfficeZone(target)) {
            Promise.resolve(latestRef.current.onMoveAgent?.(draggedAgentId, target)).catch(() => {});
          }
        }
      } else if (pointerStart?.id && !moved) {
        // A click selects the employee; it must never be interpreted as a move command.
        latestRef.current.onSelectAgent?.(pointerStart.id);
      }
      dragAgentId = null;
      controls.enabled = wasControlsEnabled;
      pointerStart = null;
      syncFromProps();
    }
    function onPointerCancel() {
      if (dragAgentId) controls.enabled = wasControlsEnabled;
      dragAgentId = null;
      pointerStart = null;
      syncFromProps();
    }
    function onContextLost(event: Event) {
      event.preventDefault();
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      latestRef.current.onFallback?.(new Error('WebGL context lost'));
    }
    function onContextRestored() {
      if (disposed) return;
      // Three.js rebuilds its internal WebGL state after the browser restores
      // the context. Re-sync the latest domain snapshot before returning to 3D.
      syncFromProps();
      latestRef.current.onReady?.();
      if (hasAnimatingMovement(Date.now()) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        if (frame) window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(animate);
      }
    }
    canvas.addEventListener('pointerdown', onPointerDown, true);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    canvas.addEventListener('webglcontextrestored', onContextRestored, false);

    runtimeRef.current = { syncFromProps, setZoom(value) { const direction = camera.position.clone().sub(controls.target).normalize(); camera.position.copy(controls.target).addScaledVector(direction, 23.5 / Math.max(0.4, value)); controls.update(); renderOnce(); } };
    updateAgents(Date.now());
    renderOnce();
    latestRef.current.onReady?.();

    if (hasAnimatingMovement(Date.now()) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      frame = window.requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown, true);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
      controls?.removeEventListener('change', renderOnce);
      controls?.dispose();
      for (const visual of movementVisuals.values()) {
        scene.remove(visual.group);
      }
      movementVisuals.clear();
      for (const group of agentGroups.values()) {
        group.userData.parts.uniform.dispose();
        group.userData.parts.label.material.map?.dispose();
        group.userData.parts.label.material.dispose();
      }
      scene.traverse((object: any) => {
        if (object.geometry && object.geometry !== shared.bodyGeometry && object.geometry !== shared.headGeometry &&
          object.geometry !== shared.armGeometry && object.geometry !== shared.legGeometry &&
          object.geometry !== shared.selectionGeometry) object.geometry.dispose();
        if (object.material && !Array.isArray(object.material) && object.material !== shared.selectionMaterial &&
          object.material !== shared.skin && object.material !== shared.dark) { object.material.map?.dispose?.(); object.material.dispose(); }
      });
      Object.values(shared).forEach((value) => value?.dispose?.());
      Object.values(materials).forEach((value) => {
        if (Array.isArray(value)) value.forEach((material) => material.dispose());
        else value?.dispose?.();
      });
      renderer.dispose();
      renderer.forceContextLoss?.();
      runtimeRef.current = null;
    };
  }, []);

  useEffect(() => {
    runtimeRef.current?.syncFromProps?.();
    runtimeRef.current?.setZoom?.(zoom);
  }, [agents, desks, movements, selectedAgentId, filter, zoom]);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none outline-none" aria-label="مشهد المكتب ثلاثي الأبعاد" role="img" />;
}

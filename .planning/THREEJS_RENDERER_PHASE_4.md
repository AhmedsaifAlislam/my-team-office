> **Historical document notice (2026-12-15):** This phase record belongs to the earlier `feature/virtual-office-rebuild-20261208` / PR #40 workstream. It is retained as implementation history, not as the active roadmap or proof of current product acceptance. The authoritative status and remaining gates are in [docs/virtual-office/UNIFIED_ROADMAP.md](../docs/virtual-office/UNIFIED_ROADMAP.md). "Implemented"/"CI passed" below refers only to the scoped historical phase and its stated tests; it does not mean browser/WebGL verified or owner accepted. Do not use this document to report the current office as complete.

---

# True 3D Renderer — Phase 4

**Branch:** `feature/virtual-office-rebuild-20261208`  
**PR:** #40 (Draft)  
**Status:** Implemented and validated in CI run `48084089570`.  
**Boundary:** Real WebGL scene is implemented; this is not yet the complete autonomous office simulation.

## 1. Implementation

- Added pinned `three@0.187.0` as a runtime dependency and updated the npm lockfile.
- Added a lazy-loaded client-only WebGL renderer. WebGL initialization occurs after mount; it does not access browser APIs during server rendering.
- Kept the existing `VirtualOffice3D` shell, inspector, roster, chat links, zone filters, manual controls, and CSS scene as fallback.
- Built the room with procedural geometry: floor, zone slabs, perimeter and room walls, desks, monitors, chairs, meeting table/seats, cafeteria counter/table/stools, lounge sofa, and plants.
- Added low-poly staff models with role-colored uniforms, name sprites, selection rings, and simple procedural leg motion while walking.
- Added perspective camera and constrained OrbitControls for rotation and pan. Existing zoom controls now adjust camera distance.
- Added raycast selection and manual drag-to-zone. Drop targets call the existing authenticated movement command; the renderer does not mutate canonical state.
- Reused Phase 3 movement interpolation and persisted route data. The renderer maps the same normalized coordinates and zone bounds as the CSS fallback.
- Added a CSS fallback for unavailable WebGL or context loss.
- Added lifecycle cleanup for controls, observers, event listeners, animation frames, geometry, materials, textures, and renderer.
- Render loop is on-demand while idle and runs only while a movement is in progress. Device pixel ratio is capped at 1.5; reduced-motion preference disables continuous motion.
- Added pure coordinate conversion and zone hit-test tests.

## 2. Validation

CI run `48084089570` passed:
- Disposable SQLite migrations
- Movement domain tests
- Movement API/SQLite integration tests
- Movement waypoint interpolation tests
- WebGL coordinate and zone hit-test tests
- TypeScript validation
- Production build

CI does not exercise a real GPU/WebGL context. A manual browser smoke test on the user's local machine is still required to verify the renderer, camera controls, raycasting, and context fallback.

## 3. Local acceptance checklist

1. Pull the latest branch and run `npm ci`.
2. Start the app and open the office page.
3. Confirm the footer reports `WEBGL 3D`; `CSS FALLBACK` means WebGL could not initialize.
4. Rotate and pan the camera; use the zoom controls and mouse wheel.
5. Select agents in the scene and from the roster; verify the selection ring follows.
6. Enable manual control, drag an agent into each room, and verify the server command starts a persisted movement.
7. Reload during a movement; verify the agent resumes at the correct interpolated location.
8. Wait for arrival; verify the agent settles at the destination without snapping.
9. Enable OS reduced-motion preference and verify continuous movement animation stops while the scene remains usable.
10. Check browser console for WebGL errors and verify the CSS fallback appears if WebGL is disabled.

## 4. Deferred

- Task-aware autonomous destination selection and scheduling.
- Collision avoidance and reservation-based path planning.
- Meetings, shared board interactions, and real-time SSE/WebSocket updates.
- GLTF assets, facial animation, detailed skeletal rigs, advanced post-processing, and photorealistic lighting.
- Automated browser/WebGL and performance acceptance on the user's RTX 5060 machine.

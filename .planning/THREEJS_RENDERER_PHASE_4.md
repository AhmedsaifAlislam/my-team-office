# True 3D Renderer — Phase 4 Analysis & Plan

**Branch:** `feature/virtual-office-rebuild-20261208`  
**PR:** #40 (Draft)  
**Prerequisite:** Phase 3 passed CI run `48082581651`.  
**Status:** Plan approved for implementation on this branch.  
**Scope boundary:** Replace the CSS-perspective scene renderer with a real WebGL scene. Do not add task-driven autonomy or change movement persistence in this phase.

## 1. Current constraints

- The current office is a CSS-perspective composition, not a 3D engine.
- Movement routes and normalized 0..1000 waypoints are server-authored and already covered by tests.
- The scene snapshot returns presentation-safe active and recently-arrived movements.
- The existing office shell, inspector, roster, zone filters, chat links, manual controls, and movement API should remain the interaction surface.
- The repository uses Next.js 15 / React 19 and currently has no Three.js dependency.
- No external GLTF/texture assets are required for the first real-3D slice; procedural low-poly geometry avoids asset licensing and network dependencies.

## 2. Renderer architecture

1. Add pinned `three` runtime dependency and update the npm lockfile.
2. Build a client-only `VirtualOfficeWebGLScene` component. Keep WebGL initialization inside `useEffect`; never access `window`, `document`, or WebGL during server rendering.
3. Keep the existing `VirtualOffice3D` shell as the accessible DOM control layer. Replace only the scene viewport when WebGL initializes successfully.
4. Keep the current CSS scene as a real fallback when WebGL is unavailable, context creation fails, or the context is lost.
5. Reuse Phase 3 movement interpolation helpers; convert normalized scene coordinates into Three.js world X/Z coordinates. Do not duplicate route/ETA logic.
6. Build the first environment from reusable procedural geometry:
   - floor and room zones;
   - low walls / room boundaries;
   - desks, monitors, chairs, meeting table, cafeteria counter, lounge furniture, and plants;
   - role-colored low-poly staff characters with simple procedural walk animation.
7. Use a perspective camera with OrbitControls constrained to a useful isometric range. Preserve zoom and add orbit/pan without allowing the camera to flip under the floor.
8. Add raycast selection and optional manual drag-to-zone. The drop action must call the existing authenticated movement callback; it must never mutate scene state directly.
9. Render on demand when idle. Run a requestAnimationFrame loop only while movements are active or while controls require updates. Respect `prefers-reduced-motion`.
10. Cap device pixel ratio at 1.5 by default, enable restrained shadows, reuse geometry/materials, and dispose renderer, controls, geometries, materials, observers, and listeners on unmount.
11. If WebGL is unavailable, show the current CSS-perspective renderer and keep every existing control usable.

## 3. Coordinate contract

- Persisted coordinates remain normalized 0..1000.
- World X = `(x / 1000 - 0.5) * 22`.
- World Z = `(y / 1000 - 0.5) * 14.6`.
- Three.js Y is vertical only; movement interpolation remains in the existing X/Y normalized plane.
- Zone bounds must be defined once in the scene layer and mapped consistently for manual drop targets.
- Static zone anchors and movement destination anchors must resolve to the same world coordinates to prevent arrival snapping.

## 4. Performance and lifecycle gates

- No unbounded per-frame allocations.
- Reuse shared geometries/materials; do not create a material for every frame.
- No permanent 60fps render loop when there are no movements and no camera interaction.
- Device pixel ratio capped; shadows use one key directional light and low-resolution shadow map.
- Handle WebGL context loss by switching to CSS fallback, not a blank viewport.
- Cleanup must release WebGL resources and all event listeners.

## 5. Validation

- Keep Phase 3 interpolation unit tests and API/SQLite integration tests.
- Add pure coordinate conversion and zone-hit-test tests.
- Add a renderer smoke test where practical; browser/WebGL visual acceptance remains a separate manual check if headless CI has no GPU.
- CI must pass migrations, movement domain tests, API/SQLite tests, visualization tests, coordinate tests, TypeScript, and production build.
- Explicitly record if the CI environment cannot exercise an actual GPU/WebGL context.

## 6. Deferred

- Task-aware autonomous destination selection and scheduling.
- Collision avoidance and reservation-based path planning.
- Meetings, shared board interactions, and real-time SSE/WebSocket updates.
- GLTF assets, facial animation, detailed skeletal rigs, advanced post-processing, and photorealistic lighting.
- Browser-driven visual/performance acceptance on the user's local RTX 5060 machine.

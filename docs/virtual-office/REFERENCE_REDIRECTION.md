# Virtual Office Reference Redesign

## Decision
Rebuild the Virtual Office as one coherent AI-operations product. The 3D scene is the primary spatial interface, not the entire product.

## Reference roles
1. LEVELS — primary product language: AI operations dashboard, clear hierarchy, concise metrics, confident SaaS UI.
2. Office Workspace Management Dashboard — workspace administration, navigation, controls, status visibility.
3. Guildhall — agents as visible inhabitants with identity, presence, and meaningful spatial behavior. Borrow the living-office concept, not pixel-art rendering; the product remains full 3D.
4. Spacetihq (26240290) — space utilization, occupancy, availability, and operational analytics.
5. Spacetihq (25775994) — alternate visual treatment and dashboard composition for space-management information.

## Product layout
- Global shell: compact navigation, brand, system health, active-agent and alert indicators.
- Main workspace: real Three.js scene with four named zones, agent selection, camera controls, and explicit manual/automatic movement mode.
- Agent inspector: identity, role, current state, current zone, model, and available actions.
- Space utilization: per-zone occupancy and capacity/availability indicators. Current data only supports observed occupancy; do not invent capacity.
- Activity stream: movement events derived from persisted movement records. Do not fabricate task or meeting events.
- Responsive behavior: scene remains primary; inspector and operational panels stack below it on narrow screens.

## Data integrity
- Agent identity, status, role, zone, and model come from the existing scene API.
- Active movement state comes from persisted movement visualization records.
- Occupancy counts use canonical agent zones; in-flight destinations are shown separately as movement intent.
- No demo values presented as live values.
- No new database schema, migration, or API endpoint in the first UI pass.
- Preserve authenticated movement API, idempotency, task-driven movement, profile/chat links, and reduced-motion behavior.

## Visual direction
- Dark, premium operations-console palette with restrained teal/green status accents.
- Strong information hierarchy, subtle borders, layered panels, high-contrast typography.
- Spatial visualization should feel like a designed architectural model, not a generic block diagram.
- Avoid pixel art, toy-like UI, oversized empty canvas, and decorative metrics.

## Acceptance gates
1. Reference-aligned layout and hierarchy.
2. Every displayed metric is derived from existing data and labeled accurately.
3. Manual movement and automatic/task-driven movement remain distinct and conflict-safe.
4. Existing navigation, profile, chat, filters, and responsive behavior remain available.
5. TypeScript, lint/build, movement tests, and a real browser visual review pass.
6. No production/local database migration or write is performed during UI work.

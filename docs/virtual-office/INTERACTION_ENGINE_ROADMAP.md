# Virtual Office — Interaction Engine Roadmap

This document defines the next behavior layer after collision-safe navigation and assigned workstation occupancy.

## Product behavior

Agents are persistent team members with a home workstation. Their default work state is seated at that workstation, facing their monitor. Leaving the desk must be caused by a meaningful work or social event, not random wandering.

## Interaction scenarios

### Manager ↔ employee
1. A manager creates a review, check-in, or delegation interaction for one employee.
2. The employee receives an interaction event and a target location.
3. Both agents reserve distinct arrival positions before either begins moving.
4. The employee leaves their assigned workstation and moves to the meeting point.
5. The manager moves to the same interaction point or remains in a designated manager position.
6. Both agents enter an interaction animation/state; the interaction is tied to its task or review context.
7. Completion/cancellation releases both spatial reservations and returns each agent to its next valid work state.

### Team meeting
- Select participants from an explicit attendee list.
- Reserve a seat for every participant around the meeting table before dispatch.
- Start movement only after all required seats can be reserved.
- Keep late or blocked participants waiting outside the room rather than overlapping seats.
- End the meeting as a single domain event and release all seats atomically.

### Collaboration and review
- Two or more agents may collaborate at a shared workstation or designated collaboration point.
- A shared interaction owns its participants, task context, lifecycle, and spatial reservations.
- No agent may be in two active interactions at once.

## Required domain model

A future additive persistence layer should represent:
- Interaction ID, type, initiator, participant IDs, context/task ID, status, created/started/completed timestamps.
- Per-participant role, arrival slot, and attendance state.
- Reserved destination/seat IDs with uniqueness enforced by the database.
- An append-only interaction event history for invitations, acceptance, arrival, discussion start, completion, cancellation, and failure.

## State machine

`requested → assembling → in_progress → completed`

Terminal alternatives: `cancelled`, `failed`.

Transitions must be server-authoritative and idempotent. Participant movement must be dispatched only after all required seats and routes are reserved.

## Acceptance criteria

- Manager/employee interactions are triggered by explicit events and have a visible reason/context.
- Each participant has a unique reserved destination and cannot be double-booked.
- Characters use role-appropriate meeting, review, collaboration, and return-to-work animations.
- A failed route leaves the interaction waiting or failed safely; it never teleports a participant through furniture.
- Completion releases all reservations and returns agents to their assigned workstations or next task-driven destination.

## Implementation status

This is a future-phase specification only. PR #52 implements furniture-aware navigation, hard active-route reservations within the current process, and assigned workstation behavior. It does not yet implement interaction persistence, invitations, synchronized meeting state, or social animation choreography.

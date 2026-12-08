/**
 * End-to-end movement API + SQLite integration tests.
 *
 * Safety: this script refuses to run unless CI=true and DATABASE_URL points
 * to the disposable ci-office.db database used by the GitHub Actions workflow.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

if (process.env.CI !== 'true' || !/ci-office\.db(?:\?.*)?$/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('Refusing to run movement integration tests outside the disposable CI database.');
}

async function run() {
  const [{ db }, schema, { POST, GET }, { DELETE }, { reconcileDueOfficeMovements }, { GET: getOfficeScene }] = await Promise.all([
    import('../src/db'),
    import('../src/db/schema'),
    import('../src/app/api/office/movements/route'),
    import('../src/app/api/office/movements/[id]/route'),
    import('../src/lib/office/movement-reconciler'),
    import('../src/app/api/office/scene/route'),
  ]);
  const { agents, desks, officeMovementsV2, activityEvents } = schema;
  const now = new Date().toISOString();
  const suffix = randomUUID();
  const agentId = `ci-movement-${suffix}`;
  const deskId = `ci-desk-${suffix}`;
  const firstKey = `ci-move-${suffix}`;
  const secondKey = `ci-cancel-${suffix}`;

  const session = {
    userId: 'owner',
    agentId: 'owner',
    userType: 'owner',
    permissions: ['*'],
    role: 'owner',
    issuedAt: Math.floor(Date.now() / 1000),
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };
  const authHeaders = {
    'content-type': 'application/json',
    'x-session-user': JSON.stringify(session),
    'x-session-permissions': JSON.stringify(session.permissions),
  };
  const request = (body: unknown, authenticated = true) => new Request('http://localhost/api/office/movements', {
    method: 'POST',
    headers: authenticated ? authHeaders : { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  try {
    await db.insert(agents).values({
      id: agentId,
      name: 'CI Movement Agent',
      roleTitle: 'Integration Test Agent',
      roleCode: 'CUSTOM_AGENT',
      personaPrompt: 'CI test only',
      criticalLens: 'CI test only',
      modelId: 'ci-mock',
      fallbackModelId: null,
      zone: 'desk',
      status: 'working',
      energy: 80,
      morale: 80,
      canMutateApps: false,
      color: '#38bdf8',
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(desks).values({
      id: deskId,
      label: 'CI Test Desk',
      agentId,
      x: 192,
      y: 225,
      isOccupied: true,
      createdAt: now,
    });

    // Authentication and request-shape guards.
    assert.equal((await POST(request({ agentId, targetZone: 'boardroom', idempotencyKey: firstKey }, false) as any)).status, 401);
    const deniedSession = { ...session, userType: 'bridge', role: 'bridge', permissions: [] };
    const deniedResponse = await POST(new Request('http://localhost/api/office/movements', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-session-user': JSON.stringify(deniedSession),
        'x-session-permissions': JSON.stringify(deniedSession.permissions),
      },
      body: JSON.stringify({ agentId, targetZone: 'boardroom', idempotencyKey: firstKey }),
    }) as any);
    assert.equal(deniedResponse.status, 403);

    const malformed = new Request('http://localhost/api/office/movements', {
      method: 'POST', headers: authHeaders, body: '{',
    });
    assert.equal((await POST(malformed as any)).status, 400);
    assert.equal((await POST(request([]) as any)).status, 400);

    // Creation, replay, conflicting key reuse, and one-active-move invariant.
    const createdResponse = await POST(request({ agentId, targetZone: 'boardroom', idempotencyKey: firstKey }) as any);
    assert.equal(createdResponse.status, 201);
    const createdBody = await createdResponse.json() as any;
    assert.equal(createdBody.ok, true);
    assert.equal(createdBody.movement.status, 'moving');
    const movementId = createdBody.movement.id;

    const replayResponse = await POST(request({ agentId, targetZone: 'boardroom', idempotencyKey: firstKey }) as any);
    assert.equal(replayResponse.status, 200);
    const replayBody = await replayResponse.json() as any;
    assert.equal(replayBody.replayed, true);
    assert.equal(replayBody.movement.id, movementId);

    const reusedKeyResponse = await POST(request({ agentId, targetZone: 'cafeteria', idempotencyKey: firstKey }) as any);
    assert.equal(reusedKeyResponse.status, 409);

    const activeConflictResponse = await POST(request({ agentId, targetZone: 'cafeteria', idempotencyKey: secondKey }) as any);
    assert.equal(activeConflictResponse.status, 409);

    // Read API exposes the durable movement record.
    const historyResponse = await GET(new Request(`http://localhost/api/office/movements?agentId=${agentId}`, {
      headers: authHeaders,
    }) as any);
    assert.equal(historyResponse.status, 200);
    const historyBody = await historyResponse.json() as any;
    assert.ok(historyBody.movements.some((item: any) => item.id === movementId));
    const sceneResponse = await getOfficeScene(new Request('http://localhost/api/office/scene', { headers: authHeaders }) as any);
    assert.equal(sceneResponse.status, 200);
    const sceneBody = await sceneResponse.json() as any;
    const sceneMovement = sceneBody.movements.find((item: any) => item.id === movementId);
    assert.ok(sceneMovement);
    assert.equal(sceneMovement.waypointsJson.length > 0, true);
    assert.equal('idempotencyKey' in sceneMovement, false);
    assert.equal('actorId' in sceneMovement, false);

    // Arrival must not happen before ETA.
    const early = await reconcileDueOfficeMovements(50);
    assert.equal(early.some((item) => item.movementId === movementId), false);
    const [stillMoving] = await db.select().from(officeMovementsV2).where((await import('drizzle-orm')).eq(officeMovementsV2.id, movementId));
    assert.equal(stillMoving.status, 'moving');

    // Force ETA into the past in the disposable test DB, then reconcile.
    const { eq } = await import('drizzle-orm');
    await db.update(officeMovementsV2).set({
      estimatedArrivalAt: new Date(Date.now() - 1000).toISOString(),
    }).where(eq(officeMovementsV2.id, movementId));

    const { sql } = await import('drizzle-orm');
    await db.run(sql.raw(`CREATE TRIGGER ci_abort_office_arrival
      BEFORE INSERT ON activity_events_v2
      WHEN NEW.event_type = 'office_movement_arrived'
      BEGIN SELECT RAISE(ABORT, 'CI forced arrival rollback'); END;`));
    await assert.rejects(() => reconcileDueOfficeMovements(50));
    const [afterRollbackMovement] = await db.select().from(officeMovementsV2).where(eq(officeMovementsV2.id, movementId));
    const [afterRollbackAgent] = await db.select().from(agents).where(eq(agents.id, agentId));
    const [afterRollbackDesk] = await db.select().from(desks).where(eq(desks.id, deskId));
    assert.equal(afterRollbackMovement.status, 'moving');
    assert.equal(afterRollbackAgent.zone, 'desk');
    assert.equal(afterRollbackDesk.isOccupied, true);
    await db.run(sql.raw('DROP TRIGGER IF EXISTS ci_abort_office_arrival'));

    const arrived = await reconcileDueOfficeMovements(50);
    assert.ok(arrived.some((item) => item.movementId === movementId));

    const [arrivedMovement] = await db.select().from(officeMovementsV2).where(eq(officeMovementsV2.id, movementId));
    const [arrivedAgent] = await db.select().from(agents).where(eq(agents.id, agentId));
    const [arrivedDesk] = await db.select().from(desks).where(eq(desks.id, deskId));
    assert.equal(arrivedMovement.status, 'arrived');
    assert.equal(arrivedAgent.zone, 'boardroom');
    assert.equal(arrivedAgent.status, 'discussing');
    assert.equal(arrivedDesk.isOccupied, false);
    const arrivedSceneResponse = await getOfficeScene(new Request('http://localhost/api/office/scene', { headers: authHeaders }) as any);
    const arrivedSceneBody = await arrivedSceneResponse.json() as any;
    const recentArrivedMovement = arrivedSceneBody.movements.find((item: any) => item.id === movementId);
    assert.equal(recentArrivedMovement?.status, 'arrived');
    assert.equal(recentArrivedMovement?.destinationX, arrivedMovement.destinationX);

    const secondReconcile = await reconcileDueOfficeMovements(50);
    assert.equal(secondReconcile.some((item) => item.movementId === movementId), false);

    const correlatedEvents = await db.select().from(activityEvents).where(eq(activityEvents.agentId, agentId));
    const startEvents = correlatedEvents.filter((event) => event.eventType === 'office_movement_started');
    assert.equal(startEvents.length, 1);
    assert.equal(correlatedEvents.filter((event) => event.eventType === 'office_movement_arrived').length, 1);

    // A later movement can be cancelled without changing canonical location.
    const cancelCreate = await POST(request({ agentId, targetZone: 'cafeteria', idempotencyKey: secondKey }) as any);
    assert.equal(cancelCreate.status, 201);
    const cancelBody = await cancelCreate.json() as any;
    const cancelResponse = await DELETE(
      new Request(`http://localhost/api/office/movements/${cancelBody.movement.id}`, { method: 'DELETE', headers: authHeaders }) as any,
      { params: Promise.resolve({ id: cancelBody.movement.id }) },
    );
    assert.equal(cancelResponse.status, 200);
    const [cancelledMovement] = await db.select().from(officeMovementsV2).where(eq(officeMovementsV2.id, cancelBody.movement.id));
    const [agentAfterCancel] = await db.select().from(agents).where(eq(agents.id, agentId));
    assert.equal(cancelledMovement.status, 'cancelled');
    assert.equal(agentAfterCancel.zone, 'boardroom');

    console.log('PASS: movement API authentication/authorization, payload validation, create, idempotency, conflicts, history, ETA guard, transaction rollback, arrival consistency, single-arrival idempotency, and cancellation.');
  } finally {
    const { eq } = await import('drizzle-orm');
    await db.delete(activityEvents).where(eq(activityEvents.agentId, agentId));
    await db.delete(officeMovementsV2).where(eq(officeMovementsV2.agentId, agentId));
    await db.delete(desks).where(eq(desks.agentId, agentId));
    await db.delete(agents).where(eq(agents.id, agentId));
  }
}

run().catch((error) => {
  console.error('Movement integration test failed:', error);
  process.exitCode = 1;
});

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
  const [{ db }, schema, { POST, GET }, { POST: postBatch }, { DELETE }, { reconcileDueOfficeMovements }, { GET: getOfficeScene }, { reconcileTaskDrivenOfficeMovements }] = await Promise.all([
    import('../src/db'),
    import('../src/db/schema'),
    import('../src/app/api/office/movements/route'),
    import('../src/app/api/office/movements/batch/route'),
    import('../src/app/api/office/movements/[id]/route'),
    import('../src/lib/office/movement-reconciler'),
    import('../src/app/api/office/scene/route'),
    import('../src/lib/office/task-movement-reconciler'),
  ]);
  const { agents, desks, officeMovementsV2, officeMovementReservationsV2, activityEvents, tasksV2 } = schema;
  const now = new Date().toISOString();
  const suffix = randomUUID();
  const agentId = `ci-movement-${suffix}`;
  const deskId = `ci-desk-${suffix}`;
  const firstKey = `ci-move-${suffix}`;
  const secondKey = `ci-cancel-${suffix}`;
  const thirdKey = `ci-manual-override-${suffix}`;
  const taskId = `ci-task-${suffix}`;
  const batchAgentIds = [`ci-batch-a-${suffix}`, `ci-batch-b-${suffix}`];
  const batchDeskIds = [`ci-batch-desk-a-${suffix}`, `ci-batch-desk-b-${suffix}`];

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

    // Atomic batch return-to-desks: invalid membership must commit nothing.
    for (let index = 0; index < batchAgentIds.length; index += 1) {
      await db.insert(agents).values({
        id: batchAgentIds[index],
        name: `CI Batch Agent ${index + 1}`,
        roleTitle: 'Batch Integration Test Agent',
        roleCode: 'CUSTOM_AGENT',
        personaPrompt: 'CI test only',
        criticalLens: 'CI test only',
        modelId: 'ci-mock',
        fallbackModelId: null,
        zone: index === 0 ? 'cafeteria' : 'boardroom',
        status: 'chilling',
        energy: 80,
        morale: 80,
        canMutateApps: false,
        color: '#38bdf8',
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(desks).values({
        id: batchDeskIds[index],
        label: `CI Batch Desk ${index + 1}`,
        agentId: batchAgentIds[index],
        workstationSlot: index + 1,
        x: 192 + index * 40,
        y: 225,
        isOccupied: false,
        createdAt: now,
      });
    }
    const invalidBatch = await postBatch(new Request('http://localhost/api/office/movements/batch', {
      method: 'POST', headers: authHeaders,
      body: JSON.stringify({ agentIds: [batchAgentIds[0], `missing-${suffix}`], idempotencyKey: `ci-batch-invalid-${suffix}` }),
    }) as any);
    assert.equal(invalidBatch.status, 404);
    const [noPartialBatchRows] = await db.select({ count: (await import('drizzle-orm')).sql<number>`COUNT(*)` })
      .from(officeMovementsV2).where((await import('drizzle-orm')).inArray(officeMovementsV2.agentId, batchAgentIds));
    assert.equal(Number(noPartialBatchRows.count), 0, 'invalid batch must not create partial movement rows');

    const batchKey = `ci-batch-return-${suffix}`;
    const batchResponse = await postBatch(new Request('http://localhost/api/office/movements/batch', {
      method: 'POST', headers: authHeaders,
      body: JSON.stringify({ agentIds: batchAgentIds, idempotencyKey: batchKey }),
    }) as any);
    assert.equal(batchResponse.status, 201, `two-agent batch should succeed, got ${batchResponse.status}: ${JSON.stringify(await batchResponse.clone().json())}`);
    const batchBody = await batchResponse.json() as any;
    assert.equal(batchBody.movements.length, 2, 'both selected agents must receive movement records');
    const batchDestinations = batchBody.movements.map((item: any) => `${item.targetZone}:${item.destinationX}:${item.destinationY}`);
    assert.equal(new Set(batchDestinations).size, 2, 'multi-agent batch must reserve distinct workstation destinations');
    assert.ok(batchBody.movements.every((item: any) => item.targetZone === 'desk' && item.status === 'moving'));
    for (const movement of batchBody.movements) {
      const reservations = await db.select().from(officeMovementReservationsV2)
        .where((await import('drizzle-orm')).eq(officeMovementReservationsV2.movementId, movement.id));
      assert.ok(reservations.length > 0, 'every active movement must persist corridor reservations');
      assert.ok(reservations.every((item: any) => item.status === 'active'),
        'new route reservations must start active');
    }
    const batchReplay = await postBatch(new Request('http://localhost/api/office/movements/batch', {
      method: 'POST', headers: authHeaders,
      body: JSON.stringify({ agentIds: batchAgentIds, idempotencyKey: batchKey }),
    }) as any);
    assert.equal(batchReplay.status, 200);
    const replayedBatchBody = await batchReplay.json() as any;
    assert.equal(replayedBatchBody.replayed, true);
    assert.deepEqual(
      replayedBatchBody.movements.map((item: any) => item.id).sort(),
      batchBody.movements.map((item: any) => item.id).sort(),
    );
    for (const movement of batchBody.movements) {
      const cancel = await DELETE(
        new Request(`http://localhost/api/office/movements/${movement.id}`, { method: 'DELETE', headers: authHeaders }) as any,
        { params: Promise.resolve({ id: movement.id }) },
      );
      assert.equal(cancel.status, 200);
      const releasedReservations = await db.select().from(officeMovementReservationsV2)
        .where((await import('drizzle-orm')).eq(officeMovementReservationsV2.movementId, movement.id));
      assert.ok(releasedReservations.length > 0);
      assert.ok(releasedReservations.every((item: any) => item.status === 'released'),
        'cancelling a movement must release all its durable route reservations');
    }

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

    // Concurrent commands for one agent must preserve the one-active-movement invariant.
    // Distinct idempotency keys deliberately race; exactly one request may create a movement.
    const concurrentKeys = Array.from({ length: 8 }, (_, index) => `ci-race-${suffix}-${index}`);
    const concurrentResponses = await Promise.all(concurrentKeys.map((idempotencyKey) =>
      POST(request({ agentId, targetZone: 'boardroom', idempotencyKey }) as any)
    ));
    const concurrentStatuses = concurrentResponses.map((response) => response.status);
    assert.equal(concurrentStatuses.filter((status) => status === 201).length, 1,
      `expected exactly one concurrent movement creator, received: ${concurrentStatuses.join(',')}`);
    assert.equal(concurrentStatuses.filter((status) => status === 409).length, concurrentKeys.length - 1,
      `expected all competing movement commands to conflict, received: ${concurrentStatuses.join(',')}`);
    const concurrentBodies = await Promise.all(concurrentResponses.map((response) => response.json() as Promise<any>));
    const concurrentWinnerIndex = concurrentStatuses.indexOf(201);
    const concurrentMovementId = concurrentBodies[concurrentWinnerIndex].movement.id;
    assert.ok(concurrentMovementId);
    assert.ok(concurrentBodies.every((body, index) => index === concurrentWinnerIndex || body.code === 'MOVEMENT_CONFLICT' || body.activeMovementId),
      'all losing concurrent requests must report an active-movement conflict');

    // Remove the winning race movement so the sequential lifecycle assertions below start cleanly.
    const concurrentCancel = await DELETE(
      new Request(`http://localhost/api/office/movements/${concurrentMovementId}`, { method: 'DELETE', headers: authHeaders }) as any,
      { params: Promise.resolve({ id: concurrentMovementId }) },
    );
    assert.equal(concurrentCancel.status, 200);
    const [concurrentCancelled] = await db.select().from(officeMovementsV2)
      .where((await import('drizzle-orm')).eq(officeMovementsV2.id, concurrentMovementId));
    assert.equal(concurrentCancelled.status, 'cancelled');

    // Creation, replay, conflicting key reuse, and one-active-move invariant.
    const createdResponse = await POST(request({ agentId, targetZone: 'boardroom', idempotencyKey: firstKey }) as any);
    assert.equal(createdResponse.status, 201);
    const createdBody = await createdResponse.json() as any;
    assert.equal(createdBody.ok, true);
    assert.equal(createdBody.movement.status, 'moving');
    const movementId = createdBody.movement.id;
    const singleRouteReservations = await db.select().from(officeMovementReservationsV2)
      .where((await import('drizzle-orm')).eq(officeMovementReservationsV2.movementId, movementId));
    assert.ok(singleRouteReservations.length > 0);
    assert.ok(singleRouteReservations.every((item: any) => item.status === 'active'),
      'single-agent API movements must persist active route reservations');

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
    const startEventsForPrimaryMovement = correlatedEvents.filter((event) => {
      if (event.eventType !== 'office_movement_started') return false;
      try {
        return JSON.parse(event.payloadJson ?? '{}').movementId === movementId;
      } catch {
        return false;
      }
    });
    assert.equal(startEventsForPrimaryMovement.length, 1);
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

    // Task-driven movement follows canonical workflow state and remains idempotent.
    const taskCreatedAt = new Date().toISOString();
    await db.insert(tasksV2).values({
      id: taskId,
      title: 'CI autonomous movement task',
      description: null,
      project: 'CI',
      assigneeId: agentId,
      status: 'IN_PROGRESS',
      priority: 'urgent',
      dueAt: null,
      createdBy: 'owner',
      evidence: null,
      nextAction: null,
      createdAt: taskCreatedAt,
      updatedAt: taskCreatedAt,
      completedAt: null,
    });
    const taskMoves = await reconcileTaskDrivenOfficeMovements(25);
    assert.equal(taskMoves.length, 1);
    const taskMovementId = taskMoves[0].movementId;
    const [taskMovement] = await db.select().from(officeMovementsV2).where(eq(officeMovementsV2.id, taskMovementId));
    assert.equal(taskMovement.source, 'task');
    assert.equal(taskMovement.taskId, taskId);
    assert.equal(taskMovement.targetZone, 'desk');
    assert.equal((await reconcileTaskDrivenOfficeMovements(25)).length, 0);

    await db.update(officeMovementsV2).set({
      estimatedArrivalAt: new Date(Date.now() - 1000).toISOString(),
    }).where(eq(officeMovementsV2.id, taskMovementId));
    const taskArrival = await reconcileDueOfficeMovements(50);
    assert.ok(taskArrival.some((item) => item.movementId === taskMovementId));
    const [agentAtDesk] = await db.select().from(agents).where(eq(agents.id, agentId));
    assert.equal(agentAtDesk.zone, 'desk');
    const arrivedRouteReservations = await db.select().from(officeMovementReservationsV2)
      .where((await import('drizzle-orm')).eq(officeMovementReservationsV2.movementId, movementId));
    assert.ok(arrivedRouteReservations.length > 0);
    assert.ok(arrivedRouteReservations.every((item: any) => item.status === 'released'),
      'arrival reconciliation must release all durable route reservations');

    // A later manual move takes precedence until the task itself changes again.
    const manualOverrideResponse = await POST(request({ agentId, targetZone: 'cafeteria', idempotencyKey: thirdKey }) as any);
    assert.equal(manualOverrideResponse.status, 201);
    const manualOverrideBody = await manualOverrideResponse.json() as any;
    await db.update(officeMovementsV2).set({
      estimatedArrivalAt: new Date(Date.now() - 1000).toISOString(),
    }).where(eq(officeMovementsV2.id, manualOverrideBody.movement.id));
    const manualArrival = await reconcileDueOfficeMovements(50);
    assert.ok(manualArrival.some((item) => item.movementId === manualOverrideBody.movement.id));
    const [agentAtCafe] = await db.select().from(agents).where(eq(agents.id, agentId));
    assert.equal(agentAtCafe.zone, 'cafeteria');
    assert.equal((await reconcileTaskDrivenOfficeMovements(25)).length, 0);

    const resumedTaskUpdatedAt = new Date(Date.parse(manualOverrideBody.movement.createdAt) + 1000).toISOString();
    await db.update(tasksV2).set({ status: 'BLOCKED', updatedAt: resumedTaskUpdatedAt }).where(eq(tasksV2.id, taskId));
    const resumedTaskMoves = await reconcileTaskDrivenOfficeMovements(25);
    assert.equal(resumedTaskMoves.length, 1);
    assert.equal(resumedTaskMoves[0].targetZone, 'boardroom');
    const [resumedMovement] = await db.select().from(officeMovementsV2).where(eq(officeMovementsV2.id, resumedTaskMoves[0].movementId));
    assert.equal(resumedMovement.source, 'task');
    assert.equal(resumedMovement.taskId, taskId);

    console.log('PASS: movement API, waypoint snapshots, transactional arrival, cancellation, task-driven routing, idempotency, and manual override/resumption.');

  } finally {
    const { eq } = await import('drizzle-orm');
    for (const batchId of batchAgentIds) {
      await db.delete(activityEvents).where(eq(activityEvents.agentId, batchId));
      await db.delete(officeMovementsV2).where(eq(officeMovementsV2.agentId, batchId));
      await db.delete(desks).where(eq(desks.agentId, batchId));
      await db.delete(agents).where(eq(agents.id, batchId));
    }
    await db.delete(activityEvents).where(eq(activityEvents.agentId, agentId));
    await db.delete(tasksV2).where(eq(tasksV2.id, taskId));
    await db.delete(officeMovementsV2).where(eq(officeMovementsV2.agentId, agentId));
    await db.delete(desks).where(eq(desks.agentId, agentId));
    await db.delete(agents).where(eq(agents.id, agentId));
  }
}

run().catch((error) => {
  console.error('Movement integration test failed:', error);
  process.exitCode = 1;
});

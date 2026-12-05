/**
 * Durable event enqueueing and in-process dispatch for the autonomous runtime.
 * Event delivery is backed by runtime_events_v2; this module does not rely on
 * process memory as the source of truth.
 */
import { db } from '@/db';
import { runtimeEventsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { eq } from 'drizzle-orm';

export type AutonomousEventType =
  | 'task_created'
  | 'task_assigned'
  | 'task_updated'
  | 'task_completed'
  | 'order_injected'
  | 'order_failed'
  | 'approval_decided'
  | 'inbox_item_new'
  | 'proposal_created'
  | 'proposal_decided'
  | 'schedule_tick';

export interface AutonomousEvent {
  id?: string;
  type: AutonomousEventType;
  payload: Record<string, unknown>;
  timestamp: string;
  correlationId?: string;
}

type EventHandler = (event: AutonomousEvent) => Promise<void>;

class EventBus {
  private handlers: Map<AutonomousEventType, EventHandler[]> = new Map();
  private tickInterval?: NodeJS.Timeout;
  private isRunning = false;

  subscribe(eventType: AutonomousEventType, handler: EventHandler): () => void {
    const handlers = this.handlers.get(eventType) || [];
    handlers.push(handler);
    this.handlers.set(eventType, handlers);
    return () => {
      const current = this.handlers.get(eventType) || [];
      const index = current.indexOf(handler);
      if (index !== -1) current.splice(index, 1);
      if (current.length === 0) this.handlers.delete(eventType);
      else this.handlers.set(eventType, current);
    };
  }

  async emit(event: AutonomousEvent): Promise<void> {
    const handlers = this.handlers.get(event.type) || [];
    if (handlers.length === 0) throw new Error(`No runtime handler registered for ${event.type}`);
    const results = await Promise.allSettled(handlers.map((handler) => handler(event)));
    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length > 0) {
      const error = new Error(`Handlers failed for ${event.type} (${failures.length})`);
      (error as Error & { causes?: unknown[] }).causes = failures.map((failure) => failure.status === 'rejected' ? failure.reason : undefined);
      throw error;
    }
  }

  startScheduler(intervalMs = 4 * 60 * 1000): void {
    if (this.isRunning) return;
    this.isRunning = true;
    const enqueueTick = () => {
      const bucket = Math.floor(Date.now() / intervalMs);
      void emitAutonomousEvent('schedule_tick', {}, undefined, `schedule-tick:${bucket}`)
        .catch((error) => console.error('[EventBus] Failed to enqueue schedule tick:', error));
    };
    enqueueTick();
    this.tickInterval = setInterval(enqueueTick, intervalMs);
    console.log('[EventBus] Durable scheduler started:', intervalMs, 'ms interval');
  }

  stopScheduler(): void {
    if (this.tickInterval) clearInterval(this.tickInterval);
    this.tickInterval = undefined;
    this.isRunning = false;
  }

  get running(): boolean {
    return this.isRunning;
  }
}

export const autonomousEventBus = new EventBus();

export async function emitAutonomousEvent(
  type: AutonomousEventType,
  payload: Record<string, unknown>,
  correlationId?: string,
  dedupeKey?: string,
): Promise<string> {
  const now = new Date().toISOString();
  const id = generateId('runtime-event');
  const [inserted] = await db.insert(runtimeEventsV2).values({
    id,
    eventType: type,
    payloadJson: JSON.stringify(payload),
    correlationId: correlationId ?? null,
    dedupeKey: dedupeKey ?? null,
    status: 'pending',
    attempts: 0,
    availableAt: now,
    leaseOwner: null,
    leaseExpiresAt: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
    processedAt: null,
  }).onConflictDoNothing().returning({ id: runtimeEventsV2.id });
  if (inserted) return inserted.id;
  if (dedupeKey) {
    const [existing] = await db.select({ id: runtimeEventsV2.id }).from(runtimeEventsV2)
      .where(eq(runtimeEventsV2.dedupeKey, dedupeKey)).limit(1);
    if (existing) return existing.id;
  }
  return id;
}

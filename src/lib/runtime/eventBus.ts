import { enqueueAgentJob } from './queue';
import { generateId } from '@/lib/utils';

export type AutonomousEventType =
  | 'task_created'
  | 'task_updated'
  | 'task_completed'
  | 'order_injection_queued'
  | 'order_injected'
  | 'order_failed'
  | 'approval_decided'
  | 'inbox_item_new'
  | 'proposal_created'
  | 'proposal_decided'
  | 'schedule_tick';

export interface AutonomousEvent {
  type: AutonomousEventType;
  payload: Record<string, unknown>;
  timestamp: string;
  correlationId?: string;
}

/**
 * Durable event adapter. Events are stored before acknowledgement and are
 * consumed by the database-backed worker; no in-memory subscriber is authoritative.
 */
class EventBus {
  async emit(event: AutonomousEvent) {
    const correlationId = event.correlationId ?? generateId('corr');
    return enqueueAgentJob({
      kind: 'event_handler',
      eventType: event.type,
      payload: {
        ...event.payload,
        occurredAt: event.timestamp,
        correlationId,
      },
      idempotencyKey: `event:${event.type}:${correlationId}`,
      priority: event.type === 'task_created' || event.type === 'order_failed' ? 2 : 5,
      maxAttempts: 4,
    });
  }
}

export const autonomousEventBus = new EventBus();

export async function emitAutonomousEvent(
  type: AutonomousEventType,
  payload: Record<string, unknown>,
  correlationId?: string,
) {
  return autonomousEventBus.emit({
    type,
    payload,
    timestamp: new Date().toISOString(),
    correlationId,
  });
}

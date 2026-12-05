/**
 * In-memory Event Bus for Autonomous Runtime
 * Replaces polling-based AutonomousHeartbeat with event-driven architecture
 */

export type AutonomousEventType =
  | 'task_created'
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
  type: AutonomousEventType;
  payload: Record<string, unknown>;
  timestamp: string;
  correlationId?: string;
}

type EventHandler = (event: AutonomousEvent) => Promise<void>;

class EventBus {
  private handlers: Map<string, EventHandler[]> = new Map();
  private tickInterval?: NodeJS.Timeout;
  private isRunning = false;

  /**
   * Subscribe to an event type
   */
  subscribe(eventType: AutonomousEventType, handler: EventHandler): () => void {
    const handlers = this.handlers.get(eventType) || [];
    handlers.push(handler);
    this.handlers.set(eventType, handlers);

    // Return unsubscribe function
    return () => {
      const currentHandlers = this.handlers.get(eventType) || [];
      const index = currentHandlers.indexOf(handler);
      if (index !== -1) {
        currentHandlers.splice(index, 1);
        this.handlers.set(eventType, currentHandlers);
      }
    };
  }

  /**
   * Emit an event to all subscribers
   */
  async emit(event: AutonomousEvent): Promise<void> {
    const handlers = this.handlers.get(event.type) || [];
    const promises = handlers.map(handler =>
      handler(event).catch(error => {
        console.error(`[EventBus] Handler error for ${event.type}:`, error);
      })
    );
    await Promise.allSettled(promises);
  }

  /**
   * Start the scheduler (replaces AutonomousHeartbeat polling)
   */
  startScheduler(intervalMs = 4 * 60 * 1000): void {
    if (this.isRunning) return;
    this.isRunning = true;

    this.tickInterval = setInterval(() => {
      this.emit({
        type: 'schedule_tick',
        payload: {},
        timestamp: new Date().toISOString(),
      });
    }, intervalMs);

    console.log('[EventBus] Scheduler started:', intervalMs, 'ms interval');
  }

  /**
   * Stop the scheduler
   */
  stopScheduler(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = undefined;
    }
    this.isRunning = false;
    console.log('[EventBus] Scheduler stopped');
  }

  /**
   * Check if scheduler is running
   */
  get running(): boolean {
    return this.isRunning;
  }
}

// Singleton instance
export const autonomousEventBus = new EventBus();

// Helper function to emit events
export async function emitAutonomousEvent(
  type: AutonomousEventType,
  payload: Record<string, unknown>,
  correlationId?: string
): Promise<void> {
  await autonomousEventBus.emit({
    type,
    payload,
    timestamp: new Date().toISOString(),
    correlationId,
  });
}
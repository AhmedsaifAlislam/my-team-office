/**
 * Node-only runtime bootstrap. Instrumentation calls this once per process;
 * a global guard also protects development hot reload from duplicate timers.
 */
import { initializeAutonomousWorker, stopAutonomousWorker } from './autonomousWorker';

type RuntimeGlobal = typeof globalThis & {
  __MY_TEAM_RUNTIME_INITIALIZED__?: boolean;
  __MY_TEAM_RUNTIME_HANDLERS__?: boolean;
};

const runtimeGlobal = globalThis as RuntimeGlobal;

export function initAutonomousRuntime(): void {
  if (runtimeGlobal.__MY_TEAM_RUNTIME_INITIALIZED__) return;
  if (typeof window !== 'undefined') return;

  if (process.env.NODE_ENV === 'development' && process.env.ENABLE_AUTONOMOUS !== 'true') {
    console.log('[Runtime] Durable worker disabled in development; set ENABLE_AUTONOMOUS=true to enable');
    return;
  }

  initializeAutonomousWorker();
  runtimeGlobal.__MY_TEAM_RUNTIME_INITIALIZED__ = true;
  console.log('[Runtime] Durable agent queue worker initialized');
}

export function shutdownAutonomousRuntime(): void {
  if (!runtimeGlobal.__MY_TEAM_RUNTIME_INITIALIZED__) return;
  stopAutonomousWorker();
  runtimeGlobal.__MY_TEAM_RUNTIME_INITIALIZED__ = false;
}

if (typeof process !== 'undefined' && !runtimeGlobal.__MY_TEAM_RUNTIME_HANDLERS__) {
  process.on('SIGTERM', shutdownAutonomousRuntime);
  process.on('SIGINT', shutdownAutonomousRuntime);
  runtimeGlobal.__MY_TEAM_RUNTIME_HANDLERS__ = true;
}

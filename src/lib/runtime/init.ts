/**
 * Runtime initialization - starts the durable autonomous event worker.
 * Global guards survive module reloads within the same Node.js process.
 */
import { initializeAutonomousWorker, stopAutonomousWorker } from './autonomousWorker';

const runtimeGlobal = globalThis as typeof globalThis & {
  __myTeamAutonomousRuntimeInitialized?: boolean;
  __myTeamSignalHandlersRegistered?: boolean;
};

export function initAutonomousRuntime(): void {
  if (runtimeGlobal.__myTeamAutonomousRuntimeInitialized) {
    console.log('[Runtime] Already initialized, skipping');
    return;
  }
  if (typeof window !== 'undefined') return;
  if (process.env.NODE_ENV === 'development' && process.env.ENABLE_AUTONOMOUS !== 'true') {
    console.log('[Runtime] Autonomous runtime disabled in development');
    return;
  }

  initializeAutonomousWorker();
  runtimeGlobal.__myTeamAutonomousRuntimeInitialized = true;
  console.log('[Runtime] Durable autonomous runtime initialized');
}

export function shutdownAutonomousRuntime(): void {
  if (!runtimeGlobal.__myTeamAutonomousRuntimeInitialized) return;
  stopAutonomousWorker();
  runtimeGlobal.__myTeamAutonomousRuntimeInitialized = false;
  console.log('[Runtime] Autonomous runtime stopped');
}

if (typeof process !== 'undefined' && !runtimeGlobal.__myTeamSignalHandlersRegistered) {
  process.on('SIGTERM', shutdownAutonomousRuntime);
  process.on('SIGINT', shutdownAutonomousRuntime);
  runtimeGlobal.__myTeamSignalHandlersRegistered = true;
}

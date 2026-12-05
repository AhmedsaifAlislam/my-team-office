/**
 * Runtime initialization - starts the event-driven autonomous worker
 * This runs once on server startup (imported in layout.tsx or similar)
 */

import { initializeAutonomousWorker, stopAutonomousWorker } from './autonomousWorker';

let isInitialized = false;

/**
 * Initialize the autonomous runtime
 * Call this once during app startup (e.g., in root layout)
 */
export function initAutonomousRuntime(): void {
  if (isInitialized) {
    console.log('[Runtime] Already initialized, skipping');
    return;
  }

  if (typeof window !== 'undefined') {
    console.log('[Runtime] Skipping initialization on client side');
    return;
  }

  // Only initialize in production or when explicitly enabled
  if (process.env.NODE_ENV === 'development' && process.env.ENABLE_AUTONOMOUS !== 'true') {
    console.log('[Runtime] Autonomous runtime disabled in development (set ENABLE_AUTONOMOUS=true to enable)');
    return;
  }

  console.log('[Runtime] Initializing autonomous runtime...');
  initializeAutonomousWorker();
  isInitialized = true;
}

/**
 * Graceful shutdown handler
 */
export function shutdownAutonomousRuntime(): void {
  if (!isInitialized) return;
  console.log('[Runtime] Shutting down autonomous runtime...');
  stopAutonomousWorker();
  isInitialized = false;
}

// Handle graceful shutdown
if (typeof process !== 'undefined') {
  process.on('SIGTERM', shutdownAutonomousRuntime);
  process.on('SIGINT', shutdownAutonomousRuntime);
}
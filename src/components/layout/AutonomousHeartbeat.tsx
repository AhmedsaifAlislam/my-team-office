'use client';

import { useEffect } from 'react';

/**
 * @deprecated This component is deprecated. The autonomous runtime is now event-driven
 * and runs on the server via autonomousEventBus. This component is kept for
 * backward compatibility but does nothing.
 */
export function AutonomousHeartbeat() {
  useEffect(() => {
    console.warn(
      '[AutonomousHeartbeat] This component is deprecated. ' +
      'Autonomous runtime is now event-driven on the server. ' +
      'No client-side polling is needed.'
    );
  }, []);

  return null;
}
'use client';

import { useEffect, useRef } from 'react';

const INTERVAL_MS = 4 * 60 * 1000; // 4 دقائق

export function AutonomousHeartbeat() {
  const runningRef = useRef(false);

  useEffect(() => {
    const triggerTick = async () => {
      if (runningRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;

      runningRef.current = true;
      try {
        await fetch('/api/agents/tick', { method: 'POST' });
      } catch {
        // Ignore network errors during heartbeat
      } finally {
        runningRef.current = false;
      }
    };

    const initialTimer = setTimeout(triggerTick, 10_000);
    const intervalTimer = setInterval(triggerTick, INTERVAL_MS);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalTimer);
    };
  }, []);

  return null;
}

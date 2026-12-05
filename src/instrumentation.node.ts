/**
 * Node.js-only instrumentation. Imported lazily from `instrumentation.ts`
 * so the Edge compilation never pulls Node built-ins into its bundle.
 */
import { initAutonomousRuntime } from './lib/runtime/init';

export function registerNode() {
  initAutonomousRuntime();
}

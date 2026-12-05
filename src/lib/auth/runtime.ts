import { timingSafeEqual } from 'node:crypto';

/** Verify the dedicated secret used only by external runtime schedulers. */
export function hasRuntimeWorkerToken(req: Request): boolean {
  const expected = process.env.RUNTIME_WORKER_TOKEN ?? '';
  const supplied = req.headers.get('x-runtime-worker-token') ?? '';
  if (expected.length < 32 || !supplied || expected.length !== supplied.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(supplied, 'utf8'));
  } catch {
    return false;
  }
}

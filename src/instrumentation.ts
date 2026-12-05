/**
 * Next.js instrumentation hook — runs once when the server starts.
 * Node.js-only work lives in `instrumentation.node.ts`, imported only on the
 * Node runtime so Edge compilations stay free of Node built-ins.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { registerNode } = await import('./instrumentation.node');
    registerNode();
  }
}

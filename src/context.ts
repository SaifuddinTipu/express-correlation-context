import { AsyncLocalStorage } from 'async_hooks';
import { CorrelationContext } from './types';

const storage = new AsyncLocalStorage<CorrelationContext>();

/**
 * Returns the current request context, or null if called outside a request.
 */
export function getContext(): CorrelationContext | null {
  return storage.getStore() ?? null;
}

/**
 * Returns the correlation ID of the current request, or null if outside a request.
 */
export function getCorrelationId(): string | null {
  return storage.getStore()?.correlationId ?? null;
}

/**
 * Set a custom field on the current request context.
 * Throws if called outside a request context.
 */
export function setContext(key: string, value: unknown): void {
  const ctx = storage.getStore();
  if (!ctx) throw new Error('setContext called outside of a request context');
  ctx[key] = value;
}

/**
 * Internal — runs a callback inside a new context store.
 */
export function runWithContext(ctx: CorrelationContext, fn: () => void): void {
  storage.run(ctx, fn);
}

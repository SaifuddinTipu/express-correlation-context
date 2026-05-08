import { getContext, getCorrelationId, setContext, runWithContext } from '../src/context';
import { CorrelationContext } from '../src/types';

function makeCtx(overrides: Partial<CorrelationContext> = {}): CorrelationContext {
  const startTime = Date.now();
  return {
    correlationId: 'test-id-123',
    startTime,
    duration: () => Date.now() - startTime,
    ip: '127.0.0.1',
    method: 'GET',
    path: '/test',
    userAgent: 'jest',
    ...overrides,
  };
}

describe('getContext', () => {
  it('returns null outside a request context', () => {
    expect(getContext()).toBeNull();
  });

  it('returns the context inside runWithContext', (done) => {
    const ctx = makeCtx();
    runWithContext(ctx, () => {
      expect(getContext()).toBe(ctx);
      done();
    });
  });

  it('is isolated between concurrent contexts', (done) => {
    const ctx1 = makeCtx({ correlationId: 'id-1' });
    const ctx2 = makeCtx({ correlationId: 'id-2' });
    let checked = 0;

    runWithContext(ctx1, () => {
      setTimeout(() => {
        expect(getContext()?.correlationId).toBe('id-1');
        if (++checked === 2) done();
      }, 10);
    });

    runWithContext(ctx2, () => {
      setTimeout(() => {
        expect(getContext()?.correlationId).toBe('id-2');
        if (++checked === 2) done();
      }, 10);
    });
  });

  it('propagates context through nested async calls', (done) => {
    const ctx = makeCtx({ correlationId: 'deep-id' });
    runWithContext(ctx, () => {
      Promise.resolve()
        .then(() => Promise.resolve())
        .then(() => {
          expect(getContext()?.correlationId).toBe('deep-id');
          done();
        });
    });
  });
});

describe('getCorrelationId', () => {
  it('returns null outside a request context', () => {
    expect(getCorrelationId()).toBeNull();
  });

  it('returns correlationId inside a context', (done) => {
    const ctx = makeCtx({ correlationId: 'abc-123' });
    runWithContext(ctx, () => {
      expect(getCorrelationId()).toBe('abc-123');
      done();
    });
  });
});

describe('setContext', () => {
  it('throws when called outside a context', () => {
    expect(() => setContext('key', 'value')).toThrow(
      'setContext called outside of a request context',
    );
  });

  it('sets a custom field on the current context', (done) => {
    const ctx = makeCtx();
    runWithContext(ctx, () => {
      setContext('userId', 'u_456');
      expect(getContext()?.userId).toBe('u_456');
      done();
    });
  });

  it('overwrites an existing custom field', (done) => {
    const ctx = makeCtx();
    runWithContext(ctx, () => {
      setContext('role', 'user');
      setContext('role', 'admin');
      expect(getContext()?.role).toBe('admin');
      done();
    });
  });

  it('does not leak custom fields between contexts', (done) => {
    const ctx1 = makeCtx({ correlationId: 'ctx1' });
    const ctx2 = makeCtx({ correlationId: 'ctx2' });
    let checked = 0;

    runWithContext(ctx1, () => {
      setContext('tenant', 'acme');
      setTimeout(() => {
        expect(getContext()?.tenant).toBe('acme');
        if (++checked === 2) done();
      }, 5);
    });

    runWithContext(ctx2, () => {
      setTimeout(() => {
        expect(getContext()?.tenant).toBeUndefined();
        if (++checked === 2) done();
      }, 5);
    });
  });
});

describe('duration', () => {
  it('returns elapsed ms since context creation', (done) => {
    const ctx = makeCtx();
    runWithContext(ctx, () => {
      setTimeout(() => {
        const elapsed = getContext()!.duration();
        expect(elapsed).toBeGreaterThanOrEqual(50);
        expect(elapsed).toBeLessThan(200);
        done();
      }, 50);
    });
  });
});

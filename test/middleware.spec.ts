import express, { Request, Response } from 'express';
import request from 'supertest';
import { correlationContext } from '../src/middleware';
import { getContext, getCorrelationId, setContext } from '../src/context';

function buildApp(options?: Parameters<typeof correlationContext>[0]) {
  const app = express();
  app.use(correlationContext(options));

  app.get('/context', (_req: Request, res: Response) => {
    const ctx = getContext();
    res.json({
      correlationId: ctx?.correlationId,
      ip: ctx?.ip,
      method: ctx?.method,
      path: ctx?.path,
      userAgent: ctx?.userAgent,
      hasDuration: typeof ctx?.duration === 'function',
    });
  });

  app.get('/id', (_req: Request, res: Response) => {
    res.json({ correlationId: getCorrelationId() });
  });

  app.get('/set', (_req: Request, res: Response) => {
    setContext('userId', 'u_999');
    res.json({ userId: getContext()?.userId });
  });

  app.get('/async', async (_req: Request, res: Response) => {
    await new Promise(r => setTimeout(r, 10));
    const id = getCorrelationId();
    res.json({ correlationId: id });
  });

  return app;
}

describe('correlationContext middleware', () => {
  describe('correlation ID', () => {
    it('auto-generates a UUID correlation ID when header is absent', async () => {
      const res = await request(buildApp()).get('/context');
      expect(res.status).toBe(200);
      expect(res.body.correlationId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    });

    it('uses the incoming correlation ID header', async () => {
      const res = await request(buildApp())
        .get('/context')
        .set('x-correlation-id', 'my-custom-id');
      expect(res.body.correlationId).toBe('my-custom-id');
    });

    it('echoes the correlation ID in the response header by default', async () => {
      const res = await request(buildApp())
        .get('/context')
        .set('x-correlation-id', 'echo-me');
      expect(res.headers['x-correlation-id']).toBe('echo-me');
    });

    it('does not echo header when echoHeader is false', async () => {
      const app = buildApp({ echoHeader: false });
      const res = await request(app).get('/context');
      expect(res.headers['x-correlation-id']).toBeUndefined();
    });

    it('uses custom header name', async () => {
      const app = buildApp({ header: 'x-request-id' });
      const res = await request(app)
        .get('/context')
        .set('x-request-id', 'custom-header-id');
      expect(res.body.correlationId).toBe('custom-header-id');
      expect(res.headers['x-request-id']).toBe('custom-header-id');
    });

    it('uses custom ID generator', async () => {
      const app = buildApp({ generateId: () => 'fixed-id-from-generator' });
      const res = await request(app).get('/context');
      expect(res.body.correlationId).toBe('fixed-id-from-generator');
    });
  });

  describe('context fields', () => {
    it('captures request method and path', async () => {
      const res = await request(buildApp()).get('/context');
      expect(res.body.method).toBe('GET');
      expect(res.body.path).toBe('/context');
    });

    it('captures user-agent header', async () => {
      const res = await request(buildApp())
        .get('/context')
        .set('user-agent', 'test-agent/1.0');
      expect(res.body.userAgent).toBe('test-agent/1.0');
    });

    it('exposes a duration function on context', async () => {
      const res = await request(buildApp()).get('/context');
      expect(res.body.hasDuration).toBe(true);
    });

    it('captures x-forwarded-for as ip when present', async () => {
      const app = express();
      app.use(correlationContext());
      app.get('/ip', (_req, res) => {
        res.json({ ip: getContext()?.ip });
      });

      const res = await request(app)
        .get('/ip')
        .set('x-forwarded-for', '203.0.113.5, 10.0.0.1');
      expect(res.body.ip).toBe('203.0.113.5');
    });
  });

  describe('async propagation', () => {
    it('preserves context through async/await', async () => {
      const res = await request(buildApp())
        .get('/async')
        .set('x-correlation-id', 'async-id');
      expect(res.body.correlationId).toBe('async-id');
    });

    it('keeps contexts isolated across concurrent requests', async () => {
      const app = buildApp();
      const [res1, res2] = await Promise.all([
        request(app).get('/id').set('x-correlation-id', 'request-A'),
        request(app).get('/id').set('x-correlation-id', 'request-B'),
      ]);
      expect(res1.body.correlationId).toBe('request-A');
      expect(res2.body.correlationId).toBe('request-B');
    });
  });

  describe('setContext', () => {
    it('sets custom fields accessible within the same request', async () => {
      const res = await request(buildApp()).get('/set');
      expect(res.body.userId).toBe('u_999');
    });
  });

  describe('onContext hook', () => {
    it('calls onContext with the context and req after creation', async () => {
      const app = express();
      app.use(
        correlationContext({
          onContext: (ctx, req) => {
            ctx['custom'] = req.headers['x-custom'] ?? 'default';
          },
        }),
      );
      app.get('/hook', (_req, res) => {
        res.json({ custom: getContext()?.custom });
      });

      const res = await request(app).get('/hook').set('x-custom', 'injected');
      expect(res.body.custom).toBe('injected');
    });

    it('can extract userId from a pre-verified JWT via onContext', async () => {
      const app = express();
      app.use((_req: Request, _res: Response, next) => {
        // simulate JWT middleware setting req.user
        (_req as Request & { user?: { id: string } }).user = { id: 'u_jwt_123' };
        next();
      });
      app.use(
        correlationContext({
          onContext: (ctx, req) => {
            const authedReq = req as Request & { user?: { id: string } };
            if (authedReq.user?.id) ctx['userId'] = authedReq.user.id;
          },
        }),
      );
      app.get('/jwt', (_req, res) => {
        res.json({ userId: getContext()?.userId });
      });

      const res = await request(app).get('/jwt');
      expect(res.body.userId).toBe('u_jwt_123');
    });
  });
});

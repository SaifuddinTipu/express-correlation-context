import { Request, Response, NextFunction, RequestHandler } from 'express';
import { randomUUID } from 'crypto';
import { runWithContext } from './context';
import { CorrelationContext, CorrelationContextOptions } from './types';

export function correlationContext(options: CorrelationContextOptions = {}): RequestHandler {
  const {
    header = 'x-correlation-id',
    generateId = () => randomUUID(),
    onContext,
    echoHeader = true,
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const correlationId = (req.headers[header] as string) || generateId();
    const startTime = Date.now();

    const ctx: CorrelationContext = {
      correlationId,
      startTime,
      duration: () => Date.now() - startTime,
      ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
        ?? req.socket?.remoteAddress
        ?? '',
      method: req.method,
      path: req.path,
      userAgent: req.headers['user-agent'] ?? '',
    };

    if (onContext) onContext(ctx, req);
    if (echoHeader) res.setHeader(header, correlationId);

    runWithContext(ctx, next);
  };
}

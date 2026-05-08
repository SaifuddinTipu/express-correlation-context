export interface CorrelationContext {
  correlationId: string;
  startTime: number;
  duration: () => number;
  ip: string;
  method: string;
  path: string;
  userAgent: string;
  [key: string]: unknown;
}

export interface CorrelationContextOptions {
  /**
   * HTTP header to read/write the correlation ID.
   * @default 'x-correlation-id'
   */
  header?: string;

  /**
   * Custom function to generate a correlation ID when none is present in the request.
   * @default () => uuid v4
   */
  generateId?: () => string;

  /**
   * Hook called after the context is created. Use it to set additional fields
   * (e.g. extract userId from a JWT that was already verified).
   */
  onContext?: (ctx: CorrelationContext, req: import('express').Request) => void;

  /**
   * Whether to echo the correlation ID back in the response header.
   * @default true
   */
  echoHeader?: boolean;
}

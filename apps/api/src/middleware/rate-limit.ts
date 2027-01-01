import type { NextFunction, Request, Response } from 'express';

type RateLimitOptions = { windowMs: number; max: number; key?: (request: Request) => string };
type Counter = { startedAt: number; count: number };

export function rateLimit(options: RateLimitOptions) {
  const counters = new Map<string, Counter>();
  return (request: Request, response: Response, next: NextFunction): void => {
    const key = options.key?.(request) ?? request.ip ?? 'unknown';
    const now = Date.now();
    const current = counters.get(key);
    const counter = !current || now - current.startedAt >= options.windowMs ? { startedAt: now, count: 0 } : current;
    counter.count += 1;
    counters.set(key, counter);
    if (counter.count > options.max) {
      response.setHeader('Retry-After', Math.ceil((options.windowMs - (now - counter.startedAt)) / 1000));
      response.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
      return;
    }
    next();
  };
}

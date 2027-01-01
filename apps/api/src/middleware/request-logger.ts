import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from '@pip/shared';

const requestIdPattern = /^[A-Za-z0-9._-]{1,64}$/;

export function requestLogger(logger: Logger) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const supplied = request.header('x-request-id');
    const requestId =
      supplied && requestIdPattern.test(supplied) ? supplied : randomUUID();
    const startedAt = process.hrtime.bigint();
    response.setHeader('X-Request-Id', requestId);
    response.once('finish', () => {
      const durationMs =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      logger.info(
        {
          requestId,
          method: request.method,
          path: request.originalUrl.split('?')[0],
          statusCode: response.statusCode,
          durationMs: Number(durationMs.toFixed(2)),
          userId: request.userId,
          workspaceId: request.scope?.workspaceId,
        },
        'request completed',
      );
    });
    next();
  };
}

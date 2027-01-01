import { pino, type Logger } from 'pino';
import type { Environment } from './env.js';

export function createLogger(
  environment: Environment = process.env,
  name?: string,
): Logger {
  const level =
    environment.LOG_LEVEL ??
    (environment.NODE_ENV === 'test' ? 'silent' : 'info');
  return pino({
    level,
    ...(name ? { name } : {}),
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'res.headers["set-cookie"]',
        'password',
        '*.password',
        'token',
        '*.token',
      ],
      censor: '[redacted]',
    },
  });
}

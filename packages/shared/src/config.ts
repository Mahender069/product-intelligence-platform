import { z } from 'zod';

export const configSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  DATABASE_URL: z.string().url(),
  RABBITMQ_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(16),
  ML_URL: z.string().url(),
  API_PORT: z.coerce.number().int().positive().default(3000),
  WORKER_PREFETCH: z.coerce.number().int().positive().default(10),
  UPLOAD_DIR: z.string().default('./.data/uploads'),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(
  environment: Record<string, string | undefined> = process.env,
): Config {
  return configSchema.parse(environment);
}

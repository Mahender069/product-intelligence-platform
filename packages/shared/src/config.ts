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
  LLM_PROVIDER: z.enum(['ollama', 'gemini', 'grok']).default('ollama'),
  LLM_BASE_URL: z.string().url().optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().default('qwen3:4b'),
  EMBEDDING_PROVIDER: z.enum(['ollama', 'deterministic']).default('ollama'),
  EMBEDDING_BASE_URL: z.string().url().default('http://localhost:11434'),
  EMBEDDING_MODEL: z.string().default('nomic-embed-text'),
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

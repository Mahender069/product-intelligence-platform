import type { Router } from 'express';
import type { MlClient } from '@pip/core';
import { embeddingRequestSchema, type EmbeddingPreview, type Logger } from '@pip/shared';
import { requireScope } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';

function norm(vector: number[]): number {
  return Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
}

function similarity(a: number[], b: number[], aNorm: number, bNorm: number): number {
  if (aNorm === 0 || bNorm === 0) return 0;
  const dot = a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
  return Number((dot / (aNorm * bNorm)).toFixed(4));
}

export function registerEmbeddingRoutes(
  router: Router,
  jwtSecret: string,
  findMembership: Parameters<typeof requireScope>[1],
  ml: MlClient,
  logger?: Logger,
): void {
  const scoped = requireScope(jwtSecret, findMembership);
  const limit = rateLimit({ windowMs: 60_000, max: 60 });
  router.post('/embeddings', scoped, limit, async (request, response) => {
    const parsed = embeddingRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return void response.status(400).json({
        error: {
          code: 'INVALID_INPUT',
          message: 'Provide 1 to 16 non-empty texts of at most 2000 characters each',
        },
      });
    }
    try {
      const result = await ml.embed(parsed.data.texts, 'passage');
      const dimensions = result.vectors[0]?.length ?? 0;
      if (
        dimensions === 0 ||
        result.vectors.length !== parsed.data.texts.length ||
        result.vectors.some((vector) => vector.length !== dimensions)
      ) {
        throw new Error('Embedding provider returned inconsistent vectors');
      }
      const items = parsed.data.texts.map((text, index) => {
        const vector = result.vectors[index] ?? [];
        return { text, vector, norm: Number(norm(vector).toFixed(6)) };
      });
      const similarities = items.map((a) =>
        items.map((b) => similarity(a.vector, b.vector, a.norm, b.norm)),
      );
      const preview: EmbeddingPreview = {
        model: result.model,
        dimensions,
        items,
        similarities,
      };
      logger?.info(
        { model: result.model, dimensions, count: items.length },
        'embeddings generated',
      );
      response.json(preview);
    } catch (error) {
      logger?.warn({ err: error }, 'embedding preview failed');
      response.status(503).json({
        error: {
          code: 'EMBEDDING_UNAVAILABLE',
          message: 'Embedding provider is unavailable',
        },
      });
    }
  });
}

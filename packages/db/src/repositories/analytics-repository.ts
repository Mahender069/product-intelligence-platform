import type { PrismaClient } from '@prisma/client';
import { compileQuerySpec, type AnalyticsScope } from '@pip/core';
import type { QuerySpec } from '@pip/shared';

export type AnalyticsRepository = ReturnType<typeof createAnalyticsRepository>;

export function createAnalyticsRepository(db: PrismaClient) {
  return {
    run: async (scope: AnalyticsScope, spec: QuerySpec): Promise<Array<Record<string, unknown>>> => {
      const compiled = compileQuerySpec(spec, scope);
      return db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL statement_timeout = 5000');
        return tx.$queryRawUnsafe<Array<Record<string, unknown>>>(compiled.sql, ...compiled.params);
      });
    },
  };
}

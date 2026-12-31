import type { Prisma, PrismaClient } from '@prisma/client';

export type QueryRunRepository = ReturnType<typeof createQueryRunRepository>;

export function createQueryRunRepository(db: PrismaClient) {
  return {
    create: (data: {
      workspaceId: string; userId: string; question: string; route: string; status: string;
      plan?: Prisma.InputJsonValue; retrieved?: Prisma.InputJsonValue; sqlResults?: Prisma.InputJsonValue;
      answer?: Prisma.InputJsonValue; degraded?: boolean; latencyMs?: Prisma.InputJsonValue;
      inputTokens?: number; outputTokens?: number; costUsd?: Prisma.Decimal | number | string;
      model?: string; promptVersion?: string;
    }) => db.queryRun.create({ data }),
    finish: (id: string, data: {
      retrieved?: Prisma.InputJsonValue; answer?: Prisma.InputJsonValue; status: string; degraded?: boolean;
      latencyMs?: Prisma.InputJsonValue; inputTokens?: number; outputTokens?: number;
      costUsd?: Prisma.Decimal | number | string; model?: string; promptVersion?: string;
    }) => db.queryRun.update({ where: { id }, data }),
    findVisible: (id: string, workspaceId: string, userId: string, isAdmin: boolean) => db.queryRun.findFirst({
      where: { id, workspaceId, ...(isAdmin ? {} : { userId }) },
    }),
  };
}

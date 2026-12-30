import type { PrismaClient } from '@prisma/client';
import { customerSchema } from '@pip/shared';

export type CustomerRepository = ReturnType<typeof createCustomerRepository>;

export function createCustomerRepository(db: PrismaClient) {
  return {
    importRows: async (workspaceId: string, rawRows: unknown[]) => {
      const result = {
        imported: 0,
        failed: [] as Array<{ row: number; message: string }>,
      };
      await db.$transaction(async (tx) => {
        for (const [index, raw] of rawRows.entries()) {
          const parsed = customerSchema.safeParse(raw);
          if (!parsed.success) {
            result.failed.push({
              row: index + 2,
              message: 'external_id, name and valid segment are required',
            });
            continue;
          }
          await tx.customer.upsert({
            where: {
              workspaceId_externalId: {
                workspaceId,
                externalId: parsed.data.external_id,
              },
            },
            create: {
              workspaceId,
              externalId: parsed.data.external_id,
              name: parsed.data.name,
              segment: parsed.data.segment,
            },
            update: { name: parsed.data.name, segment: parsed.data.segment },
          });
          result.imported += 1;
        }
      });
      return result;
    },
  };
}

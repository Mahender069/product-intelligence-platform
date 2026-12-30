import type { PrismaClient } from '@prisma/client';
import type { Role } from '@pip/shared';

export type WorkspaceRepository = ReturnType<typeof createWorkspaceRepository>;

export function createWorkspaceRepository(db: PrismaClient) {
  return {
    create: async (name: string, userId: string) =>
      db.workspace.create({
        data: { name, memberships: { create: { userId, role: 'admin' } } },
      }),
    addOrUpdateMember: (workspaceId: string, userId: string, role: Role) =>
      db.membership.upsert({
        where: { userId_workspaceId: { userId, workspaceId } },
        create: { userId, workspaceId, role },
        update: { role },
      }),
  };
}

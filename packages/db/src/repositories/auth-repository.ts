import type { PrismaClient } from '@prisma/client';

export type AuthRepository = ReturnType<typeof createAuthRepository>;

export function createAuthRepository(db: PrismaClient) {
  return {
    findUserByEmail: (email: string) =>
      db.user.findUnique({ where: { email } }),
    findUserById: (id: string) => db.user.findUnique({ where: { id } }),
    createUser: (email: string, passwordHash: string) =>
      db.user.create({ data: { email, passwordHash } }),
    listMemberships: (userId: string) =>
      db.membership.findMany({
        where: { userId },
        include: { workspace: true },
      }),
    findMembership: (userId: string, workspaceId: string) =>
      db.membership.findUnique({
        where: { userId_workspaceId: { userId, workspaceId } },
      }),
  };
}

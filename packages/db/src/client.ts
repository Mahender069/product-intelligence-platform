import { PrismaClient } from '@prisma/client';

export type Db = PrismaClient;

export function createDb(databaseUrl = process.env.DATABASE_URL): Db {
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  return new PrismaClient({ datasources: { db: { url: databaseUrl } } });
}

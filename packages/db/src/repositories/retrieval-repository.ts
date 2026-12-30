import { Prisma, type PrismaClient } from '@prisma/client';
import type { RetrievalFilters } from '@pip/shared';
import type { RetrievalHit } from '@pip/core';

export type RetrievalScope = { workspaceId: string; role: 'admin' | 'pm' | 'viewer' };
export type RetrievalRepository = ReturnType<typeof createRetrievalRepository>;

export function createRetrievalRepository(db: PrismaClient) {
  return {
    search: async (scope: RetrievalScope, filters: RetrievalFilters, vector: number[] | null, query: string): Promise<{ vector: RetrievalHit[]; text: RetrievalHit[]; identifier: RetrievalHit[] }> => {
      const conditions = visibilityConditions(scope, filters);
      const vectorHits = vector ? await vectorSearch(db, conditions, vector) : [];
      const textHits = await textSearch(db, conditions, query);
      const identifierHits = await identifierSearch(db, conditions, query);
      return { vector: vectorHits, text: textHits, identifier: identifierHits };
    },
  };
}

type SqlCondition = ReturnType<typeof Prisma.sql>;

function visibilityConditions(scope: RetrievalScope, filters: RetrievalFilters): SqlCondition[] {
  const conditions: SqlCondition[] = [
    Prisma.sql`c.workspace_id = ${scope.workspaceId}::uuid`,
    Prisma.sql`(${scope.role} IN ('admin', 'pm') OR d.restricted = false)`,
  ];
  if (filters.sourceTypes?.length) conditions.push(Prisma.sql`d.source_type IN (${Prisma.join(filters.sourceTypes)})`);
  if (filters.modules?.length) conditions.push(Prisma.sql`d.product_module IN (${Prisma.join(filters.modules)})`);
  if (filters.segments?.length) conditions.push(Prisma.sql`cust.segment::text IN (${Prisma.join(filters.segments)})`);
  if (filters.from) conditions.push(Prisma.sql`d.occurred_at >= ${new Date(filters.from)}`);
  if (filters.to) conditions.push(Prisma.sql`d.occurred_at < ${new Date(filters.to)}`);
  return conditions;
}

async function vectorSearch(db: PrismaClient, conditions: SqlCondition[], vector: number[]): Promise<RetrievalHit[]> {
  const literal = JSON.stringify(vector);
  const where = Prisma.join(conditions, ' AND ');
  const rows = await db.$queryRaw<Array<DbHit>>`
    SELECT c.id AS "chunkId", c.document_id AS "documentId", d.source_type AS "sourceType",
      d.external_id AS "externalId", d.title, d.occurred_at AS "occurredAt", c.content AS text,
      c.token_count AS "tokenCount", 1 - (c.embedding <=> ${literal}::vector) AS score
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    LEFT JOIN customers cust ON cust.workspace_id = d.workspace_id AND cust.external_id = d.customer_external_id
    WHERE ${where}
    ORDER BY c.embedding <=> ${literal}::vector, c.id
    LIMIT 30`;
  return rows;
}

async function textSearch(db: PrismaClient, conditions: SqlCondition[], query: string): Promise<RetrievalHit[]> {
  const terms = query.split(/[^A-Za-z0-9_]+/).map((term) => term.trim()).filter(Boolean).join(' | ');
  if (!terms) return [];
  const where = Prisma.join([...conditions, Prisma.sql`c.tsv @@ to_tsquery('english', ${terms})`], ' AND ');
  const rows = await db.$queryRaw<Array<DbHit>>`
    SELECT c.id AS "chunkId", c.document_id AS "documentId", d.source_type AS "sourceType",
      d.external_id AS "externalId", d.title, d.occurred_at AS "occurredAt", c.content AS text,
      c.token_count AS "tokenCount", ts_rank_cd(c.tsv, to_tsquery('english', ${terms})) AS score
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    LEFT JOIN customers cust ON cust.workspace_id = d.workspace_id AND cust.external_id = d.customer_external_id
    WHERE ${where}
    ORDER BY score DESC, c.id
    LIMIT 30`;
  return rows;
}

async function identifierSearch(db: PrismaClient, conditions: SqlCondition[], query: string): Promise<RetrievalHit[]> {
  const identifiers = [...new Set(query.match(/\b[A-Z]{2,}(?:[_-][A-Z0-9]+)+\b/g) ?? [])];
  if (!identifiers.length) return [];
  const where = Prisma.join([...conditions, Prisma.sql`c.identifiers && ${identifiers}`], ' AND ');
  const rows = await db.$queryRaw<Array<DbHit>>`
    SELECT c.id AS "chunkId", c.document_id AS "documentId", d.source_type AS "sourceType",
      d.external_id AS "externalId", d.title, d.occurred_at AS "occurredAt", c.content AS text,
      c.token_count AS "tokenCount", 1.0 AS score
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    LEFT JOIN customers cust ON cust.workspace_id = d.workspace_id AND cust.external_id = d.customer_external_id
    WHERE ${where}
    ORDER BY d.external_id, c.id
    LIMIT 30`;
  return rows;
}

type DbHit = RetrievalHit;

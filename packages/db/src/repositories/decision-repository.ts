import type { Prisma, PrismaClient } from '@prisma/client';
import type { RetrievalScope } from './retrieval-repository.js';

export type DecisionRepository = ReturnType<typeof createDecisionRepository>;
export type DecisionEvidence = { documentId: string; sourceType: string; externalId: string; title: string; occurredAt: Date | null; text: string };

export function createDecisionRepository(db: PrismaClient) {
  return {
    list: async (scope: RetrievalScope, featureKey?: string, status?: 'approved' | 'postponed' | 'rejected' | 'planned' | 'shipped') => {
      const where: Prisma.DecisionWhereInput = { workspaceId: scope.workspaceId, document: scope.role === 'viewer' ? { restricted: false } : {} };
      if (featureKey) where.featureKey = { contains: featureKey, mode: 'insensitive' };
      if (status) where.status = status;
      return db.decision.findMany({ where, orderBy: { decidedAt: 'desc' }, take: 100 });
    },
    find: async (scope: RetrievalScope, question: string, featureKey: string | null) => {
      const terms = [...new Set(`${featureKey ?? ''} ${question}`.toLowerCase().split(/[^a-z0-9]+/).filter((term) => term.length > 2))].slice(0, 8);
      const visibility = scope.role === 'viewer' ? { restricted: false } : {};
      const decisionWhere: Prisma.DecisionWhereInput = { workspaceId: scope.workspaceId, document: visibility };
      if (terms.length) decisionWhere.OR = terms.flatMap((term) => [{ featureKey: { contains: term, mode: 'insensitive' } }, { title: { contains: term, mode: 'insensitive' } }, { reason: { contains: term, mode: 'insensitive' } }]);
      const decisions = await db.decision.findMany({
        where: decisionWhere,
        include: { document: { select: { id: true, sourceType: true, externalId: true, title: true, body: true, occurredAt: true } } },
        orderBy: { decidedAt: 'desc' },
        take: 10,
      });
      const decision = decisions[0];
      if (!decision) return null;
      const feedbackWhere: Prisma.DocumentWhereInput = { workspaceId: scope.workspaceId, sourceType: 'feedback', restricted: false };
      if (terms.length) feedbackWhere.OR = terms.map((term) => ({ body: { contains: term, mode: 'insensitive' } }));
      if (decision.decidedAt) feedbackWhere.occurredAt = { lte: decision.decidedAt };
      const feedback = await db.document.findMany({
        where: feedbackWhere,
        select: { id: true, sourceType: true, externalId: true, title: true, body: true, occurredAt: true },
        orderBy: { occurredAt: 'desc' },
        take: 10,
      });
      const evidence: DecisionEvidence[] = [{ documentId: decision.document.id, sourceType: decision.document.sourceType, externalId: decision.document.externalId, title: decision.document.title, occurredAt: decision.document.occurredAt, text: decision.document.body }];
      const relatedFeedback: DecisionEvidence[] = feedback.map((item) => ({ documentId: item.id, sourceType: item.sourceType, externalId: item.externalId, title: item.title, occurredAt: item.occurredAt, text: item.body }));
      return { decision, evidence, feedback: relatedFeedback };
    },
  };
}

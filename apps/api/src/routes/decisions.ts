import type { Router } from 'express';
import type { DecisionRepository } from '@pip/db';
import { requireScope } from '../middleware/auth.js';

export function registerDecisionRoutes(router: Router, jwtSecret: string, findMembership: Parameters<typeof requireScope>[1], decisions: DecisionRepository): void {
  const scoped = requireScope(jwtSecret, findMembership);
  router.get('/decisions', scoped, async (request, response) => {
    const featureKey = typeof request.query.featureKey === 'string' ? request.query.featureKey : undefined;
    const rawStatus = typeof request.query.status === 'string' ? request.query.status : undefined;
    const status = ['approved', 'postponed', 'rejected', 'planned', 'shipped'].includes(rawStatus ?? '') ? rawStatus as 'approved' | 'postponed' | 'rejected' | 'planned' | 'shipped' : undefined;
    response.json({ decisions: await decisions.list({ workspaceId: request.scope!.workspaceId, role: request.scope!.role }, featureKey, status) });
  });
}

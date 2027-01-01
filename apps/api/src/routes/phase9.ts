import type { Router } from 'express';
import type { Phase9Repository } from '@pip/db';
import { requireRole, requireScope } from '../middleware/auth.js';

export function registerPhase9Routes(router: Router, jwtSecret: string, findMembership: Parameters<typeof requireScope>[1], phase9: Phase9Repository): void {
  const scoped = requireScope(jwtSecret, findMembership);
  const pm = requireRole('admin', 'pm');
  router.post('/cluster-runs', scoped, pm, async (request, response) => {
    response.status(202).json({ run: await phase9.createClusterRun(request.scope!.workspaceId, request.body?.params ?? {}) });
  });
  router.get('/clusters', scoped, async (request, response) => { response.json({ clusters: await phase9.listClusters(request.scope!.workspaceId) }); });
  router.patch('/clusters/:id', scoped, pm, async (request, response) => {
    const label = typeof request.body?.label === 'string' ? request.body.label.trim() : '';
    if (!label || label.split(/\s+/).length > 6) return void response.status(400).json({ error: { code: 'INVALID_LABEL', message: 'Label must contain 1 to 6 words' } });
    await phase9.renameCluster(request.scope!.workspaceId, routeId(request.params.id), label);
    response.json({ status: 'updated' });
  });
  router.post('/clusters/:id/merge', scoped, pm, async (request, response) => {
    await phase9.mergeClusters(request.scope!.workspaceId, routeId(request.params.id), String(request.body?.targetClusterId ?? ''));
    response.json({ status: 'updated' });
  });
  router.post('/clusters/:id/members/:documentId/move', scoped, pm, async (request, response) => {
    await phase9.moveMember(request.scope!.workspaceId, routeId(request.params.documentId), routeId(request.params.id), String(request.body?.targetClusterId ?? ''));
    response.json({ status: 'updated' });
  });
  router.post('/enrichment-reports', scoped, pm, async (request, response) => {
    const labels = Array.isArray(request.body?.labels) ? request.body.labels : [];
    if (labels.length !== 200) return void response.status(400).json({ error: { code: 'HAND_LABEL_COUNT', message: 'Exactly 200 hand labels are required' } });
    response.status(201).json({ report: await phase9.createReport(request.scope!.workspaceId, request.scope!.userId, labels) });
  });
  router.get('/enrichment-reports', scoped, async (request, response) => { response.json({ reports: await phase9.listReports(request.scope!.workspaceId) }); });
}

function routeId(value: string | string[] | undefined): string { return Array.isArray(value) ? value[0] ?? '' : value ?? ''; }

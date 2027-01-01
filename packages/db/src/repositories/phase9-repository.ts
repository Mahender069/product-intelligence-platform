import type { PrismaClient, Prisma } from '@prisma/client';
import { clusterVectors, classifyWithKeywords, type EnrichmentClassifier, type EnrichmentResult } from '@pip/core';

export type Phase9Repository = ReturnType<typeof createPhase9Repository>;

export function createPhase9Repository(db: PrismaClient) {
  return {
    enrichDocuments: async (workspaceId: string, documentIds: string[], classifier: EnrichmentClassifier = async (text) => classifyWithKeywords(text)) => {
      const documents = await db.document.findMany({ where: { workspaceId, id: { in: documentIds }, OR: [{ productModule: null }, { issueCategory: null }] }, select: { id: true, title: true, body: true, productModule: true, moduleSource: true, issueCategory: true, categorySource: true } });
      for (const document of documents) {
        const result: EnrichmentResult = await classifier(`${document.title}\n${document.body}`);
        const data: Prisma.DocumentUpdateInput = {};
        if (!document.productModule && result.product_module) { data.productModule = result.product_module; data.moduleSource = 'llm'; }
        if (!document.issueCategory && result.issue_category) { data.issueCategory = result.issue_category; data.categorySource = 'llm'; }
        if (Object.keys(data).length) await db.document.updateMany({ where: { id: document.id, workspaceId, productModule: document.productModule, issueCategory: document.issueCategory }, data });
      }
      return documents.length;
    },

    createClusterRun: (workspaceId: string, params: Prisma.InputJsonValue = {}) => db.$transaction(async (tx) => {
      const run = await tx.clusterRun.create({ data: { workspaceId, params, status: 'queued' } });
      await tx.outbox.create({ data: { routingKey: 'cluster.run', payload: { workspaceId, runId: run.id } } });
      return run;
    }),

    runCluster: async (workspaceId: string, runId: string, threshold = 0.82) => {
      const rows = await db.$queryRaw<Array<{ id: string; vector: string }>>`SELECT d.id, c.embedding::text AS vector FROM documents d JOIN chunks c ON c.document_id = d.id AND c.ordinal = 0 WHERE d.workspace_id = ${workspaceId}::uuid AND d.restricted = false`;
      const parsed = rows.map((row) => ({ id: row.id, vector: row.vector.replaceAll('[', '').replaceAll(']', '').split(',').map(Number) }));
      const result = clusterVectors(parsed, threshold);
      const previous = await db.clusterRun.findFirst({ where: { workspaceId, status: 'completed', id: { not: runId } }, orderBy: { createdAt: 'desc' }, include: { clusters: { include: { members: true } } } });
      await db.$transaction(async (tx) => {
        await tx.clusterRun.update({ where: { id: runId }, data: { status: 'running', noiseCount: result.noise.length } });
        for (const assignment of result.clusters) {
          const overlap = previous?.clusters.map((cluster) => ({ cluster, count: assignment.memberIds.filter((id) => cluster.members.some((member) => member.documentId === id)).length })).sort((a, b) => b.count - a.count)[0];
          const carry = overlap && overlap.count / assignment.memberIds.length >= 0.6 ? overlap.cluster : undefined;
          const cluster = await tx.cluster.create({ data: { runId, label: carry?.label ?? `Cluster ${assignment.id.split('-')[1]}`, labelSource: carry?.labelSource ?? 'llm', summary: carry?.summary ?? 'Automatically grouped customer reports.', size: assignment.memberIds.length } });
          await tx.clusterMember.createMany({ data: assignment.memberIds.map((documentId) => ({ clusterId: cluster.id, documentId })) });
        }
        await tx.clusterRun.update({ where: { id: runId }, data: { status: 'completed' } });
      });
      return { clusters: result.clusters.length, noise: result.noise.length };
    },

    listClusters: async (workspaceId: string) => {
      const latest = await db.clusterRun.findFirst({ where: { workspaceId, status: 'completed' }, orderBy: { createdAt: 'desc' } });
      return latest ? db.cluster.findMany({ where: { runId: latest.id }, include: { members: { include: { document: { select: { id: true, title: true, sourceType: true, externalId: true, productModule: true, issueCategory: true } } } }, run: { select: { id: true, createdAt: true, noiseCount: true } } }, orderBy: { label: 'asc' } }) : [];
    },
    renameCluster: (workspaceId: string, clusterId: string, label: string) => db.cluster.updateMany({ where: { id: clusterId, run: { workspaceId } }, data: { label, labelSource: 'human' } }),
    mergeClusters: async (workspaceId: string, sourceId: string, targetId: string) => db.$transaction(async (tx) => {
      const [source, target] = await Promise.all([tx.cluster.findFirst({ where: { id: sourceId, run: { workspaceId } }, include: { members: true } }), tx.cluster.findFirst({ where: { id: targetId, run: { workspaceId } }, include: { members: true } })]);
      if (!source || !target || source.runId !== target.runId) throw new Error('Clusters must belong to the same workspace and run');
      const existing = new Set(target.members.map((member) => member.documentId));
      await tx.clusterMember.createMany({ data: source.members.filter((member) => !existing.has(member.documentId)).map((member) => ({ clusterId: target.id, documentId: member.documentId })) });
      await tx.cluster.update({ where: { id: target.id }, data: { size: target.members.length + source.members.filter((member) => !existing.has(member.documentId)).length, labelSource: 'human' } });
      await tx.cluster.delete({ where: { id: source.id } });
    }),
    moveMember: async (workspaceId: string, documentId: string, fromClusterId: string, toClusterId: string) => db.$transaction(async (tx) => {
      const [from, to] = await Promise.all([tx.cluster.findFirst({ where: { id: fromClusterId, run: { workspaceId } } }), tx.cluster.findFirst({ where: { id: toClusterId, run: { workspaceId } } })]);
      if (!from || !to || from.runId !== to.runId) throw new Error('Clusters must belong to the same workspace and run');
      await tx.clusterMember.delete({ where: { clusterId_documentId: { clusterId: from.id, documentId } } });
      await tx.clusterMember.upsert({ where: { clusterId_documentId: { clusterId: to.id, documentId } }, create: { clusterId: to.id, documentId }, update: {} });
      await tx.cluster.update({ where: { id: from.id }, data: { size: { decrement: 1 } } });
      await tx.cluster.update({ where: { id: to.id }, data: { size: { increment: 1 }, labelSource: 'human' } });
    }),

    createReport: (workspaceId: string, createdBy: string, labels: Array<{ documentId: string; module: string; category: string }>) => db.$transaction(async (tx) => {
      const docs = await tx.document.findMany({ where: { workspaceId, id: { in: labels.map((label) => label.documentId) } }, select: { id: true, productModule: true, issueCategory: true } });
      const byId = new Map(docs.map((doc) => [doc.id, doc]));
      const valid = labels.filter((label) => byId.has(label.documentId));
      const correct = valid.filter((label) => { const doc = byId.get(label.documentId)!; return doc.productModule === label.module && doc.issueCategory === label.category; }).length;
      const latest = await tx.clusterRun.findFirst({ where: { workspaceId, status: 'completed' }, orderBy: { createdAt: 'desc' }, include: { clusters: { include: { members: true } } } });
      const clusterPurity = latest ? purity(valid, latest.clusters) : null;
      return tx.enrichmentReport.create({ data: { workspaceId, createdBy, itemCount: valid.length, enrichmentAccuracy: valid.length ? correct / valid.length : null, clusterPurity, labels: valid as unknown as Prisma.InputJsonValue } });
    }),
    listReports: (workspaceId: string) => db.enrichmentReport.findMany({ where: { workspaceId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  };
}

function purity(labels: Array<{ documentId: string; module: string; category: string }>, clusters: Array<{ members: Array<{ documentId: string }> }>): number | null {
  const labelMap = new Map(labels.map((label) => [label.documentId, `${label.module}|${label.category}`]));
  let total = 0; let correct = 0;
  for (const cluster of clusters) {
    const values = cluster.members.map((member) => labelMap.get(member.documentId)).filter((value): value is string => Boolean(value));
    if (!values.length) continue;
    const counts = new Map<string, number>(); values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
    correct += Math.max(...counts.values()); total += values.length;
  }
  return total ? correct / total : null;
}

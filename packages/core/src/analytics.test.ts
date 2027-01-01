import { describe, expect, it } from 'vitest';
import { compileQuerySpec, fallbackPlan, validatePlan } from './index.js';
import { querySpecSchema } from '@pip/shared';

describe('query planning and analytics compiler', () => {
  it('compiles count documents with tenant and visibility predicates', () => {
    const spec = querySpecSchema.parse({ metric: 'count_documents', sourceTypes: ['support_ticket'], groupBy: ['month'], filters: { modules: ['notifications'] } });
    const compiled = compileQuerySpec(spec, { workspaceId: 'workspace-1', role: 'viewer' });
    expect(compiled.sql).toContain('count(DISTINCT d.id)');
    expect(compiled.sql).toContain('d.workspace_id = $1::uuid');
    expect(compiled.sql).toContain('d.restricted = false');
    expect(compiled.sql).not.toContain('notifications');
    expect(compiled.params.some((value) => Array.isArray(value) && value.includes('notifications'))).toBe(true);
  });

  it('supports explicit period comparison and latest-release anchors', () => {
    const compared = querySpecSchema.parse({ metric: 'avg_rating', groupBy: ['module'], filters: {}, compare: { a: { from: '2026-01-01T00:00:00.000Z', to: '2026-02-01T00:00:00.000Z' }, b: { from: '2026-02-01T00:00:00.000Z', to: '2026-03-01T00:00:00.000Z' } } });
    const explicit = compileQuerySpec(compared, { workspaceId: 'w', role: 'admin' });
    expect(explicit.sql).toContain('AS "comparison"');
    expect(explicit.params).toContain('2026-02-01T00:00:00.000Z');
    const anchored = querySpecSchema.parse({ metric: 'documents_per_100_customers', groupBy: ['week'], filters: {}, compare: { anchor: 'latest_release', windowDays: 14 } });
    const latest = compileQuerySpec(anchored, { workspaceId: 'w', role: 'pm' });
    expect(latest.sql).toContain('latest_release');
    expect(latest.params).toContain(14);
  });

  it('falls back to rag-safe keywords for invalid planner output', () => {
    const plan = fallbackPlan('Count tickets; DROP TABLE documents');
    expect(plan.route).toBe('rag');
    expect(plan.querySpecs).toEqual([]);
    expect(() => validatePlan({ route: 'sql', filters: {}, keywords: ['count'], querySpecs: [], featureKey: null })).toThrow();
  });

  it('falls back to the decision route for decision questions', () => {
    expect(fallbackPlan('Why was bulk export postponed?').route).toBe('decision');
  });
});

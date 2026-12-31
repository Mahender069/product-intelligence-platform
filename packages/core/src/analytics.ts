import type { QuerySpec, QueryRange } from '@pip/shared';

export type AnalyticsScope = { workspaceId: string; role: 'admin' | 'pm' | 'viewer' };
export type CompiledQuery = { sql: string; params: unknown[] };

const groupExpressions: Record<string, string> = {
  month: `to_char(date_trunc('month', d.occurred_at), 'YYYY-MM')`,
  week: `to_char(date_trunc('week', d.occurred_at), 'YYYY-MM-DD')`,
  module: `coalesce(d.product_module, 'unclassified')`,
  segment: `coalesce(cust.segment::text, 'unclassified')`,
  category: `coalesce(d.issue_category, 'unclassified')`,
  source_type: 'd.source_type',
};

export function compileQuerySpec(spec: QuerySpec, scope: AnalyticsScope): CompiledQuery {
  const params: unknown[] = [scope.workspaceId];
  const where: string[] = [`d.workspace_id = $1::uuid`, `( $2::text = 'admin' OR $2::text = 'pm' OR d.restricted = false)`];
  params.push(scope.role);
  const filters = spec.filters;
  const sourceTypes = spec.sourceTypes.length ? spec.sourceTypes : (filters.sourceTypes ?? []);
  if (sourceTypes.length) { params.push(sourceTypes); where.push(`d.source_type = ANY($${params.length}::text[])`); }
  if (filters.modules?.length) { params.push(filters.modules); where.push(`d.product_module = ANY($${params.length}::text[])`); }
  let segmentParam: number | undefined;
  if (filters.segments?.length) { params.push(filters.segments); segmentParam = params.length; where.push(`cust.segment::text = ANY($${params.length}::text[])`); }
  const groupBy = spec.groupBy.map((group) => groupExpressions[group]);
  const selectGroup = groupBy.length ? `${groupBy.map((expression, index) => `${expression} AS "group${index + 1}"`).join(', ')}, ` : '';
  const groupClause = groupBy.length ? ` GROUP BY ${groupBy.join(', ')}` : '';
  let prefix = '';
  let comparison = '';
  if (spec.compare && 'anchor' in spec.compare) {
    prefix = `WITH latest_release AS (SELECT max(occurred_at) AS released_at FROM documents WHERE workspace_id = $${params.length + 1}::uuid AND source_type = 'release_note') `;
    params.push(scope.workspaceId);
    where.push(`((d.occurred_at >= (SELECT released_at - ($${params.length + 1} * INTERVAL '1 day') FROM latest_release) AND d.occurred_at < (SELECT released_at FROM latest_release)) OR (d.occurred_at >= (SELECT released_at FROM latest_release) AND d.occurred_at < (SELECT released_at + ($${params.length + 1} * INTERVAL '1 day') FROM latest_release)))`);
    params.push(spec.compare.windowDays);
  } else if (spec.compare) {
    const a = addRange(params, spec.compare.a);
    const b = addRange(params, spec.compare.b);
    where.push(`((d.occurred_at >= $${a.from} AND d.occurred_at < $${a.to}) OR (d.occurred_at >= $${b.from} AND d.occurred_at < $${b.to}))`);
    comparison = `CASE WHEN d.occurred_at >= $${a.from} AND d.occurred_at < $${a.to} THEN 'a' ELSE 'b' END AS "comparison", `;
  } else {
    if (filters.from) { params.push(filters.from); where.push(`d.occurred_at >= $${params.length}`); }
    if (filters.to) { params.push(filters.to); where.push(`d.occurred_at < $${params.length}`); }
  }
  if (spec.compare && 'anchor' in spec.compare) comparison = `CASE WHEN d.occurred_at < (SELECT released_at FROM latest_release) THEN 'before' ELSE 'after' END AS "comparison", `;
  const value = metricExpression(spec.metric, segmentParam);
  const sql = `${prefix}SELECT ${selectGroup}${comparison}${value} AS "value" FROM documents d LEFT JOIN customers cust ON cust.workspace_id = d.workspace_id AND cust.external_id = d.customer_external_id WHERE ${where.join(' AND ')}${groupClause} ORDER BY 1 LIMIT 200`;
  return { sql, params };
}

function metricExpression(metric: QuerySpec['metric'], segmentParam?: number): string {
  if (metric === 'count_customers') return 'count(DISTINCT cust.id)::int';
  if (metric === 'avg_rating') return 'round(avg(d.rating)::numeric, 2)';
  if (metric === 'documents_per_100_customers') return `round(100.0 * count(DISTINCT d.id) / nullif((SELECT count(*) FROM customers c2 WHERE c2.workspace_id = $1::uuid${segmentParam ? ` AND c2.segment::text = ANY($${segmentParam}::text[])` : ''}), 0), 2)`;
  return 'count(DISTINCT d.id)::int';
}

function addRange(params: unknown[], range: QueryRange): { from: number; to: number } {
  params.push(range.from); const from = params.length;
  params.push(range.to); const to = params.length;
  return { from, to };
}

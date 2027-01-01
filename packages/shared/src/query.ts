import { z } from 'zod';
import { retrievalFiltersSchema, type RetrievalFilters } from './ingestion.js';

export const queryMetricSchema = z.enum(['count_documents', 'count_customers', 'avg_rating', 'documents_per_100_customers']);
export const queryGroupSchema = z.enum(['month', 'week', 'module', 'segment', 'category', 'source_type']);
export const rangeSchema = z.object({ from: z.string().datetime(), to: z.string().datetime() });
export const querySpecSchema = z.object({
  metric: queryMetricSchema,
  sourceTypes: z.array(z.enum(['support_ticket', 'feedback', 'product_doc', 'release_note', 'decision_record'])).default([]),
  groupBy: z.array(queryGroupSchema).max(2).default([]),
  filters: retrievalFiltersSchema.default({}),
  compare: z.union([
    z.object({ a: rangeSchema, b: rangeSchema }),
    z.object({ anchor: z.literal('latest_release'), windowDays: z.number().int().min(1).max(365) }),
  ]).optional(),
});
export const queryPlanSchema = z.object({
  route: z.enum(['rag', 'sql', 'hybrid', 'decision']),
  filters: retrievalFiltersSchema.default({}),
  keywords: z.array(z.string().trim().min(1).max(100)).min(2).max(8),
  querySpecs: z.array(querySpecSchema).max(3).default([]),
  featureKey: z.string().trim().min(1).nullable().default(null),
});
export type QuerySpec = z.infer<typeof querySpecSchema>;
export type QueryPlan = z.infer<typeof queryPlanSchema>;
export type QueryRange = z.infer<typeof rangeSchema>;
export type QueryFilters = RetrievalFilters;

export const constraintStatusSchema = z.enum(['yes', 'no', 'unknown']);
export const decisionRelatedFeedbackSchema = z.object({
  ref: z.string().regex(/^S[1-9][0-9]*$/),
  documentId: z.string().uuid(),
  externalId: z.string(),
  title: z.string(),
  occurredAt: z.string().nullable(),
  snippet: z.string(),
});
export const decisionResponseSchema = z.object({
  originalRequest: z.string(),
  decision: z.string(),
  reason: z.string(),
  evidence: z.array(z.string().regex(/^S[1-9][0-9]*$/)),
  relatedFeedback: z.array(decisionRelatedFeedbackSchema),
  constraintStillRelevant: constraintStatusSchema,
});
export type DecisionResponse = z.infer<typeof decisionResponseSchema>;

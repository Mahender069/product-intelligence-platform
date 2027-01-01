import { z } from 'zod';

export const supportTicketSchema = z.object({
  ticket_id: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  message: z.string().trim().min(1),
  created_at: z.coerce.date(),
  customer_id: z.string().trim().min(1).optional(),
  product_module: z.string().trim().min(1).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
});

const date = z.coerce.date();
const optionalString = z.string().trim().min(1).optional();

export const feedbackSchema = z.object({
  feedback_id: z.string().trim().min(1), kind: z.enum(['feature_request', 'review', 'interview']),
  text: z.string().trim().min(1), created_at: date, title: optionalString,
  customer_id: optionalString, rating: z.coerce.number().int().min(1).max(5).optional(), product_module: optionalString,
});
export const productDocSchema = z.object({
  doc_id: z.string().trim().min(1), title: z.string().trim().min(1), updated_at: date,
  body: z.string().trim().min(1), product_module: optionalString, restricted: z.coerce.boolean().optional(),
});
export const releaseNoteSchema = z.object({
  release_id: z.string().trim().min(1), version: z.string().trim().min(1), released_at: date,
  body: z.string().trim().min(1), product_module: optionalString,
});
export const decisionRecordSchema = z.object({
  decision_id: z.string().trim().min(1), title: z.string().trim().min(1),
  status: z.enum(['approved', 'postponed', 'rejected', 'planned', 'shipped']), decided_at: date,
  body: z.string().trim().min(1), feature_key: optionalString, reason: optionalString,
  constraints: z.array(z.string()).optional(), restricted: z.coerce.boolean().optional(),
});

export const customerSchema = z.object({
  external_id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  segment: z.enum(['enterprise', 'mid_market', 'smb', 'free']),
});

export type SupportTicket = z.infer<typeof supportTicketSchema>;
export type CustomerImport = z.infer<typeof customerSchema>;
export type SourceType = 'support_ticket' | 'feedback' | 'product_doc' | 'release_note' | 'decision_record';
export type PdfMetadata = {
  doc_id?: string;
  title?: string;
  updated_at?: string;
  product_module?: string;
  restricted?: boolean;
};
export const enrichmentResultSchema = z.object({
  product_module: z.enum(['tasks', 'collaboration', 'payments', 'notifications', 'reporting', 'integrations']).nullable(),
  issue_category: z.enum(['bug', 'delivery_failure', 'too_many_alerts', 'usability', 'feature_gap', 'performance', 'billing', 'other']).nullable(),
});
export type EnrichmentResult = z.infer<typeof enrichmentResultSchema>;
export const retrievalModeSchema = z.enum(['vector', 'text', 'hybrid', 'hybrid_rerank']);
export const retrievalFiltersSchema = z.object({
  sourceTypes: z.array(z.enum(['support_ticket', 'feedback', 'product_doc', 'release_note', 'decision_record'])).optional(),
  modules: z.array(z.string().trim().min(1)).optional(),
  segments: z.array(z.enum(['enterprise', 'mid_market', 'smb', 'free'])).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
export const searchRequestSchema = z.object({
  query: z.string().trim().min(1).max(2000),
  mode: retrievalModeSchema.default('hybrid'),
  filters: retrievalFiltersSchema.default({}),
});
export type RetrievalMode = z.infer<typeof retrievalModeSchema>;
export type RetrievalFilters = z.infer<typeof retrievalFiltersSchema>;
export const queryRequestSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  filters: retrievalFiltersSchema.default({}),
});
export type QueryRequest = z.infer<typeof queryRequestSchema>;
export const answerBlockSchema = z.object({
  type: z.enum(['finding', 'recommendation', 'caveat']),
  text: z.string().trim().min(1).max(4000),
  citations: z.array(z.string().regex(/^[SQ][1-9][0-9]*$/)).default([]),
});
export const answerSchema = z.object({
  insufficient: z.boolean(),
  blocks: z.array(answerBlockSchema).max(20),
});
export type Answer = z.infer<typeof answerSchema>;
export type JobMessage = { jobId: string };
export type ProcessMessage = { jobId: string; itemIds: string[] };

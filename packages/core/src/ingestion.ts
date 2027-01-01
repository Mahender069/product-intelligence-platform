import { createHash } from 'node:crypto';
import { decisionRecordSchema, feedbackSchema, productDocSchema, releaseNoteSchema, supportTicketSchema, type SourceType, type SupportTicket } from '@pip/shared';

export type NormalizedTicket = {
  sourceType: 'support_ticket';
  externalId: string;
  title: string;
  body: string;
  raw: unknown;
  contentHash: string;
  customerExternalId: string | null;
  productModule: string | null;
  issueCategory: null;
  priority: number | null;
  rating: null;
  occurredAt: Date;
  restricted: false;
};
export type NormalizedDocument = { sourceType: SourceType; externalId: string; title: string; body: string; raw: unknown; contentHash: string; customerExternalId: string | null; productModule: string | null; issueCategory: string | null; priority: number | null; rating: number | null; occurredAt: Date; restricted: boolean; decisionFeatureKey?: string; decisionReason?: string; decisionConstraints?: string[] };

const priorityValues: Record<NonNullable<SupportTicket['priority']>, number> = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
};

export function parseCsv(input: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    const next = input[index + 1];
    if (character === '"' && quoted && next === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      row.push(value);
      value = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && next === '\n') index += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  const [headers, ...data] = rows;
  if (!headers || headers.length === 0)
    throw new Error('CSV has no header row');
  return data
    .filter((values) => values.some(Boolean))
    .map((values) =>
      Object.fromEntries(
        headers.map((header, index) => [header.trim(), values[index] ?? '']),
      ),
    );
}

export function parseSupportTicketFile(
  file: Buffer,
  fileName: string,
): unknown[] {
  if (fileName.toLowerCase().endsWith('.json')) {
    const parsed: unknown = JSON.parse(file.toString('utf8'));
    if (!Array.isArray(parsed))
      throw new Error('Support ticket JSON must be an array');
    return parsed;
  }
  return parseCsv(file.toString('utf8'));
}

export function normalizeSupportTicket(raw: unknown): NormalizedTicket {
  const ticket = supportTicketSchema.parse(raw);
  const normalized = {
    sourceType: 'support_ticket' as const,
    externalId: ticket.ticket_id,
    title: ticket.subject,
    body: ticket.message,
    customerExternalId: ticket.customer_id ?? null,
    productModule: ticket.product_module ?? null,
    issueCategory: null,
    priority: ticket.priority ? priorityValues[ticket.priority] : null,
    rating: null,
    occurredAt: ticket.created_at,
    restricted: false as const,
  };
  const contentHash = createHash('sha256')
    .update(stableJson(normalized))
    .digest('hex');
  return { ...normalized, raw, contentHash };
}

function stableJson(value: object): string {
  return JSON.stringify(value, Object.keys(value).sort());
}

export function normalizeSource(sourceType: SourceType, raw: unknown): NormalizedDocument {
  if (sourceType === 'support_ticket') return normalizeSupportTicket(raw);
  const normalized = sourceType === 'feedback'
    ? (() => { const item = feedbackSchema.parse(raw); return { externalId: item.feedback_id, title: item.title ?? item.kind, body: item.text, customerExternalId: item.customer_id ?? null, productModule: item.product_module ?? null, issueCategory: null, priority: null, rating: item.rating ?? null, occurredAt: item.created_at, restricted: false }; })()
    : sourceType === 'product_doc'
      ? (() => { const item = productDocSchema.parse(raw); return { externalId: item.doc_id, title: item.title, body: item.body, customerExternalId: null, productModule: item.product_module ?? null, issueCategory: null, priority: null, rating: null, occurredAt: item.updated_at, restricted: item.restricted ?? false }; })()
      : sourceType === 'release_note'
        ? (() => { const item = releaseNoteSchema.parse(raw); return { externalId: item.release_id, title: item.version, body: item.body, customerExternalId: null, productModule: item.product_module ?? null, issueCategory: null, priority: null, rating: null, occurredAt: item.released_at, restricted: false }; })()
        : (() => { const item = decisionRecordSchema.parse(raw); return { externalId: item.decision_id, title: item.title, body: item.body, customerExternalId: null, productModule: null, issueCategory: null, priority: null, rating: null, occurredAt: item.decided_at, restricted: item.restricted ?? false, decisionFeatureKey: item.feature_key ?? item.decision_id, decisionReason: item.reason ?? 'not recorded', decisionConstraints: item.constraints ?? [] }; })();
  const value = { sourceType, ...normalized };
  return { ...value, raw, contentHash: createHash('sha256').update(stableJson(value)).digest('hex') };
}

export function parseSourceFile(file: Buffer, fileName: string, sourceType: SourceType): unknown[] {
  if (fileName.toLowerCase().endsWith('.json')) {
    const parsed: unknown = JSON.parse(file.toString('utf8'));
    return Array.isArray(parsed) ? parsed : [parsed];
  }
  if (sourceType === 'product_doc' || sourceType === 'release_note' || sourceType === 'decision_record') return [parseMarkdown(file.toString('utf8'), sourceType)];
  return parseCsv(file.toString('utf8'));
}

function parseMarkdown(input: string, sourceType: Exclude<SourceType, 'support_ticket' | 'feedback'>): Record<string, unknown> {
  const match = input.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/);
  const metadata: Record<string, string> = {};
  for (const line of (match?.[1] ?? '').split(/\r?\n/)) { const separator = line.indexOf(':'); if (separator > 0) metadata[line.slice(0, separator).trim()] = line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, ''); }
  const body = match?.[2] ?? input;
  const prefix = sourceType === 'product_doc' ? 'doc' : sourceType === 'release_note' ? 'release' : 'decision';
  const idKey = sourceType === 'product_doc' ? 'doc_id' : sourceType === 'release_note' ? 'release_id' : 'decision_id';
  const result: Record<string, unknown> = { ...metadata, [idKey]: metadata[idKey] ?? metadata.id ?? `${prefix}-${createHash('sha256').update(input).digest('hex').slice(0, 12)}`, body };
  if (sourceType === 'product_doc') Object.assign(result, { updated_at: metadata.updated_at ?? new Date(0).toISOString(), title: metadata.title ?? prefix });
  if (sourceType === 'release_note') Object.assign(result, { released_at: metadata.released_at ?? new Date(0).toISOString(), version: metadata.version ?? metadata.title ?? prefix });
  if (sourceType === 'decision_record') Object.assign(result, { decided_at: metadata.decided_at ?? new Date(0).toISOString(), title: metadata.title ?? prefix, status: metadata.status ?? 'planned' });
  return result;
}

export type Chunk = { ordinal: number; headingPath: string; content: string; tokenCount: number; identifiers: string[] };
const identifierPattern = /\b[A-Z]{2,}(?:[_-][A-Z0-9]+)+\b/g;
export function tokenize(text: string): string[] { return text.trim() ? text.trim().split(/\s+/) : []; }
export function chunkDocument(document: Pick<NormalizedDocument, 'sourceType' | 'title' | 'body'>, maxTokens = 400, overlap = 50): Chunk[] {
  const sections = document.sourceType === 'support_ticket' || document.sourceType === 'feedback' ? [{ headingPath: '', text: `${document.title}\n${document.body}` }] : splitSections(document.body);
  const result: Chunk[] = [];
  for (const section of sections) { const words = tokenize(section.text); for (let start = 0; start < words.length;) { const end = Math.min(start + maxTokens, words.length); const content = words.slice(start, end).join(' '); result.push({ ordinal: result.length, headingPath: section.headingPath, content, tokenCount: end - start, identifiers: [...new Set(content.match(identifierPattern) ?? [])] }); if (end === words.length) break; start = Math.max(start + 1, end - overlap); } }
  return result;
}
function splitSections(body: string): { headingPath: string; text: string }[] {
  const sections: { headingPath: string; text: string }[] = []; let heading = ''; let paragraph: string[] = [];
  const flush = () => { if (paragraph.length) { sections.push({ headingPath: heading, text: paragraph.join(' ') }); paragraph = []; } };
  for (const line of body.split(/\r?\n/)) { const match = line.match(/^#{1,6}\s+(.+)/); if (match?.[1]) { flush(); heading = match[1].trim(); } else if (line.trim()) paragraph.push(line.trim()); else flush(); }
  flush(); return sections.length ? sections : [{ headingPath: '', text: body }];
}

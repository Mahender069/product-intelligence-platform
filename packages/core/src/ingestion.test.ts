import { describe, expect, it } from 'vitest';
import { chunkDocument, normalizeSource, normalizeSupportTicket, parseSourceFile, parseSupportTicketFile } from './ingestion.js';

describe('support ticket ingestion', () => {
  it('parses 1,000 CSV rows and produces stable deduplication hashes', () => {
    const rows = ['ticket_id,subject,message,created_at'];
    for (let index = 0; index < 1000; index += 1)
      rows.push(
        `TKT-${index},Subject ${index},Message ${index},2026-11-15T00:00:00Z`,
      );
    const parsed = parseSupportTicketFile(
      Buffer.from(rows.join('\n')),
      'tickets.csv',
    );
    expect(parsed).toHaveLength(1000);
    const first = normalizeSupportTicket(parsed[0]);
    const repeated = normalizeSupportTicket(parsed[0]);
    expect(first.externalId).toBe('TKT-0');
    expect(first.contentHash).toBe(repeated.contentHash);
  });

  it('keeps a malformed row local to that row', () => {
    const parsed = parseSupportTicketFile(
      Buffer.from(
        'ticket_id,subject,message,created_at\nTKT-1,ok,good,2026-11-15\nTKT-2,,bad,invalid',
      ),
      'tickets.csv',
    );
    expect(() => normalizeSupportTicket(parsed[0])).not.toThrow();
    expect(() => normalizeSupportTicket(parsed[1])).toThrow();
  });
});

describe('phase 3 connectors and chunking', () => {
  it('parses every connector and keeps chunks at the model limit', () => {
    const cases = [
      ['feedback', 'feedback_id,kind,text,created_at\nFB-1,review,Alert overload,2026-11-15'],
      ['support_ticket', 'ticket_id,subject,message,created_at\nTKT-1,Subject,ERR_NOTIFICATION_402,2026-11-15'],
    ] as const;
    for (const [source, text] of cases) expect(parseSourceFile(Buffer.from(text), `${source}.csv`, source)).toHaveLength(1);
    const raw = parseSourceFile(Buffer.from('---\ndoc_id: DOC-1\ntitle: Guide\nupdated_at: 2026-11-15\n---\n# Heading\n\n' + 'word '.repeat(900)), 'guide.md', 'product_doc')[0];
    const document = normalizeSource('product_doc', raw);
    const chunks = chunkDocument(document);
    expect(chunks.length).toBeGreaterThan(1);
    expect(Math.max(...chunks.map((chunk) => chunk.tokenCount))).toBeLessThanOrEqual(400);
    expect(chunkDocument(normalizeSource('support_ticket', { ticket_id: 'TKT-2', subject: 's', message: 'ERR_NOTIFICATION_402', created_at: '2026-11-15' }))[0]?.identifiers).toEqual(['ERR_NOTIFICATION_402']);
  });
});

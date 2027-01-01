import { PrismaClient } from '../packages/db/node_modules/@prisma/client/index.js';
import { loadEnvironment } from '../packages/shared/dist/index.js';

loadEnvironment();
const db = new PrismaClient();
const base = (process.env.EMBEDDING_BASE_URL ?? 'http://localhost:11434').replace(/\/$/, '');
const model = process.env.EMBEDDING_MODEL ?? 'nomic-embed-text';
const batchSize = 32;

try {
  const chunks = await db.chunk.findMany({ select: { id: true, content: true }, orderBy: { id: 'asc' } });
  for (let offset = 0; offset < chunks.length; offset += batchSize) {
    const batch = chunks.slice(offset, offset + batchSize);
    const response = await fetch(`${base}/api/embed`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input: batch.map((chunk) => chunk.content), truncate: true }) });
    if (!response.ok) throw new Error(`Embedding request failed: HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.embeddings) || payload.embeddings.length !== batch.length || payload.embeddings.some((vector) => vector.length !== 768)) throw new Error('Embedding model did not return 768-dimensional vectors');
    await db.$transaction(batch.map((chunk, index) => db.$executeRaw`UPDATE chunks SET embedding = ${JSON.stringify(payload.embeddings[index])}::vector, embedding_model = ${model} WHERE id = ${chunk.id}::uuid`));
    console.log(`re-embedded ${Math.min(offset + batch.length, chunks.length)}/${chunks.length}`);
  }
} finally {
  await db.$disconnect();
}

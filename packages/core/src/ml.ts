export type MlClient = {
  embed(texts: string[], kind: 'query' | 'passage'): Promise<{ vectors: number[][]; model: string }>;
  tokenize(texts: string[]): Promise<number[]>;
  rerank(query: string, passages: string[]): Promise<number[]>;
  pdfText(file: Buffer, fileName: string): Promise<string[]>;
};

export function createHttpMlClient(baseUrl: string): MlClient {
  const base = baseUrl.replace(/\/$/, '');
  return {
    async embed(texts, kind) {
      const response = await postJson(`${base}/embed`, { texts, kind });
      return response as { vectors: number[][]; model: string };
    },
    async tokenize(texts) {
      const response = await postJson(`${base}/tokenize`, { texts });
      return (response as { counts: number[] }).counts;
    },
    async rerank(query, passages) {
      const response = await postJson(`${base}/rerank`, { query, passages });
      return (response as { scores: number[] }).scores;
    },
    async pdfText(file, fileName) {
      const form = new FormData();
      form.append('file', new Blob([file]), fileName);
      const response = await fetch(`${base}/pdf/text`, { method: 'POST', body: form });
      if (!response.ok) throw new Error(`ML PDF extraction failed: HTTP ${response.status}`);
      return ((await response.json()) as { pages: string[] }).pages;
    },
  };
}

export function createOllamaEmbeddingMlClient(mlBaseUrl: string, embeddingBaseUrl: string, model: string): MlClient {
  const auxiliary = createHttpMlClient(mlBaseUrl);
  const base = embeddingBaseUrl.replace(/\/$/, '');
  return {
    ...auxiliary,
    async embed(texts) {
      const response = await fetch(`${base}/api/embed`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input: texts, truncate: true }) });
      if (!response.ok) throw new Error(`Ollama embedding request failed: HTTP ${response.status}`);
      const payload = await response.json() as { embeddings?: number[][] };
      if (!payload.embeddings || payload.embeddings.length !== texts.length) throw new Error('Ollama returned an invalid embedding batch');
      return { vectors: payload.embeddings, model };
    },
  };
}

export function createDeterministicMlClient(): MlClient {
  return {
    async embed(texts) { return { vectors: texts.map(deterministicEmbedding), model: 'deterministic-768' }; },
    async tokenize(texts) { return texts.map((text) => text.trim() ? text.trim().split(/\s+/).length : 0); },
    async rerank(query, passages) {
      const terms = new Set(query.toLowerCase().split(/\W+/).filter(Boolean));
      return passages.map((passage) => { const words = new Set(passage.toLowerCase().split(/\W+/).filter(Boolean)); return [...terms].filter((term) => words.has(term)).length / Math.max(terms.size, 1); });
    },
    async pdfText(file) { return [file.toString('latin1').replace(/[^\x20-\x7e\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()]; },
  };
}

async function postJson(url: string, body: unknown): Promise<unknown> {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`ML request failed: HTTP ${response.status}`);
  return response.json();
}

function deterministicEmbedding(text: string): number[] {
  const vector = Array.from({ length: 768 }, () => 0);
  for (let index = 0; index < text.length; index += 1) { const slot = text.charCodeAt(index) % vector.length; vector[slot] = (vector[slot] ?? 0) + 1; }
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => Number((value / magnitude).toFixed(8)));
}

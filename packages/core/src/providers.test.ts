import { describe, expect, it, vi } from 'vitest';
import { createConfiguredLlmClient, createOllamaEmbeddingMlClient } from './index.js';

describe('model provider adapters', () => {
  it('uses native Ollama chat JSON mode for qwen', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'qwen3:4b', message: { content: '{"ok":true}' }, prompt_eval_count: 3, eval_count: 2 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await createConfiguredLlmClient({ LLM_PROVIDER: 'ollama', LLM_BASE_URL: 'http://ollama:11434/v1', LLM_MODEL: 'qwen3:4b' }).answer('return JSON');
    expect(result.answer).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith('http://ollama:11434/api/chat', expect.objectContaining({ method: 'POST' }));
    vi.unstubAllGlobals();
  });

  it('requires credentials for hosted providers', () => {
    expect(() => createConfiguredLlmClient({ LLM_PROVIDER: 'gemini' })).toThrow('LLM_API_KEY');
    expect(() => createConfiguredLlmClient({ LLM_PROVIDER: 'grok' })).toThrow('LLM_API_KEY');
  });

  it('uses Ollama embeddings while keeping auxiliary ML endpoints on the ML service', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ embeddings: [[0.1, 0.2]] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await createOllamaEmbeddingMlClient('http://ml:8000', 'http://ollama:11434', 'nomic-embed-text').embed(['semantic text'], 'passage');
    expect(result).toEqual({ vectors: [[0.1, 0.2]], model: 'nomic-embed-text' });
    expect(fetchMock).toHaveBeenCalledWith('http://ollama:11434/api/embed', expect.objectContaining({ method: 'POST' }));
    vi.unstubAllGlobals();
  });

  it('streams Ollama response tokens before the final JSON is complete', async () => {
    const chunks = [
      JSON.stringify({ message: { content: '{"insufficient":false,' } }),
      JSON.stringify({ message: { content: '"blocks":[]}' }, done: true }),
    ].join('\n') + '\n';
    const fetchMock = vi.fn().mockResolvedValue(new Response(chunks, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const tokens: string[] = [];
    for await (const token of createConfiguredLlmClient({ LLM_PROVIDER: 'ollama', LLM_MODEL: 'qwen3:4b' }).stream?.('return JSON') ?? []) tokens.push(token);
    expect(tokens.join('')).toBe('{"insufficient":false,"blocks":[]}');
    vi.unstubAllGlobals();
  });
});

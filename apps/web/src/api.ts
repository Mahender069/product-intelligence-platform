export type Workspace = { workspaceId: string; name: string; role?: string };
export type AuthSession = { user: { id?: string; email: string }; memberships: Workspace[] };
export type Job = { id: string; status: string; totalItems?: number; processedItems?: number; failedItems?: number };
export type Evidence = { ref: string; documentId: string; sourceType: string; externalId: string; title: string; occurredAt: string | null; snippet: string };
export type QueryResult = { ref: string; columns: string[]; rows: unknown[][] };
export type QueryResponse = { runId: string; route: string; status: string; degraded: string[]; blocks: Array<{ type: string; text: string; citations: string[] }>; evidence: Evidence[]; results: QueryResult[]; appliedFilters: Record<string, unknown> };
export type EmbeddingPreview = { model: string; dimensions: number; items: Array<{ text: string; vector: number[]; norm: number }>; similarities: number[][] };

const base = import.meta.env.VITE_API_BASE ?? '/api/v1';

async function api<T>(path: string, init: Parameters<typeof fetch>[1] = {}): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...(init.body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(init.method && init.method !== 'GET' ? { 'X-Requested-With': 'web' } : {}), ...init.headers },
    credentials: 'include',
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const client = {
  login: (email: string, password: string) => api<AuthSession>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (email: string, password: string) => api<AuthSession>('/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => api<void>('/auth/logout', { method: 'POST' }),
  createWorkspace: (name: string) => api<{ workspace: { id: string; name: string } }>('/workspaces', { method: 'POST', body: JSON.stringify({ name }) }),
  me: () => api<AuthSession>('/auth/me'),
  importSource: (workspaceId: string, sourceType: string, file: File) => {
    const form = new FormData(); form.append('file', file);
    return api<{ jobId: string }>(`/sources/${sourceType}/imports`, { method: 'POST', body: form, headers: { 'X-Workspace-Id': workspaceId } });
  },
  job: (workspaceId: string, jobId: string) => api<Job>(`/jobs/${jobId}`, { headers: { 'X-Workspace-Id': workspaceId } }),
  query: (workspaceId: string, question: string) => api<QueryResponse>('/query', { method: 'POST', body: JSON.stringify({ question }), headers: { 'X-Workspace-Id': workspaceId } }),
  queryStream: async (workspaceId: string, question: string, onToken: (token: string) => void): Promise<QueryResponse> => {
    const response = await fetch(`${base}/query`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Requested-With': 'web', 'X-Workspace-Id': workspaceId, Accept: 'text/event-stream' }, credentials: 'include', body: JSON.stringify({ question }) });
    if (!response.ok || !response.body) throw new Error(`Request failed (${response.status})`);
    if (response.headers.get('content-type')?.includes('application/json')) return response.json() as Promise<QueryResponse>;
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let result: QueryResponse | undefined;
    while (true) {
      const next = await reader.read(); buffer += decoder.decode(next.value, { stream: !next.done });
      const events = buffer.split('\n\n'); buffer = events.pop() ?? '';
      for (const event of events) {
        const data = event.split('\n').find((line) => line.startsWith('data:'))?.slice(5).trim(); if (!data) continue;
        const type = event.split('\n').find((line) => line.startsWith('event:'))?.slice(6).trim();
        if (type === 'token') onToken(JSON.parse(data) as string);
        if (type === 'done') result = JSON.parse(data) as QueryResponse;
      }
      if (next.done) break;
    }
    if (!result) throw new Error('Streaming query ended without a final response');
    return result;
  },
  trace: (workspaceId: string, runId: string) => api<Record<string, unknown>>(`/query-runs/${runId}`, { headers: { 'X-Workspace-Id': workspaceId } }),
  embeddings: (workspaceId: string, texts: string[]) => api<EmbeddingPreview>('/embeddings', { method: 'POST', body: JSON.stringify({ texts }), headers: { 'X-Workspace-Id': workspaceId } }),
};

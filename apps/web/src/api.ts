export type Workspace = { workspaceId: string; name: string; role?: string };
export type Job = { id: string; status: string; totalItems?: number; processedItems?: number; failedItems?: number };
export type Evidence = { ref: string; documentId: string; sourceType: string; externalId: string; title: string; occurredAt: string | null; snippet: string };
export type QueryResult = { ref: string; columns: string[]; rows: unknown[][] };
export type QueryResponse = { runId: string; route: string; status: string; degraded: string[]; blocks: Array<{ type: string; text: string; citations: string[] }>; evidence: Evidence[]; results: QueryResult[]; appliedFilters: Record<string, unknown> };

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
  return response.json() as Promise<T>;
}

export const client = {
  login: (email: string, password: string) => api<{ user: { email: string }; memberships: Workspace[] }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => api<{ user: { email: string }; memberships: Workspace[] }>('/auth/me'),
  importSource: (workspaceId: string, sourceType: string, file: File) => {
    const form = new FormData(); form.append('file', file);
    return api<{ jobId: string }>(`/sources/${sourceType}/imports`, { method: 'POST', body: form, headers: { 'X-Workspace-Id': workspaceId } });
  },
  job: (workspaceId: string, jobId: string) => api<Job>(`/jobs/${jobId}`, { headers: { 'X-Workspace-Id': workspaceId } }),
  query: (workspaceId: string, question: string) => api<QueryResponse>('/query', { method: 'POST', body: JSON.stringify({ question }), headers: { 'X-Workspace-Id': workspaceId } }),
  trace: (workspaceId: string, runId: string) => api<Record<string, unknown>>(`/query-runs/${runId}`, { headers: { 'X-Workspace-Id': workspaceId } }),
};

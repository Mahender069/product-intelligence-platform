import { useEffect, useMemo, useState } from 'react';
import { client, type AuthSession, type EmbeddingPreview, type Evidence, type Job, type QueryResponse, type QueryResult, type Workspace } from './api.js';

type Source = { kind: 'evidence'; item: Evidence } | { kind: 'result'; item: QueryResult };

export function App() {
  const [user, setUser] = useState<{ email: string } | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [query, setQuery] = useState<QueryResponse | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [trace, setTrace] = useState<Record<string, unknown> | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [appError, setAppError] = useState('');

  useEffect(() => { client.me().then((value) => { setUser(value.user); setWorkspaces(value.memberships); setWorkspaceId(value.memberships[0]?.workspaceId ?? ''); }).catch(() => undefined).finally(() => setAuthLoading(false)); }, []);

  const applySession = (value: AuthSession) => { setUser(value.user); setWorkspaces(value.memberships); setWorkspaceId(value.memberships[0]?.workspaceId ?? ''); };
  if (authLoading) return <StatePanel label="Loading your workspace…" testId="loading-state" />;
  if (!user) return <AuthScreen onSuccess={applySession} />;
  if (!workspaces.length) return <WorkspaceSetup onSuccess={applySession} />;
  const workspace = workspaces.find((item) => item.workspaceId === workspaceId);
  return <div className="app-shell">
    <header className="topbar"><div className="brand"><span className="brand-mark">P</span><div><strong>ProjectFlow</strong><span>product intelligence</span></div></div><div className="user-actions"><span className="user-pill">{user.email}</span><button className="text-button" onClick={async () => { try { await client.logout(); } finally { setUser(null); setWorkspaces([]); setWorkspaceId(''); setQuery(null); setSource(null); setTrace(null); } }}>Sign out</button></div></header>
    <main className="layout">
    <aside className="sidebar"><p className="eyebrow">Workspace</p><select aria-label="Workspace" value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)}>{workspaces.map((item) => <option key={item.workspaceId} value={item.workspaceId}>{item.name}</option>)}</select><nav><a className="active" href="#ask">Ask intelligence</a><a href="#import">Import sources</a><a href="#embeddings">Embeddings lab</a><a href="#trace">Query traces</a></nav><div className="sidebar-foot"><span className="status-dot" /> Evidence-backed answers</div></aside>
      <section className="content"><div className="page-heading"><div><p className="eyebrow">{workspace?.name ?? 'Workspace'}</p><h1>Ask the product</h1><p className="lede">Turn customer signals into a clear, cited answer.</p></div><ImportPanel workspaceId={workspaceId} onError={setAppError} /></div>
        {appError && <div className="alert error" role="alert">{appError}</div>}
        <AskPanel workspaceId={workspaceId} value={query} onAnswer={(value) => { setQuery(value); setSource(null); setTrace(null); setAppError(''); }} onError={setAppError} />
        <EmbeddingExplorer workspaceId={workspaceId} onError={setAppError} />
        {!query && <div className="empty-state" data-testid="empty-state"><div className="empty-icon">✦</div><h2>Your research copilot is ready</h2><p>Ask why a problem happens, how often it appears, or what customers are requesting.</p><div className="suggestions"><button onClick={() => document.querySelector<HTMLInputElement>('#question')?.setAttribute('value', 'Why are customers unhappy with notifications?')}>Try a question</button><span>or import a source above</span></div></div>}
        {query && <AnswerView query={query} source={source} onSource={setSource} trace={trace} traceLoading={traceLoading} onTrace={async () => { setTraceLoading(true); try { setTrace(await client.trace(workspaceId, query.runId)); } catch (error) { setAppError(error instanceof Error ? error.message : 'Could not load trace'); } finally { setTraceLoading(false); } }} />}
      </section>
    </main>
  </div>;
}

function AuthScreen({ onSuccess }: { onSuccess: (value: AuthSession) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  function switchMode(next: 'login' | 'register') { setMode(next); setError(''); }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (mode === 'register' && password !== confirmPassword) { setError('Passwords do not match.'); return; }
    setLoading(true);
    try {
      if (mode === 'login') {
        onSuccess(await client.login(email.trim(), password));
        return;
      }
      await client.register(email.trim(), password);
      await client.createWorkspace(workspaceName.trim());
      onSuccess(await client.me());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : mode === 'login' ? 'Login failed' : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }
  return <main className="auth-page"><form className="auth-card" onSubmit={submit}><span className="brand-mark large">P</span><p className="eyebrow">PROJECTFLOW INTELLIGENCE</p><h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1><p className="lede">{mode === 'login' ? 'Sign in to explore your customer evidence.' : 'Start a workspace for your customer evidence.'}</p>{error && <div className="alert error" role="alert">{error}</div>}<label>Email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label><label>Password<input required type="password" minLength={12} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} /></label>{mode === 'register' && <><label>Confirm password<input required type="password" minLength={12} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label><label>Workspace name<input required type="text" maxLength={120} placeholder="ProjectFlow Demo" value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} /></label></>}<button className="primary wide" disabled={loading}>{loading ? (mode === 'login' ? 'Signing in…' : 'Creating account…') : (mode === 'login' ? 'Sign in' : 'Create account')}</button><p className="auth-switch">{mode === 'login' ? 'New to ProjectFlow?' : 'Already have an account?'} <button type="button" className="text-button" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></p></form></main>;
}

function WorkspaceSetup({ onSuccess }: { onSuccess: (value: AuthSession) => void }) {
  const [workspaceName, setWorkspaceName] = useState('ProjectFlow Demo');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await client.createWorkspace(workspaceName.trim());
      onSuccess(await client.me());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create workspace');
    } finally {
      setLoading(false);
    }
  }
  return <main className="auth-page"><form className="auth-card" onSubmit={submit}><span className="brand-mark large">P</span><p className="eyebrow">PROJECTFLOW INTELLIGENCE</p><h1>Create your workspace</h1><p className="lede">Name the workspace that will hold your product evidence.</p>{error && <div className="alert error" role="alert">{error}</div>}<label>Workspace name<input required type="text" maxLength={120} value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} /></label><button className="primary wide" disabled={loading}>{loading ? 'Creating workspace…' : 'Create workspace'}</button></form></main>;
}

function ImportPanel({ workspaceId, onError }: { workspaceId: string; onError: (value: string) => void }) {
  const [sourceType, setSourceType] = useState('support_ticket'); const [file, setFile] = useState<File | null>(null); const [job, setJob] = useState<Job | null>(null); const [loading, setLoading] = useState(false);
  useEffect(() => { if (!job || ['completed', 'completed_with_errors', 'failed'].includes(job.status)) return; const timer = window.setTimeout(() => { client.job(workspaceId, job.id).then(setJob).catch((error) => onError(error instanceof Error ? error.message : 'Could not read import progress')); }, 700); return () => window.clearTimeout(timer); }, [job, workspaceId, onError]);
  async function upload() { if (!file) return; setLoading(true); onError(''); try { const result = await client.importSource(workspaceId, sourceType, file); setJob({ id: result.jobId, status: 'queued', totalItems: 0, processedItems: 0 }); } catch (error) { onError(error instanceof Error ? error.message : 'Import failed'); } finally { setLoading(false); } }
  const progress = job?.totalItems ? Math.round(((job.processedItems ?? 0) / job.totalItems) * 100) : job ? 8 : 0;
  return <section className="import-card" id="import"><div className="card-title"><div><p className="eyebrow">Bring in evidence</p><h2>Import a source</h2></div><span className="soft-badge">CSV or PDF</span></div><div className="import-controls"><select aria-label="Source type" value={sourceType} onChange={(event) => setSourceType(event.target.value)}><option value="support_ticket">Support tickets</option><option value="feedback">Feedback</option><option value="product_doc">Product docs</option><option value="release_note">Release notes</option></select><label className="file-picker"><input type="file" accept=".csv,.pdf,.md,.txt" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />{file ? file.name : 'Choose file'}</label><button className="secondary" disabled={!file || loading} onClick={upload}>{loading ? 'Uploading…' : 'Import'}</button></div>{job && <div className="progress-wrap" aria-live="polite"><div className="progress-label"><span>Import {job.status.replaceAll('_', ' ')}</span><span>{progress}%</span></div><div className="progress-track"><div className="progress-bar" style={{ width: `${progress}%` }} /></div>{job.failedItems ? <small>{job.failedItems} rows need attention</small> : null}</div>}</section>;
}

function AskPanel({ workspaceId, value, onAnswer, onError }: { workspaceId: string; value: QueryResponse | null; onAnswer: (value: QueryResponse) => void; onError: (value: string) => void }) {
  const [question, setQuestion] = useState(''); const [loading, setLoading] = useState(false); const [streaming, setStreaming] = useState('');
  async function ask(event: React.FormEvent) { event.preventDefault(); if (!question.trim()) return; setLoading(true); setStreaming(''); onError(''); try { onAnswer(await client.queryStream(workspaceId, question.trim(), (token) => setStreaming((current) => current + token))); } catch (error) { onError(error instanceof Error ? error.message : 'Could not answer question'); } finally { setLoading(false); } }
  return <form className="ask-card" id="ask" onSubmit={ask}><div className="ask-label"><span className="sparkle">✦</span><span>Ask your evidence</span><span className="shortcut">⌘ K</span></div><div className="ask-input-row"><input id="question" aria-label="Question" placeholder="Why are customers unhappy with notifications?" value={question} onChange={(event) => setQuestion(event.target.value)} /><button className="primary" disabled={loading}>{loading ? 'Thinking…' : 'Ask'}</button></div>{loading && <div className="loading-line" data-testid="query-loading"><span className="spinner" />Streaming cited answer…</div>}{loading && streaming && <pre className="stream-preview" data-testid="stream-preview">{streaming}</pre>}{value && <small className="last-run">Last answer: {value.status.replaceAll('_', ' ')} · {value.route} route</small>}</form>;
}

function AnswerView({ query, source, onSource, trace, traceLoading, onTrace }: { query: QueryResponse; source: Source | null; onSource: (value: Source | null) => void; trace: Record<string, unknown> | null; traceLoading: boolean; onTrace: () => void }) {
  const sources = useMemo(() => {
    const entries: Array<[string, Source]> = [
      ...query.evidence.map((item): [string, Source] => [item.ref, { kind: 'evidence', item }]),
      ...query.results.map((item): [string, Source] => [item.ref, { kind: 'result', item }]),
    ];
    return new Map<string, Source>(entries);
  }, [query]);
  return <section className="answer-layout"><article className="answer-card"><div className="answer-meta"><span className="route-badge">{query.route} route</span><span className={`status-badge ${query.status}`}>{query.status.replaceAll('_', ' ')}</span>{query.degraded.map((item) => <span className="degraded-badge" key={item}>degraded: {item}</span>)}</div>{query.blocks.length ? query.blocks.map((block, index) => <div className={`answer-block ${block.type}`} key={`${block.type}-${index}`}><p className="eyebrow">{block.type}</p><p>{block.text} {block.citations.map((citation) => sources.has(citation) ? <button className="citation" key={citation} onClick={() => onSource(sources.get(citation)!)}>{citation}</button> : null)}</p></div>) : <div className="empty-answer"><h2>Evidence only</h2><p>The answer service is unavailable. Review the retrieved evidence below.</p></div>}{query.results.map((result) => <ResultChart key={result.ref} result={result} onOpen={() => onSource({ kind: 'result', item: result })} />)}<div className="answer-actions"><button className="text-button" onClick={onTrace}>{traceLoading ? 'Loading trace…' : 'View query trace'}</button></div>{trace && <pre className="trace" id="trace">{JSON.stringify(trace, null, 2)}</pre>}</article><aside className={`source-drawer ${source ? 'open' : ''}`} aria-label="Source drawer">{source ? <SourceDetail source={source} onClose={() => onSource(null)} /> : <div className="drawer-empty"><span className="drawer-icon">↗</span><h3>Source drawer</h3><p>Open a citation to inspect its original evidence.</p></div>}</aside></section>;
}

function SourceDetail({ source, onClose }: { source: Source; onClose: () => void }) { return <div className="source-detail"><button className="close-button" aria-label="Close source drawer" onClick={onClose}>×</button>{source.kind === 'evidence' ? <><p className="eyebrow">{source.item.ref} · {source.item.sourceType.replaceAll('_', ' ')}</p><h3>{source.item.title}</h3><p className="source-id">{source.item.externalId}</p><p className="source-snippet">{source.item.snippet}</p><dl><dt>Occurred</dt><dd>{source.item.occurredAt ? new Date(source.item.occurredAt).toLocaleDateString() : 'Not recorded'}</dd><dt>Document</dt><dd>{source.item.documentId}</dd></dl></> : <><p className="eyebrow">{source.item.ref} · query result</p><h3>Analytics result</h3><table><thead><tr>{source.item.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{source.item.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{String(cell ?? '—')}</td>)}</tr>)}</tbody></table></>}</div>; }

function ResultChart({ result, onOpen }: { result: QueryResult; onOpen: () => void }) { const values = result.rows.map((row) => Number(row.at(-1))).filter((value) => Number.isFinite(value)); const max = Math.max(...values, 1); return <div className="chart-card"><div className="card-title"><div><p className="eyebrow">{result.ref} · analytics</p><h3>Result overview</h3></div><button className="text-button" onClick={onOpen}>Open table</button></div>{result.rows.slice(0, 8).map((row, index) => <div className="bar-row" key={index}><span>{String(row[0] ?? `Row ${index + 1}`)}</span><div className="bar-track"><div className="bar" style={{ width: `${Math.max(4, (Number(row.at(-1)) / max) * 100)}%` }} /></div><strong>{String(row.at(-1) ?? '—')}</strong></div>)}</div>; }

const SAMPLE_EMBEDDING_TEXTS = [
  'Notification delivery failure blocks alerts for enterprise customers.',
  'Customers report too many alerts and request custom notification rules.',
  'Bulk export was postponed because queue capacity is constrained.',
];

function EmbeddingExplorer({ workspaceId, onError }: { workspaceId: string; onError: (value: string) => void }) {
  const [text, setText] = useState(SAMPLE_EMBEDDING_TEXTS.join('\n'));
  const [result, setResult] = useState<EmbeddingPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const texts = text.split('\n').map((line) => line.trim()).filter(Boolean);
  async function generate(event: React.FormEvent) {
    event.preventDefault();
    if (!texts.length) { onError('Add at least one line of text to embed.'); return; }
    if (texts.length > 16) { onError('Enter at most 16 lines at a time.'); return; }
    setLoading(true);
    onError('');
    try { setResult(await client.embeddings(workspaceId, texts)); }
    catch (error) { onError(error instanceof Error ? error.message : 'Could not generate embeddings'); }
    finally { setLoading(false); }
  }
  return <section className="embedding-card" id="embeddings">
    <div className="card-title"><div><p className="eyebrow">Inspect the model</p><h2>Embeddings lab</h2></div><span className="soft-badge">text → {result?.dimensions ?? 768}d vector</span></div>
    <p className="embedding-intro">Enter one phrase per line, generate embeddings with the configured provider, then inspect the raw vector values and cosine similarity between every pair. Sample texts are prefilled so you can try it immediately.</p>
    <form className="embedding-form" onSubmit={generate}>
      <label htmlFor="embedding-text">Texts to embed</label>
      <textarea id="embedding-text" rows={4} style={{ resize: 'vertical' }} value={text} onChange={(event) => { setText(event.target.value); setResult(null); }} />
      <div className="embedding-actions">
        <small>{texts.length} of 16 texts · one per line</small>
        <div className="embedding-buttons">
          <button type="button" className="text-button" onClick={() => { setText(SAMPLE_EMBEDDING_TEXTS.join('\n')); setResult(null); }}>Reset samples</button>
          <button className="primary" disabled={loading || !texts.length}>{loading ? 'Embedding…' : 'Generate embeddings'}</button>
        </div>
      </div>
    </form>
    {result && <div className="embedding-result" data-testid="embedding-result">
      <div className="embedding-meta"><div><strong>{result.model}</strong><span>{result.dimensions} dimensions · {result.items.length} texts</span></div><small>Raw vectors from the configured embedding provider</small></div>
      <div className="embedding-grid">{result.items.map((item, index) => {
        const preview = item.vector.slice(0, 24);
        const maxAbs = Math.max(...preview.map((value) => Math.abs(value)), 0.0001);
        return <article className="embedding-item" key={`${index}-${item.text}`}>
          <div className="embedding-item-head"><span className="embedding-index">#{index + 1}</span><p>{item.text}</p></div>
          <div className="vector-bars" aria-label={`First ${preview.length} values of embedding ${index + 1}`}>{preview.map((value, valueIndex) => <span key={valueIndex} title={`dimension ${valueIndex}: ${value}`} style={{ height: `${Math.max(4, (Math.abs(value) / maxAbs) * 100)}%`, background: value >= 0 ? '#5b5ce6' : '#ef7b7b' }} />)}</div>
          <div className="embedding-stats"><span>L2 norm: {item.norm}</span><span>first {preview.length} of {result.dimensions} dimensions</span></div>
          <details><summary>View full vector</summary><code className="vector-raw">[{item.vector.map((value) => value.toFixed(4)).join(', ')}]</code></details>
        </article>;
      })}</div>
      <div className="similarity-block"><h3>Cosine similarity</h3><p>1 means identical direction, 0 means unrelated, negative means opposite. Rows and columns match the text numbers above.</p><div className="similarity-scroll"><table><thead><tr><th />{result.items.map((_, index) => <th key={index}>#{index + 1}</th>)}</tr></thead><tbody>{result.similarities.map((row, rowIndex) => <tr key={rowIndex}><th>#{rowIndex + 1}</th>{row.map((score, columnIndex) => <td key={columnIndex} style={{ background: score >= 0 ? `rgba(68, 196, 139, ${Math.max(0.08, score) * 0.55})` : `rgba(239, 123, 123, ${Math.max(0.08, -score) * 0.55})` }}>{score.toFixed(3)}</td>)}</tr>)}</tbody></table></div></div>
    </div>}
  </section>;
}

function StatePanel({ label, testId }: { label: string; testId: string }) { return <main className="auth-page"><div className="state-card" data-testid={testId}><span className="spinner" />{label}</div></main>; }

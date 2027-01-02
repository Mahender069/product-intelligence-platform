import { test, expect } from '@playwright/test';

test('login, import with progress, ask, and open a citation', async ({ page }) => {
  await page.route('**/api/v1/auth/me', async (route) => await route.fulfill({ status: 401, json: { error: { message: 'Login required' } } }));
  await page.route('**/api/v1/auth/login', async (route) => await route.fulfill({ json: { user: { email: 'pm@example.com' }, memberships: [{ workspaceId: 'workspace-1', name: 'ProjectFlow Demo' }] } }));
  await page.route('**/api/v1/sources/support_ticket/imports', async (route) => await route.fulfill({ status: 202, json: { jobId: 'job-1' } }));
  await page.route('**/api/v1/jobs/job-1', async (route) => await route.fulfill({ json: { id: 'job-1', status: 'completed', totalItems: 1, processedItems: 1, failedItems: 0 } }));
  await page.route('**/api/v1/query', async (route) => await route.fulfill({ json: { runId: 'run-1', route: 'rag', status: 'answered', degraded: [], blocks: [{ type: 'finding', text: 'Notification delivery is failing.', citations: ['S1'] }], evidence: [{ ref: 'S1', documentId: 'doc-1', sourceType: 'support_ticket', externalId: 'TKT-1', title: 'Notification failure', occurredAt: '2026-01-01T00:00:00.000Z', snippet: 'Delivery failed for enterprise customers.' }], results: [], appliedFilters: {} } }));
  await page.route('**/api/v1/query-runs/run-1', async (route) => await route.fulfill({ json: { status: 'answered', route: 'rag', plan: { route: 'rag' } } }));
  await page.goto('/');
  await page.getByLabel('Email').fill('pm@example.com');
  await page.getByLabel('Password').fill('a-password-for-tests');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Ask the product' })).toBeVisible();
  await page.setInputFiles('input[type=file]', { name: 'tickets.csv', mimeType: 'text/csv', buffer: Buffer.from('ticket_id,subject,message\nTKT-1,Failure,Delivery failed') });
  await page.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByText(/Import completed/)).toBeVisible();
  await page.getByLabel('Question').fill('Why are notifications failing?');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.getByText('Notification delivery is failing')).toBeVisible();
  await page.getByRole('button', { name: 'S1' }).click();
  await expect(page.getByRole('heading', { name: 'Notification failure' })).toBeVisible();
  await page.getByRole('button', { name: 'View query trace' }).click();
  await expect(page.locator('pre.trace')).toContainText('answered');
});

test('explores sample text embeddings and cosine similarity', async ({ page }) => {
  await page.route('**/api/v1/auth/me', async (route) => await route.fulfill({ json: { user: { email: 'pm@example.com' }, memberships: [{ workspaceId: 'workspace-1', name: 'ProjectFlow Demo', role: 'member' }] } }));
  await page.route('**/api/v1/embeddings', async (route) => {
    const body = route.request().postDataJSON() as { texts: string[] };
    await route.fulfill({ json: { model: 'fake-embed', dimensions: 3, items: body.texts.map((text, index) => ({ text, vector: index === 0 ? [1, 0, 0] : [0.5, 0.5, 0], norm: index === 0 ? 1 : 0.7071 })), similarities: body.texts.map((_, row) => body.texts.map((_, column) => row === column ? 1 : 0.7071)) } });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Embeddings lab' })).toBeVisible();
  await page.getByRole('button', { name: 'Generate embeddings' }).click();
  await expect(page.getByTestId('embedding-result')).toContainText('fake-embed');
  await expect(page.getByTestId('embedding-result')).toContainText('3 dimensions');
  await expect(page.getByTestId('embedding-result')).toContainText('Cosine similarity');
});

test('registers an account and creates its first workspace', async ({ page }) => {
  let registered = false;
  await page.route('**/api/v1/auth/me', async (route) => {
    if (!registered) return void await route.fulfill({ status: 401, json: { error: { message: 'Login required' } } });
    await route.fulfill({ json: { user: { email: 'new@example.com' }, memberships: [{ workspaceId: 'workspace-new', name: 'Acme Research', role: 'admin' }] } });
  });
  await page.route('**/api/v1/auth/register', async (route) => {
    registered = true;
    await route.fulfill({ status: 201, json: { user: { id: 'user-new', email: 'new@example.com' }, memberships: [] } });
  });
  await page.route('**/api/v1/workspaces', async (route) => {
    await route.fulfill({ status: 201, json: { workspace: { id: 'workspace-new', name: 'Acme Research' } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill('new@example.com');
  await page.getByLabel('Password', { exact: true }).fill('a-long-enough-password');
  await page.getByLabel('Confirm password').fill('a-long-enough-password');
  await page.getByLabel('Workspace name').fill('Acme Research');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Ask the product' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Acme Research' })).toBeAttached();
});

import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { signSession } from '@pip/core';
import { requireScope } from './auth.js';

describe('workspace scope', () => {
  it('does not let user A reach workspace B', async () => {
    const app = express();
    const token = await signSession(
      { userId: 'user-a' },
      'a-test-secret-that-is-long-enough',
    );
    const scoped = requireScope(
      'a-test-secret-that-is-long-enough',
      async (userId, workspaceId) =>
        userId === 'user-a' && workspaceId === 'workspace-a'
          ? { role: 'viewer' }
          : null,
    );
    app.get('/documents', scoped, (_request, response) =>
      response.json({ ok: true }),
    );

    const response = await request(app)
      .get('/documents')
      .set('Cookie', `pip_session=${token}`)
      .set('X-Workspace-Id', 'workspace-b');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});

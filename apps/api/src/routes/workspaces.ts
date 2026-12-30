import type { Router } from 'express';
import { roleSchema, workspaceSchema } from '@pip/shared';
import type { AuthRepository, WorkspaceRepository } from '@pip/db';
import { requireRole, requireScope, requireUser } from '../middleware/auth.js';

export function registerWorkspaceRoutes(
  router: Router,
  jwtSecret: string,
  auth: AuthRepository,
  workspaces: WorkspaceRepository,
): void {
  router.post(
    '/workspaces',
    requireUser(jwtSecret),
    async (request, response) => {
      const parsed = workspaceSchema.safeParse(request.body);
      if (!parsed.success)
        return void response.status(400).json({
          error: { code: 'INVALID_INPUT', message: 'Invalid workspace name' },
        });
      const workspace = await workspaces.create(
        parsed.data.name,
        request.userId as string,
      );
      response
        .status(201)
        .json({ workspace: { id: workspace.id, name: workspace.name } });
    },
  );

  const scoped = requireScope(jwtSecret, auth.findMembership);
  router.put(
    '/workspaces/current/members',
    scoped,
    requireRole('admin'),
    async (request, response) => {
      const userId =
        typeof request.body.userId === 'string' ? request.body.userId : '';
      const role = roleSchema.safeParse(request.body.role);
      if (!userId || !role.success)
        return void response.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message: 'userId and role are required',
          },
        });
      await workspaces.addOrUpdateMember(
        request.scope!.workspaceId,
        userId,
        role.data,
      );
      response.status(204).send();
    },
  );
}

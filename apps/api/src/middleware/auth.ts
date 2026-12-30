import type { NextFunction, Request, Response } from 'express';
import { parse } from 'cookie';
import { verifySession } from '@pip/core';
import type { Role } from '@pip/shared';

export type Scope = { userId: string; workspaceId: string; role: Role };
export type MembershipLookup = (
  userId: string,
  workspaceId: string,
) => Promise<{ role: Role } | null>;

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      scope?: Scope;
    }
  }
}

function sessionToken(request: Request): string | undefined {
  return parse(request.headers.cookie ?? '').pip_session;
}

export function requireUser(secret: string) {
  return async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = sessionToken(request);
      if (!token)
        return void response.status(401).json({
          error: { code: 'UNAUTHENTICATED', message: 'Login required' },
        });
      const claims = await verifySession(token, secret);
      request.userId = claims.userId;
      next();
    } catch {
      response.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Invalid session' },
      });
    }
  };
}

export function requireScope(secret: string, findMembership: MembershipLookup) {
  const user = requireUser(secret);
  return async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    await user(request, response, async () => {
      const workspaceId = request.header('X-Workspace-Id');
      if (!workspaceId || !request.userId)
        return void response.status(400).json({
          error: {
            code: 'WORKSPACE_REQUIRED',
            message: 'X-Workspace-Id is required',
          },
        });
      const membership = await findMembership(request.userId, workspaceId);
      if (!membership)
        return void response.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Not a workspace member' },
        });
      request.scope = {
        userId: request.userId,
        workspaceId,
        role: membership.role,
      };
      next();
    });
  };
}

export function requireRole(...roles: Role[]) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (!request.scope || !roles.includes(request.scope.role)) {
      response.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Insufficient workspace role' },
      });
      return;
    }
    next();
  };
}

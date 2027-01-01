import { serialize } from 'cookie';
import type { Router } from 'express';
import { hashPassword, signSession, verifyPassword } from '@pip/core';
import { loginSchema, registerSchema, type Logger } from '@pip/shared';
import type { AuthRepository } from '@pip/db';
import { requireUser } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rate-limit.js';

const sessionCookie = (token: string, secure: boolean): string =>
  serialize('pip_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });

export function registerAuthRoutes(
  router: Router,
  repository: AuthRepository,
  jwtSecret: string,
  secureCookie = false,
  logger?: Logger,
): void {
  const authLimit = rateLimit({ windowMs: 60_000, max: 10 });
  router.post('/auth/register', authLimit, async (request, response) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success)
      return void response.status(400).json({
        error: { code: 'INVALID_INPUT', message: 'Invalid registration' },
      });
    if (await repository.findUserByEmail(parsed.data.email))
      return void response.status(409).json({
        error: {
          code: 'EMAIL_IN_USE',
          message: 'Email is already registered',
        },
      });
    const user = await repository.createUser(
      parsed.data.email,
      await hashPassword(parsed.data.password),
    );
    response.setHeader(
      'Set-Cookie',
      sessionCookie(await signSession({ userId: user.id }, jwtSecret), secureCookie),
    );
    logger?.info({ userId: user.id }, 'auth registered');
    response.status(201).json({ user: { id: user.id, email: user.email }, memberships: [] });
  });

  router.post('/auth/login', authLimit, async (request, response) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success)
      return void response
        .status(400)
        .json({ error: { code: 'INVALID_INPUT', message: 'Invalid login' } });
    const user = await repository.findUserByEmail(parsed.data.email);
    if (
      !user ||
      !(await verifyPassword(parsed.data.password, user.passwordHash))
    ) {
      logger?.warn('auth login failed');
      return void response.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
        },
      });
    }
    response.setHeader(
      'Set-Cookie',
      sessionCookie(await signSession({ userId: user.id }, jwtSecret), secureCookie),
    );
    logger?.info({ userId: user.id }, 'auth logged in');
    const memberships = await repository.listMemberships(user.id);
    response.json({
      user: { id: user.id, email: user.email },
      memberships: memberships.map((membership) => ({
        workspaceId: membership.workspaceId,
        name: membership.workspace.name,
        role: membership.role,
      })),
    });
  });

  router.post('/auth/logout', authLimit, (_request, response) => {
    response.setHeader(
      'Set-Cookie',
      serialize('pip_session', '', {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookie,
        path: '/',
        maxAge: 0,
      }),
    );
    response.status(204).send();
  });

  router.get('/auth/me', requireUser(jwtSecret), async (request, response) => {
    const user = await repository.findUserById(request.userId as string);
    if (!user)
      return void response.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'User not found' },
      });
    const memberships = await repository.listMemberships(user.id);
    response.json({
      user: { id: user.id, email: user.email },
      memberships: memberships.map((membership) => ({
        workspaceId: membership.workspaceId,
        name: membership.workspace.name,
        role: membership.role,
      })),
    });
  });
}

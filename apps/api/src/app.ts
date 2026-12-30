import express, { type Express } from 'express';
import {
  createAuthRepository,
  createCustomerRepository,
  createDb,
  createIngestionRepository,
  createWorkspaceRepository,
  type Db,
  createRetrievalRepository,
} from '@pip/db';
import { createHttpMlClient, type MlClient } from '@pip/core';
import { loadConfig } from './config.js';
import { dependencyChecks } from './dependencies.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerWorkspaceRoutes } from './routes/workspaces.js';
import { registerIngestionRoutes } from './routes/ingestion.js';
import { registerSearchRoutes } from './routes/search.js';

export type ApiDependencies = { db: Db; ml?: MlClient };

export function createApp(
  environment: Record<string, string | undefined> = process.env,
  dependencies?: ApiDependencies,
): Express {
  const config = loadConfig(environment);
  const db = dependencies?.db ?? createDb(config.DATABASE_URL);
  const ml = dependencies?.ml ?? createHttpMlClient(config.ML_URL);
  const auth = createAuthRepository(db);
  const workspaces = createWorkspaceRepository(db);
  const ingestion = createIngestionRepository(db);
  const customers = createCustomerRepository(db);
  const retrieval = createRetrievalRepository(db);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use((request, response, next) => {
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) &&
      !request.path.startsWith('/health') &&
      !request.path.startsWith('/ready') &&
      request.header('X-Requested-With') !== 'web'
    ) {
      response.status(403).json({
        error: {
          code: 'CSRF_REQUIRED',
          message: 'X-Requested-With: web is required',
        },
      });
      return;
    }
    next();
  });
  app.get('/health', (_request, response) => response.json({ status: 'ok' }));
  app.get('/ready', async (_request, response) => {
    const checks = await dependencyChecks(config);
    const ready = Object.values(checks).every((check) => check.status === 'up');
    response
      .status(ready ? 200 : 503)
      .json({ status: ready ? 'ready' : 'not_ready', checks });
  });
  const router = express.Router();
  registerAuthRoutes(router, auth, config.JWT_SECRET);
  registerWorkspaceRoutes(router, config.JWT_SECRET, auth, workspaces);
  registerIngestionRoutes(
    router,
    config.JWT_SECRET,
    auth.findMembership,
    ingestion,
    customers,
    config.UPLOAD_DIR,
  );
  registerSearchRoutes(router, config.JWT_SECRET, auth.findMembership, retrieval, ml);
  app.use('/api/v1', router);
  return app;
}

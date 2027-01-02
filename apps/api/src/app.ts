import express, { type Express } from 'express';
import {
  createAuthRepository,
  createCustomerRepository,
  createDb,
  createIngestionRepository,
  createWorkspaceRepository,
  type Db,
  createRetrievalRepository,
  createQueryRunRepository,
  createAnalyticsRepository,
  createPhase9Repository,
  createDecisionRepository,
} from '@pip/db';
import { createConfiguredLlmClient, createHttpMlClient, createOllamaEmbeddingMlClient, type LlmClient, type MlClient } from '@pip/core';
import { createLogger, type Logger } from '@pip/shared';
import { loadConfig } from './config.js';
import { dependencyChecks } from './dependencies.js';
import { requestLogger } from './middleware/request-logger.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerWorkspaceRoutes } from './routes/workspaces.js';
import { registerIngestionRoutes } from './routes/ingestion.js';
import { registerSearchRoutes } from './routes/search.js';
import { registerPhase9Routes } from './routes/phase9.js';
import { registerDecisionRoutes } from './routes/decisions.js';
import { registerEmbeddingRoutes } from './routes/embeddings.js';

export type ApiDependencies = { db?: Db; ml?: MlClient; llm?: LlmClient; logger?: Logger };

export function createApp(
  environment: Record<string, string | undefined> = process.env,
  dependencies?: ApiDependencies,
): Express {
  const config = loadConfig(environment);
  const logger = dependencies?.logger ?? createLogger(environment);
  const db = dependencies?.db ?? createDb(config.DATABASE_URL);
  const ml = dependencies?.ml ?? (config.EMBEDDING_PROVIDER === 'ollama' ? createOllamaEmbeddingMlClient(config.ML_URL, config.EMBEDDING_BASE_URL, config.EMBEDDING_MODEL) : createHttpMlClient(config.ML_URL));
  const llm = dependencies?.llm ?? createConfiguredLlmClient(environment);
  const auth = createAuthRepository(db);
  const workspaces = createWorkspaceRepository(db);
  const ingestion = createIngestionRepository(db, ml);
  const customers = createCustomerRepository(db);
  const retrieval = createRetrievalRepository(db);
  const queryRuns = createQueryRunRepository(db);
  const analytics = createAnalyticsRepository(db);
  const phase9 = createPhase9Repository(db);
  const decisions = createDecisionRepository(db);
  const app = express();
  if (config.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(requestLogger(logger));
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
  app.use((_request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'");
    next();
  });
  registerAuthRoutes(router, auth, config.JWT_SECRET, config.NODE_ENV === 'production', logger);
  registerWorkspaceRoutes(router, config.JWT_SECRET, auth, workspaces);
  registerIngestionRoutes(
    router,
    config.JWT_SECRET,
    auth.findMembership,
    ingestion,
    customers,
    config.UPLOAD_DIR,
  );
  registerSearchRoutes(router, config.JWT_SECRET, auth.findMembership, retrieval, ml, llm, queryRuns, analytics, decisions);
  registerPhase9Routes(router, config.JWT_SECRET, auth.findMembership, phase9);
  registerDecisionRoutes(router, config.JWT_SECRET, auth.findMembership, decisions);
  registerEmbeddingRoutes(router, config.JWT_SECRET, auth.findMembership, ml, logger);
  app.use('/api/v1', router);
  app.use((error: unknown, request: express.Request, response: express.Response, next: express.NextFunction) => {
    if (response.headersSent) return next(error);
    const status =
      typeof error === 'object' && error !== null && 'status' in error &&
      typeof error.status === 'number' && error.status >= 400 && error.status < 500
        ? error.status
        : 500;
    if (status >= 500) {
      logger.error(
        {
          err: error,
          requestId: response.getHeader('X-Request-Id'),
          method: request.method,
          path: request.originalUrl.split('?')[0],
        },
        'request failed',
      );
    }
    response.status(status).json({
      error: {
        code: status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST',
        message: status >= 500 ? 'Internal server error' : 'Invalid request',
      },
    });
  });
  return app;
}

import { createLogger, loadEnvironment } from '@pip/shared';
import { createApp } from './app.js';

loadEnvironment();
const logger = createLogger(process.env, 'api');
const app = createApp(process.env, { logger });
const port = Number(process.env.API_PORT ?? 3000);
app.listen(port, () => logger.info({ port }, 'api listening'));

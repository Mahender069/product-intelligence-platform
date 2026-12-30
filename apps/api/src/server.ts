import { pino } from 'pino';
import { createApp } from './app.js';

const logger = pino();
const app = createApp();
const port = Number(process.env.API_PORT ?? 3000);
app.listen(port, () => logger.info({ port }, 'api listening'));

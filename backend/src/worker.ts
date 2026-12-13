import { readEnvironment } from './config/env.ts';
import { createLogger } from './shared/logger.ts';

const env = readEnvironment(process.env);
const log = createLogger(env.LOG_LEVEL);

log('info', 'worker.placeholder');

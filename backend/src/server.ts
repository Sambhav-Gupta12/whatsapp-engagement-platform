import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { createSupabaseStaffAuthenticator } from './auth/supabase.ts';
import { readEnvironment } from './config/env.ts';
import { createLogger } from './shared/logger.ts';

const env = readEnvironment(process.env);
const log = createLogger(env.LOG_LEVEL);
const authenticateStaff =
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY
    ? createSupabaseStaffAuthenticator({
        url: env.SUPABASE_URL,
        publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
      })
    : undefined;
const server = createServer(
  createApp({ corsOrigins: env.CORS_ORIGINS, log, authenticateStaff }),
);

server.on('error', (error: NodeJS.ErrnoException) => {
  log('error', 'server.error', { code: error.code ?? 'UNKNOWN' });
  process.exitCode = 1;
});

server.listen(env.PORT, env.HOST, () => {
  log('info', 'server.listening', { host: env.HOST, port: env.PORT });
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    log('info', 'server.stopping', { signal });
    server.close();
  });
}

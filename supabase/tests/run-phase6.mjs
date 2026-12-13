import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key,email text);
  create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
for (const name of [
  '20261213000100_database_foundation.sql',
  '20261213000200_customer_management.sql',
  '20261213000300_whatsapp_webhooks.sql',
  '20261213000400_campaign_scheduling.sql',
  '20261213000500_conversations_crm.sql',
  '20261213000600_ai_knowledge.sql',
]) {
  await db.exec(await readFile(`supabase/migrations/${name}`, 'utf8'));
  process.stdout.write(`Applied ${name}\n`);
}
try {
  await db.exec(await readFile('supabase/tests/phase6.sql', 'utf8'));
  process.stdout.write('Phase 6 SQL assertions passed\n');
} catch (error) {
  process.stderr.write(`${error.message}\n${error.where ?? ''}\n`);
  process.exitCode = 1;
}
await db.close();

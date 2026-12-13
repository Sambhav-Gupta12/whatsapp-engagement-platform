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
]) {
  await db.exec(await readFile(`supabase/migrations/${name}`, 'utf8'));
  process.stdout.write(`Applied ${name}\n`);
}
await db.exec(await readFile('supabase/tests/phase4.sql', 'utf8'));
process.stdout.write('Phase 4 SQL assertions passed\n');
await db.close();

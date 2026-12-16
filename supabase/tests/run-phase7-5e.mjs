import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

const db = new PGlite();
let failed = false;
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
  for (const phase of [1, 2, 3, 4, 5, 6, 7]) {
    const file = `20261213000${phase}00_${[
      'database_foundation', 'customer_management', 'whatsapp_webhooks',
      'campaign_scheduling', 'conversations_crm', 'ai_knowledge',
      'intelligent_engagement',
    ][phase - 1]}.sql`;
    await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
  }
  for (const file of [
    '20261216000100_durable_communication_restrictions.sql',
    '20261216000200_automatic_inbound_engagement.sql',
    '20261216000300_unified_communication_policy.sql',
    '20261216000400_customer_memory_resolution.sql',
    '20261216000500_message_snapshots_attribution.sql',
  ]) {
    await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
    process.stdout.write(`Applied ${file}\n`);
  }
  await db.exec(await readFile('supabase/tests/phase7-5e.sql', 'utf8'));
  process.stdout.write('Phase 7.5E SQL assertions passed\n');
} catch (error) {
  process.stderr.write(`${error.message}\n${error.where ?? ''}\n`);
  failed = true;
} finally {
  await db.close();
}
if (failed) process.exitCode = 1;


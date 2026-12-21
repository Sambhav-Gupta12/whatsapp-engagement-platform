import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

const db = new PGlite();
let failed = false;
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
  const names = ['database_foundation','customer_management','whatsapp_webhooks',
    'campaign_scheduling','conversations_crm','ai_knowledge','intelligent_engagement'];
  for (let phase = 1; phase <= 7; phase++) {
    await db.exec(await readFile(`supabase/migrations/20261213000${phase}00_${names[phase-1]}.sql`, 'utf8'));
  }
  for (const file of [
    '20261216000100_durable_communication_restrictions.sql',
    '20261216000200_automatic_inbound_engagement.sql',
    '20261216000300_unified_communication_policy.sql',
    '20261216000400_customer_memory_resolution.sql',
    '20261216000500_message_snapshots_attribution.sql',
    '20261216000600_dispatch_outcomes.sql',
  ]) {
    await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
    process.stdout.write(`Applied ${file}\n`);
  }
  await db.exec(await readFile('supabase/tests/phase7-5fgh-upgrade-before.sql', 'utf8'));
  const migration007 = '20261216000700_autonomous_engagement_leads.sql';
  await db.exec(await readFile(`supabase/migrations/${migration007}`, 'utf8'));
  process.stdout.write(`Applied ${migration007}\n`);
  await db.exec(await readFile('supabase/tests/phase7-5fgh-upgrade-after.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261217000100_reactive_reply_burst_policy.sql', 'utf8'));
  const assertions = (await readFile('supabase/tests/phase7-5fgh.sql', 'utf8')).replaceAll('prepare_autonomous_reply_job(uuid,uuid,boolean)', 'prepare_autonomous_reply_job(uuid,uuid,boolean,integer,integer)');
  await db.exec(assertions.replace('rollback;', ''));
  await db.exec(await readFile('supabase/tests/reactive-policy.sql', 'utf8'));
  await db.exec('rollback;');
  await db.exec(await readFile('supabase/migrations/20261222000100_customer_memory_autonomous_recall.sql', 'utf8'));
  await db.exec(await readFile('supabase/tests/customer-memory-autonomous.sql', 'utf8'));
  process.stdout.write('Reactive migration and Phase 7.5F/G/H SQL assertions passed\n');
} catch (error) {
  process.stderr.write(`${error.message}\n${error.where ?? ''}\n`);
  failed = true;
} finally {
  await db.close();
}
if (failed) process.exitCode = 1;

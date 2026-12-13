import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

const db=new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key,email text);
  create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
for (const phase of [1,2,3,4,5,6,7]) {
  const file=`20261213000${phase}00_${[
    'database_foundation','customer_management','whatsapp_webhooks',
    'campaign_scheduling','conversations_crm','ai_knowledge',
    'intelligent_engagement'][phase-1]}.sql`;
  try { await db.exec(await readFile(`supabase/migrations/${file}`,'utf8')); }
  catch(error) { process.stderr.write(`${file}: ${error.message} at ${error.position??'?'}\n`); process.exit(1); }
  process.stdout.write(`Applied ${file}\n`);
}
try {
  await db.exec(await readFile('supabase/tests/phase7.sql','utf8'));
  process.stdout.write('Phase 7 SQL assertions passed\n');
} catch(error) {
  process.stderr.write(`${error.message}\n${error.where??''}\n`);
  process.exitCode=1;
}
await db.close();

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
]) {
  if (name === '20261213000500_conversations_crm.sql') {
    await db.exec(`insert into public.customers(id,phone_e164,display_name,is_test)
      values('10000000-0000-4000-8000-000000000099','+12025550099','Existing Customer',true);
      insert into public.conversations(id,customer_id,business_phone_number_id)
      values('30000000-0000-4000-8000-000000000099',
        '10000000-0000-4000-8000-000000000099','12345');
      insert into public.messages(conversation_id,customer_id,direction,sender_type,
        message_type,status,provider_message_id,provider_occurred_at,body)
      values('30000000-0000-4000-8000-000000000099',
        '10000000-0000-4000-8000-000000000099','inbound','customer',
        'text','received','phase5-preexisting',now(),'Prior inbound');`);
  }
  await db.exec(await readFile(`supabase/migrations/${name}`, 'utf8'));
  process.stdout.write(`Applied ${name}\n`);
}
const backfill = await db.query(`select unread_count,last_message_at from public.conversations
  where id='30000000-0000-4000-8000-000000000099'`);
if (backfill.rows[0]?.unread_count !== 1 || !backfill.rows[0]?.last_message_at)
  throw new Error('Existing conversation backfill failed');
try {
  await db.exec(await readFile('supabase/tests/phase5.sql', 'utf8'));
  process.stdout.write('Phase 5 SQL assertions passed\n');
} catch (error) {
  process.stderr.write(`${error.message}\n${error.where ?? ''}\n`);
  process.exitCode = 1;
}
await db.close();

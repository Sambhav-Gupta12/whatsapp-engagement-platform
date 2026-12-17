import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
  const files = (await (await import('node:fs/promises')).readdir('supabase/migrations'))
    .filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
  await db.exec(await readFile('supabase/tests/phase10d2.sql', 'utf8'));
  process.stdout.write('Phase 10D.2 SQL assertions passed\n');
} catch (error) {
  process.stderr.write(`${error.message}\n${error.where ?? ''}\n`);
  process.exitCode = 1;
} finally { await db.close(); }

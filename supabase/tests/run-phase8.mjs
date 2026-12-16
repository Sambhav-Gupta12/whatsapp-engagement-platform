import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';

const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
  for (const file of (await readdir('supabase/migrations')).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
    process.stdout.write(`Applied ${file}\n`);
  }
  await db.exec(await readFile('supabase/tests/phase8.sql', 'utf8'));
  process.stdout.write('Phase 8 SQL assertions passed\n');
} catch (error) {
  process.stderr.write(`${error.message}\n${error.where ?? ''}\n`);
  process.exitCode = 1;
} finally { await db.close(); }

---
name: sql-nouvo
description: The UpMizik workflow for any database change (new table, column, function/RPC, trigger, policy) in Supabase. Use whenever a feature needs a schema change, or the user says "sql nouvo" / "tcheke SQL".
---

# Chanjman baz done (Supabase) pou UpMizik

Talk to the user in Haitian Creole, one small step at a time. The user runs SQL themselves; I never have the service_role key and must not ask for it.

## 1. Write the migration
- File: `supabase/migrations/<next number>_<short_name>.sql`. Look at `ls supabase/migrations | tail -3` and take the next sequential name. These names are fake sequential dates: never present them to the user as dates.
- Header comment in Kreyòl explaining what it does.
- Security rules to always follow:
  - `security definer set search_path = ''` on definer functions, fully qualified names (`public.x`, `auth.users`).
  - Admin-only functions: `where public.is_admin()` (or raise), then `revoke execute ... from public, anon; grant execute ... to authenticated;`.
  - New tables: `enable row level security` + explicit policies.
  - **New column on `public.profiles`** → also `grant select (col) on public.profiles to anon, authenticated;` (column-level grants; otherwise reads fail with 42501). Never `select("*")` on profiles in code.
  - Changing a function's return columns needs `drop function` first; same columns → `create or replace`.
  - Money/credits logic stays in DB functions, not client code.
- Run `npx tsc --noEmit` only after page code exists; SQL can't be tested locally.

## 2. Hand it to the user
Tell them, in Kreyòl:
1. Supabase → **SQL Editor** → **New query**
2. Open the file (give a clickable link), copy everything, paste, **Run**, expect "Success".
3. Then write **"tcheke SQL"**.

If the Supabase login loops to GitHub: GitHub may be asking for 2FA verification (6-digit code from the authenticator app; never ask the user to send codes to me).

## 3. "tcheke SQL" — verify
Using the publishable key from `.env.local` (load with `set -a; . ./.env.local; set +a`, never print it):
- `curl -s -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/rpc/<fn>" -H "apikey: $KEY" -H "Content-Type: application/json" -d '{...}'` and `.../rest/v1/<table>?select=...&limit=1`.
- **Anon-denied checks**: admin functions must return `42501 permission denied`; private tables must return `[]` or 401/42501 for anon.
- Things I cannot see as anon (function body, admin-only data): give the user ONE read-only verification query to run, e.g.
  `select position('<keyword>' in pg_get_functiondef('public.fn(argtypes)'::regprocedure)) > 0 as nouvo_vesyon;`
  and ask them to report true/false.

## 4. Then write the page code
Gotchas: embed profiles with explicit FK (`profiles!songs_artist_id_fkey(...)`, `!<table>_artist_id_fkey` on tables with 2 FKs to profiles); admin/owner song queries need `.is("archived_at", null)`.

Ask before committing. Use `/pibliye` for the commit + push.

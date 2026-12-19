---
name: tcheke-sit
description: Check that the live site upmizik.com is healthy (/sante diagnostics, key pages, Supabase reachability) and explain the result in Haitian Creole. Use when the user says the site is slow, broken, down, or asks "tcheke sit la".
---

# Tcheke sit la (upmizik.com)

Reply to the user in Haitian Creole (Kreyòl), short and step by step. Never print secret values (keys, tokens): only ✅/❌.

## Steps

1. **Diagnostic page.** Run (Bash, with a timeout):
   `curl -s -m 25 -w "\nHTTP %{http_code} en %{time_total}s\n" https://upmizik.com/sante`
   - JSON `ok: true` → server + Supabase env + Supabase reachability are fine.
   - `varyab` shows ❌ → a Build Variable is missing in Coolify (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be **Build Variables**), then Redeploy.
   - `live` ❌ → LiveKit keys missing in Coolify env (the user enters them, never send them to me).
   - `supabase.ok: false` → VPS can't reach Supabase, or Supabase is down (check https://status.supabase.com).

2. **Key pages.** For each of `/`, `/atis`, `/sosyal`, `/chache`, `/konekte`, `/sw.js`:
   `curl -s -o /dev/null -m 25 -w "%{http_code} %{time_total}s" https://upmizik.com<path>`
   Expect 200 (or 307/308 redirect). Flag anything 5xx or slower than ~8 s.

3. **Interpret** for the user in a small table: paj → ✅/❌ → tan.

## Common fixes to suggest
- Every page 500 (even /sw.js) → middleware crash, usually missing Supabase Build Variables in Coolify.
- Pages hang 20 s+ / timeouts → Coolify/proxy stuck. User fixes it from **their own** PowerShell: `ssh root@<VPS IP>` (they type the password themselves), then `docker restart coolify coolify-proxy`. Fallback: Hostinger hPanel → VPS → Restart. Do not run SSH yourself.
- Old version still showing after a push → check Coolify deploy logs, then Redeploy.
- Network errors on MY side (ENOTFOUND/ECONNRESET) may be the user's flaky internet: retry once before concluding the site is down.

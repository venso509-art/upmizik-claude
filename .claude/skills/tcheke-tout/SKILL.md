---
name: tcheke-tout
description: Full UpMizik quality gate before publishing or before an App Store / Play Store release - type-check, lint, translations, build, live consistency (listen counts, names, accents), security headers, and the GitHub Actions status - with one Haitian Creole report. Use when the user says "tcheke tout", "anvan m pibliye", "anvan app store", or asks whether the site is ready.
---

# Tcheke tout (UpMizik)

Reply in Haitian Creole, short. Never print secret values (keys, tokens): only ✅/❌. Run every step even if one fails, then give ONE report. Do not fix anything during the run: list the problems, then ask which to fix.

## 1. Code (local)
Run each with a long timeout (300000) and note ✅/❌:
- `npx tsc --noEmit -p .`
- `npx eslint src` (warnings are OK, errors are ❌)
- `node scripts/i18n-check.mjs` (must say `0 poko tradui`)
- `npm run build` only if the user asks for a full check or before a store release. The PC has low RAM: stop the dev server you started first (it shares `.next`).

## 2. Live consistency
`node scripts/tcheke-konsistans.mjs` (reads `.env.local`; add `SITE_URL=http://localhost:3123` to test a local server).
It checks, against the database (anon key only):
- the song page shows the same "ekout" number as `songs.listen_count`;
- the artist page total equals the sum of the artist's songs, and every "N ekout" belongs to one of the artist's songs;
- the album total equals the sum of its songs;
- song titles and artist names appear exactly as written (accents included);
- no broken accents (`Ã²`, `Â`, `�`), no unfilled `{n}`, no `undefined`/`NaN`, in Kreyòl and French.
If it fails only right after a push, Coolify may not have redeployed yet: say so.

## 3. Live health + security
- `curl -s https://upmizik.com/sante`: all ✅.
- `curl -sI https://upmizik.com/`: `content-security-policy`, `strict-transport-security`, `x-content-type-options`, `x-frame-options` present.
- `curl -s -o /dev/null -w "%{http_code}" https://upmizik.com/.env` and `/.git/config`: must be 404.
- `npm audit --omit=dev --audit-level=high` (needs network; skip with a note if offline).

## 4. GitHub Actions
GitHub CLI is not installed. Tell the user where to look: github.com/venso509-art/upmizik-claude → **Actions** → the last **Tcheke** run should be green.

## 5. Report (Kreyòl)
A short table, one line per area: Kòd, Tradiksyon, Build, Chif ak non, Aksan, Sante sit la, Sekirite, GitHub Actions. ✅ or ❌ with one plain sentence for each ❌. End with: "Èske w vle m ranje [X]?" Never commit without the user's "wi" (use `/pibliye`).

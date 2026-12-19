---
name: pibliye
description: Safely publish UpMizik changes - type-check, optionally build, summarize changes in Haitian Creole, ask permission, then commit and push to GitHub so Coolify redeploys upmizik.com. Use when the user says "pibliye", "push", "voye l sou sit la".
---

# Pibliye chanjman yo

Talk to the user in Haitian Creole. **Never commit or push without an explicit "wi" from the user in this conversation.**

## Steps

1. **What changed.** `git status --short` and `git diff --stat`. Decide which files belong to the current work. Never add unrelated untracked folders (e.g. `UpMizik-daily-quotes/`) or `.env*` files. Never `git add -A` / `git add .`: add files by name.

2. **Check the code.** `npx tsc --noEmit -p .` (timeout 300000). If it fails, fix first and tell the user.
   - Run `npm run build` only if the change touches config, routes, middleware, or many files. The machine has low RAM: stop the dev server first (it shares `.next`), run in the foreground with a long timeout.

3. **Pending SQL?** If a new file in `supabase/migrations/` is part of the change, confirm the user already ran it and it was verified ("tcheke SQL"). If not, stop: the site would break when it calls a missing function.

4. **Explain + ask.** In Kreyòl, list in plain words what will go to the site (no jargon), and ask: "Èske m ka fè commit + push la kounye a? (wi / non)". Wait for the answer.

5. **Commit + push** (after "wi"):
   - Clear English commit message describing the user-visible change, ending with the attribution line from the system reminder.
   - `git push origin main` (Git Credential Manager is already set up). If the network drops (ECONNRESET/timeout), retry up to 3 times.

6. **Tell the user** the short commit hash and next steps: Coolify should redeploy automatically (otherwise click **Redeploy**), wait a few minutes, then check the page. Suggest `/tcheke-sit` if something looks wrong.

7. Update the project memory with what was shipped.

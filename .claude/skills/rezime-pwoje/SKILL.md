---
name: rezime-pwoje
description: Give the user a short Haitian Creole status of the UpMizik project - recent work, what is still open, and suggested next steps. Use at the start of a session or when the user asks "kote nou ye", "rezime", "sa k rete".
---

# Rezime pwojè UpMizik

Answer in Haitian Creole, short, no jargon. The user prefers small steps ("pa fè twòp an yon sèl fwa").

## Gather (read-only, in parallel)
- `git log --oneline -8` and `git status --short` (mention untracked folders but don't touch them).
- The project memory (`upmizik-project.md` in the memory folder): sections "Still open", "Remaining ideas", "PENDING on user side", and any TO REVISIT notes.
- Newest files in `supabase/migrations/` (`ls supabase/migrations | tail -3`): if one isn't mentioned as applied in memory, flag it as "SQL pou w kouri".
- Optional: `curl -s -m 20 https://upmizik.com/sante` to say whether the live site is OK (only ✅/❌).

## Output format
1. **Kote nou te rive**: 2-4 bullets translating the last commits into plain Kreyòl (what users/artists/admin can now do).
2. **Sa ki rete pou fè**: numbered list, one line each.
3. **Sa ki ap tann ou** (only if any): things the user must do themselves (run SQL, set Coolify env, test on phone...).
4. End with one question: "Ki sa w vle nou fè jodi a?" — let them answer with a number.

Never show migration filenames as dates, never print secrets.

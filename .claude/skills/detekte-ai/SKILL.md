---
name: detekte-ai
description: Detect and fix things that make UpMizik look or read "AI-generated" (emoji in UI, arrows, hype copy, ALL-CAPS eyebrows, one-word accent in headlines, gradients, glows, glass, endless pulse animations, fade-up on every section, pill buttons everywhere). Use when the user says a page "sanble AI", wants the site more pro/natural, or asks to run /detekte-ai.
---

# Detekte siy AI yo (tèks + design)

Talk to the user in Haitian Creole, small steps, ask before committing (use /pibliye).

## 1. Scan
From the project root:
- `python -I .claude/skills/detekte-ai/scan.py` → score per category + 25 worst files.
- `python -I .claude/skills/detekte-ai/scan.py --file <file or folder>` → every hit in that file/folder.
- `python -I .claude/skills/detekte-ai/scan.py --cat <category>` → every hit for one category.

The scanner is a heuristic: always read the line in context before changing it. Run it again after fixing to show the score going down.

## 2. Rules for fixing (UpMizik choices, agreed with the user)
Visual direction: **minimal near-black like Spotify, citron #FFD700 is the only accent**. Fonts: Geist.

**Copy (tèks)**
- Write what the thing *is* or *does*, in plain Kreyòl. No selling, no fake warmth ("Rete branche!", "Fè mond lan tande w", "Sa pral vini").
- Buttons = verb + object, short: "Koute", "Pibliye", "Voye kado". Same name through the whole flow.
- No hint line under every menu item, no sentence under every heading explaining the obvious.
- No `→ ↓ ↑` appended to links/buttons, no `✓` list bullets, max one `!` per page (usually zero).
- Empty states: one line saying what's missing + one action. Errors: what happened + how to fix, no apology.
- Emoji: remove from titles, buttons, menus, labels. Keep emoji only in user content (comments, posts, statuses, stickers, gifts, chat) and in the trophy/medal system. Replace with `LineIcon` (src/components/LineIcon.tsx; add new paths there in the same 24px stroke style) or with nothing.
- **Never invent the brand's voice alone**: when rewriting visible copy, show the user old → new and let them choose/adjust. They are the native speaker.

**Design**
- No decorative gradients, blur-3xl glows, colored shadows, backdrop-blur glass. Surfaces: `bg-zinc-950` page, `bg-zinc-900` cards, `bg-zinc-800` hover/active.
- No one-word accent color in headlines; no ALL-CAPS tracked eyebrow labels (use sentence case `text-sm text-zinc-400` or drop it).
- Motion only when it answers a user action. Remove endless `animate-pulse/ping` (exception: a small red LIVE dot may pulse), `hover:scale` on cards, and `<Reveal>` fade-up on every section (keep at most one orchestrated moment per page).
- Buttons: one primary (`btn-primary`, citron) per section; secondary = text or outline; icon buttons round. Pill shape is fine for the primary/play buttons, not for every chip and small button.
- Don't touch: desktop/mobile player layouts (user wanted them kept — ask first), live room and status viewer (`.force-dark`), trophies/medals, verified badge.

## 3. Process per page
1. Scan the page + its components, list the main problems in Kreyòl (5–8 bullets max).
2. Ask the user 1–3 questions where taste matters (copy wording, removing a feature-ish element).
3. Fix, `npx tsc --noEmit -p .`, lint the touched files, re-scan to show the new score.
4. Let the user check on http://localhost:3000 (dev server), then /pibliye.

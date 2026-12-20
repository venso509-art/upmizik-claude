# UpMizik "Share to TikTok": plan

Status: **draft, waiting for approval**. No code is written until the owner says OK.
Work ships phase by phase on branches named `share/phase-N-...`. Every database migration is shown to the owner first, and the owner runs it in the Supabase SQL Editor. The next migration number is 038.

## 0. Where we start (today)

| Area | Today |
|---|---|
| Sharing | `src/lib/share.ts` has `shareLink()` (Web Share with text + URL, or copy to clipboard) and `recordShare()` (a counter). Nothing shares files. |
| Short links | `/h/[handle]` is a short link for artists. Songs have no short link. |
| Song page | `src/app/chante/[id]`. Its metadata sets only the title: no OG or Twitter image. |
| Songs table | Has `cover_path`, `audio_path` and `duration_seconds`. No highlight, share switch or slug. |
| Storage | The `audio` and `covers` buckets are public, so a worker can read them without keys. **There is no service_role key on the server, and that stays so** (an owner decision). |
| Plays | `PlayerProvider.tsx` calls `start_play(p_song_id, p_visitor)`, then `play_heartbeat`, then `record_stream`. Nothing records a source. |
| Server | Coolify on the Hostinger VPS (about 7.8 GB RAM). The image is `node:20-alpine`, Next standalone. ffmpeg is not installed. |
| Fonts | Geist `.woff` files are in `src/app/fonts`. Satori (`next/og`) can read `.woff`, and Geist covers Creole accents (è, ò, à). |
| Legal | `/konfidansyalite` and `/kondisyon` exist. TikTok requires both URLs. |

## 1. Choices that need the owner (open questions)

1. **Where the clips are stored.** The spec says Supabase Storage. The worker has to write files, but there is no service key.
   - **A (recommended): Supabase Storage through a dedicated "worker" account.** It is an ordinary Supabase Auth user, for example `share-worker@…`, whose ID goes in a `share_workers` table. Its email and password live only in the worker's environment variables.
     - Storage policies let that user, and only that user, write to a new public bucket, `share`.
     - Job RPCs check `is_share_worker()`.
     - It gets least privilege, with no service_role key.
   - B: a Coolify persistent volume on the VPS, served by a Next route. It is simpler, but the files sit on the VPS disk and there is no CDN.
2. **Where ffmpeg runs.**
   - **A (recommended): a separate Coolify service, `upmizik-worker`.** It is built from the same repo with `Dockerfile.worker`: Node 20 alpine plus `apk add ffmpeg`.
     - It processes one job at a time, with a 1 GB memory limit.
     - If it crashes or runs slowly, the website does not suffer.
   - B: inside the web container, as an in-process loop. There is one less service, but rendering would compete with the website for RAM and CPU.
3. **Clip lengths and defaults.**
   - Lengths are 15 s and 30 s, and **the 3 s end card is inside that length** (so 12 s + 3 s, or 27 s + 3 s).
   - The default highlight is 0:30, or 0:00 if the track is shorter than 30 s + the clip length.
   - The artist can change the highlight per track.
   - Proposed rate limit: 10 new renders per account per hour, 3 per visitor/IP per hour, and at most 30 jobs in the queue. Cached clips are always free.

## 2. Design (clip, still, OG image)

One layout module, `src/lib/shareCard/layout.ts`, is a pure function with unit tests. It works out font size, line breaks and positions. The clip, the 1080×1920 still and the 1200×630 OG image all use it, so the three look the same. All visuals are built with the **frontend-design** skill and use the UpMizik theme (navy, green, citron #FFD700).

Vertical frame, 1080×1920:
- **Background:** the cover, scaled to fill, then blurred and darkened (ffmpeg `scale,crop,boxblur`, about 55% black on top).
- **Top:** the UpMizik wordmark, about 140 px from the top.
- **Center:** the sharp cover, 760×760 px, with 48 px rounded corners and a soft shadow.
- **Under the cover:** the title, artist and an animated progress bar or waveform. ffmpeg `showwaves`, masked to a rounded bar in citron.
- **Safe zone:** no text or important pixels in the bottom 20% (y > 1536) or the right 15% (x > 918). Everything is laid out inside a box of x 80…918 and y 120…1500. A unit test checks every text box against this rule.
- **Long titles:**
  1. The title starts at 84 px and shrinks to a minimum of 56 px.
  2. If it still doesn't fit, it wraps to 2 lines.
  3. If 2 lines still don't fit, it ends with "…".
  4. The artist line gets the same treatment on 1 line.

  Text is measured with Satori's font metrics, and accents and emoji are handled.
- **Missing cover:** a branded placeholder (navy background, green and citron shapes, the UpMizik mark). It is used both blurred and sharp.
- **End card (last 3 s):** cross-fade to "Koute l sou UpMizik.com" plus the short link `upmizik.com/s/abc123`. This text also stays inside the safe zone.
- **Title text everywhere:** `<Track title> – <Artist> · UpMizik`.

How a frame is built:
- The web app renders the transparent overlay layers (wordmark, cover card, text, end card) as PNGs with `next/og` (`ImageResponse`), on routes like `/api/share/layer/[songId]?kind=main|end`.
- The worker downloads those PNGs and lets ffmpeg composite them over the blurred background and the waveform.
- So all design code stays in the Next app, and the worker needs nothing but Node and ffmpeg.

## 3. Rendering and cache

ffmpeg output: H.264 (`libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -r 30`) plus AAC 128 kbps, with `+faststart`.
- Audio comes from `atrim` at the highlight start, with a 0.5 s fade in and a 1.5 s fade out.
- If the track is shorter than the clip, the clip ends with the track: the end card still shows and the audio fades out early.

Table `share_assets`: `id`, `song_id`, `kind` (`clip15`, `clip30`, `still`), `cache_key`, `status` (`queued`, `rendering`, `ready`, `failed`), `path`, `error`, `attempts`, `requested_by`, `created_at` and `finished_at`.
- `cache_key` = sha256 of `song_id + kind + start + cover_path + title + artist name + DESIGN_VERSION`. It is unique.
- Changing the title, cover or highlight changes the key, so a new render runs on the next request. The old row is marked stale, and the worker deletes stale files after 7 days.
- `request_share_asset(p_song_id, p_kind)` is a definer function that:
  - checks that the song is public and that `share_enabled` is on;
  - returns the existing row if one is ready;
  - otherwise checks the rate limit and inserts a queued job.
- The worker:
  1. Signs in as the worker account.
  2. Calls `claim_share_job()`, which uses `for update skip locked` and sets the status to rendering.
  3. Renders the file in `/tmp`.
  4. Uploads to `share/<song_id>/<cache_key>.mp4`.
  5. Calls `finish_share_job(id, path)` or `fail_share_job(id, error)`.

  It tries a job at most 3 times. It polls every 5 s, or wakes sooner on a Realtime insert.
- The browser polls the row's status (every 2 s, for up to about 90 s) and shows "N ap prepare videyo a…".
- The still and OG images come straight from `next/og` routes, which are cached by the CDN headers. They don't need the queue.

## 4. Database (migration 038, after OK)

- `songs.share_slug` (text, unique, 7 base62 characters, filled for existing songs).
- `songs.highlight_start_seconds` (int, null = default rule).
- `songs.share_enabled` (bool, default true).
- `share_assets` (above). RLS: anyone can read `ready` rows of public songs, and only the RPCs write.
- `share_workers` (user_id) and `is_share_worker()`.
- `share_visits` (`song_id`, `source`, `day`, `count`). It is **aggregated per day**: no IP, no user ID and no user agent are stored.
- `song_plays.source` (text, null). `start_play` gets an optional `p_source` with a default of null. Adding a parameter means a drop and re-create of the function, so the migration does that and re-applies the grants.
- `record_share_visit(p_slug, p_source)` and `artist_share_sources(p_days)`. The second returns visits, plays and valid streams per source, **for the caller's own songs only**.
- Sources are an allowlist: `tiktok`, `instagram`, `whatsapp`, `facebook`, `other`. Any other value becomes `other`.
- Storage bucket `share` (public read; writes only by the worker).
- There is a SQL test file, `supabase/tests/share_tiktok.sql`, as with the earlier phases.

## 5. Short links, attribution and dashboard

- `/s/[slug]?src=tiktok` is a server route. It:
  - counts the visit, skipping known bots by user agent;
  - stores the source in a cookie, `um_src`, holding the song ID and source for 7 days;
  - redirects with a 302 to `/chante/[id]`.
- When `PlayerProvider` starts a song that matches the cookie, it sends `p_source` to `start_play`. Valid streams are attributed through `song_plays.source`.
- The song page gets full OpenGraph and Twitter metadata with the 1200×630 image (`summary_large_image`). Crawlers follow the `/s/` redirect, so links shared on TikTok, Facebook and WhatsApp show the card.
- On the dashboard's `estatistik` page there is a new section, "Kote moun k ap koute w yo soti" ("Where your listeners come from"). It shows a table and bars per source over 7, 30 and 90 days: visits, plays and valid streams.

## 6. The "Pataje" sheet (song page and player)

1. The user picks 15 s or 30 s, sees a preview of the still, and gets the caption in an editable box:
   `🎵 <Track title> – <Artist> | Koute l kounye a sou UpMizik.com <short link> #UpMizik #MizikAyisyen`
2. **Web Share with files:** if `navigator.canShare({ files })` is true, the app shares the MP4 (and the still) plus the caption.
3. **Fallback:** buttons to download the MP4 and the still, and a "Kopye tèks la" button.
   - The browser ignores the `download` attribute for files from another domain, so downloads go through `/api/share/file/[id]` with `Content-Disposition: attachment`.
4. **"Voye l sou TikTok"** (section 7).

Artist side, on the song edit page:
- a "Pèmèt moun pataje videyo" switch;
- a highlight picker: a slider over the waveform that plays a preview from the chosen point.

## 7. TikTok Content Posting API

- **Login Kit for Web**, OAuth 2 with `state` against CSRF, on the route `/api/tiktok/callback`. The scopes are `user.info.basic,video.upload`, and nothing else.
- The flow:
  1. The user sees a consent screen on UpMizik that says what will be sent.
  2. TikTok OAuth.
  3. The callback exchanges the code on the server.
  4. The server calls `POST /v2/post/publish/inbox/video/init/` with `source=FILE_UPLOAD`.
  5. The server sends the MP4 with a PUT to the `upload_url`. A 30 s clip is under 64 MB, so it fits in one chunk.
  6. The server polls `/v2/post/publish/status/fetch/`.
- The video arrives in the user's TikTok inbox as a **draft**, and the user finishes the post inside TikTok.
  - The inbox endpoint doesn't take a caption. So our sheet copies the edited caption to the clipboard and tells the user to paste it in TikTok.
- `PULL_FROM_URL` would need a domain verified on TikTok, and our files are on the Supabase domain. That is why we use `FILE_UPLOAD`.
- **Tokens:**
  - The access token is used right away, then dropped. It is never saved to the database or to localStorage.
  - We don't keep a refresh token: each share asks for consent again, which is the simplest and safest option.
  - If we later keep a token so users don't log in every time, it would be encrypted in an httpOnly cookie for 1 hour.
- **Error handling, with a Creole message for each case:**
  - the user cancels (`error=access_denied`);
  - `state` doesn't match;
  - the token is expired or invalid;
  - `spam_risk_too_many_pending_share` / `rate_limit_exceeded`;
  - `unaudited_client_can_only_post_to_private_accounts`;
  - TikTok times out.
- **Direct Post** (`video.publish`) is behind `TIKTOK_DIRECT_POST_ENABLED=false`.
  - The code would follow TikTok's UX rules:
    - a creator info query;
    - the privacy level is chosen by the user, with no default;
    - toggles for comments, duet and stitch;
    - the music usage confirmation;
    - the editable title.
  - Until the flag is turned on and TikTok approves the scope, the route returns 404.
- **Environment variables** (Coolify only, never in git): `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REDIRECT_URI`, `TIKTOK_DIRECT_POST_ENABLED`. The worker gets `SHARE_WORKER_EMAIL` and `SHARE_WORKER_PASSWORD`.
- I never switch the TikTok app to production. I tell the owner when it is ready for review.

## 8. Security

- The worker account can only claim, finish and fail jobs and write to the `share` bucket. Everything else is denied by RLS.
- Layer routes only render public songs with sharing on. Inputs are an ID and an enum, and there is no free text in URLs.
- The callback checks `state` (httpOnly cookie, 10 min). The redirect URI is fixed, so there is no open redirect: `next` is limited to `/chante/...`.
- Rate limits are enforced in the DB function, and the queue has a hard cap.
- ffmpeg runs with fixed arguments (no shell) on files we downloaded ourselves, and has a 120 s timeout per job.
- Share visits keep no personal data.

## 9. Tests

Unit tests (`node --test`):
- layout: long titles (shrink, then 2 lines, then "…"); Creole accents, emoji, `&`, quotes, RTL characters; safe-zone checks;
- the cache key changes when the title, cover or highlight changes;
- the caption builder;
- the source allowlist;
- the default highlight for short tracks.

SQL tests: rate limit, `share_enabled` off, private song refused, an anonymous user can't claim jobs, the visit and source aggregates, and the `start_play` source.

Worker fixtures, run on the VPS in Docker (not on the owner's PC): an 8 s track (shorter than the clip), a missing cover, a 120-character title with accents. Each output is checked for 1080×1920, H.264/AAC and the right duration with `ffprobe`.

UI and API:
- Web Share present or missing (fallback);
- OAuth cancel, wrong state, expired token;
- TikTok errors, tested with a mocked `fetch`.

## 10. Phases

1. **DB:** migration 038 plus SQL tests (the owner runs them).
2. **Design:** the layout module and its tests; `next/og` routes for the still, OG and layers; song page OG metadata; `/s/[slug]`.
3. **Worker:** the `worker/` folder (`Dockerfile`, plain Node with no npm packages, plus ffmpeg), the queue, ffmpeg and upload. The owner adds the Coolify service and its environment variables.
   - The worker fetches `/api/share/card/<id>?kind=layer|end&bg=1&len=&start=`: full frames with the blurred background already drawn, so ffmpeg only animates the citron fill (bar box in the `X-Share-Bar` header) and cross-fades to the end card.
   - Coolify: new application from the same repo, Base Directory `/worker`, no domain, health check on port 8080. Env: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable), `SHARE_WORKER_EMAIL`, `SHARE_WORKER_PASSWORD`.
4. **Share sheet and artist controls:** the sheet, the 15/30 s choice, the fallback, the share switch, the highlight picker.
5. **Attribution:** the `start_play` source and the dashboard section.
6. **TikTok:** Login Kit plus inbox upload, tested in TikTok **sandbox** with the owner's own account. Direct Post code stays behind the flag, OFF.
7. **Review:** `/code-review`, a security check, a Creole summary, and the TikTok steps below.

## 11. TikTok for Developers steps (owner)

1. Go to developers.tiktok.com, log in, then **Manage apps** → **Connect an app**, and create the app "UpMizik" (type: web).
2. App details: icon, description, category Music, Terms URL `https://www.upmizik.com/kondisyon`, Privacy URL `https://www.upmizik.com/konfidansyalite`, website `https://www.upmizik.com`.
3. Add the products **Login Kit** (Web, redirect URI `https://www.upmizik.com/api/tiktok/callback`) and **Content Posting API**. Do not turn on "Direct Post" for now.
4. Scopes: `user.info.basic` and `video.upload`.
5. Use **Sandbox** and add your own TikTok account as a target user.
6. Copy the Client key and Client secret **into Coolify's environment variables only**, not into chat.
7. When phase 6 works in sandbox, I will tell you. Then you prepare a demo video of the full flow and submit the app for **review**.
   - Before an audit, TikTok limits an app: content stays private and only a few users can use it per day.

# UpMizik artist payouts: plan

Status: **draft, waiting for approval**. No code is written until the owner says OK.
Each phase ships on its own git branch (`payouts/phase-N-...`). Every database migration is shown to the owner and run by the owner in the Supabase SQL Editor.

## 0. Where we start (today)

| Area | Today |
|---|---|
| Plays | `start_play` creates a `song_plays` row and the browser calls `confirm_play` after about 5 s. `songs.play_count` counts 1 per account (or visitor) per song, forever. `songs.streams` counts 1 per browser session per song. Visitors count too, with IP limits. |
| Use of plays | Top 10, levels, trophies, stats. **No money comes from plays.** |
| Artist money | Everything is in **HTG**, stored as `numeric` in `earnings`. It comes from donations (85% artist share, split with featured artists and collaborators), song gifts, live gifts and music sales. A month's money becomes available after the month ends. |
| Withdrawals | Minimum 500 HTG, a withdrawal PIN, and the first withdrawal 3 months after approval. An admin pays MonCash/NatCash by hand and marks the withdrawal paid. |
| Admin | There is one admin role (`is_admin`, with 2FA/AAL2). `audit_log` and `closed_months` already exist. |
| Jobs | There is one optional pg_cron job (plan expiry). |
| Tests | There are none. |

## 1. Decisions taken with the owner

1. **The stream budget is a fixed pool per month.** The target rate is USD 3.20 per 1,000 valid streams. If a month's valid streams × rate goes over the monthly budget, every artist is paid pro rata. The factor is `budget / total owed`, applied at month close. During the month, artists see an **estimate** at the full rate, labelled "estimate".
2. **Only logged-in listeners with a confirmed email can create paid streams.** Visitor plays still count in stats and rankings but never earn money.
3. **There is one USD ledger for all money.** Existing HTG balances are converted once, at an HTG/USD rate the finance admin confirms, as opening entries. After that, donations, gifts, sales and streams all post to the same ledger.
4. **Only artists with an active plan (Starter or Pro) and an approved account earn from streams.** Streams made while the plan is expired are counted but never paid, not even later.
5. **Stream earnings follow the song's royalty splits**, the same as donations: featured artists and collaborators get their percentage.
6. **The withdrawal PIN and the 3-month wait before the first withdrawal are kept.** The minimum becomes USD 20.
7. **Only the owner's account is `finance_admin`.** Other admins are read-only on money.
8. **There is no MonCash Business account yet.** Payouts stay manual (the finance admin marks them paid with a reference) until the account exists. The MonCash API is then added in sandbox first.

Decisions I made (the owner can still change them):

- **Rankings, levels and trophies stay unchanged.** They keep using `play_count + streams`. Valid streams are a **new, separate** counter used only for money and the new stats.
- **"Own track" covers every credited artist.** A play never counts as a valid stream for the uploader, for any featured artist on the song, or for an admin account.
- **The day is the Haiti day** (America/Port-au-Prince) for the 5-per-day limit, daily aggregates and month boundaries.
- **Notifications** use in-app notifications and web push (both already exist). Email is added once Supabase SMTP is configured. SMS comes later because it costs money per message.
- **NatCash:** I know of no public business payout API from Natcom. NatCash payouts stay a manual step until the owner confirms otherwise with Natcom.
- **Tests:** money logic lives in the database, so tests are SQL scripts in `supabase/tests/` that run inside `begin ... rollback` (nothing is saved) and raise an error on any failure. Formatting helpers are tested with Node's built-in `node --test`, so no new npm package is needed.

## 2. Money rules (source of truth)

- Unit: **micro-dollars** (`bigint`, 1 USD = 1,000,000). There are no floats anywhere money is computed.
- Default rate: 3,200 µUSD per valid stream. The rate is versioned in `stream_rates (rate_micro, effective_from)`. A stream uses the rate in force at its `validated_at`, so a rate change is never retroactive.
- Splits: the artist's share for a song is `floor(amount × pct / 100)`. The remainder from rounding goes to the song owner, so the parts always add up to exactly the amount.
- Tips and donations: 85% to the artists (after splits) and 15% to the platform, posted when the admin verifies the donation.
- Pool factor at close: `factor = min(1, budget / owed)`. Each artist's month stream earnings are multiplied by the factor and floored. The difference is posted as a reversing `pool_adjustment` row.
- Display: `$0.0032` for a single stream (4 decimals under $1, 2 decimals from $1).
- Withdrawals need: balance ≥ USD 20, the 3-month wait passed, a correct PIN, a verified phone number, and the global "pause payouts" switch off.

## 3. Phases

### Phase 1: play and valid-stream tracking with anti-fraud
Branch `payouts/phase-1-tracking`.

- **Server-timed sessions.**
  - `start_play` returns a play id and a server `started_at`.
  - The player sends `play_heartbeat(play_id, position)` about every 10 s while audio is actually playing.
  - The server stores `last_heartbeat_at` and the accumulated `listened_ms`. Each heartbeat can add at most the real time since the previous one plus 2 s of slack, so a client cannot claim time it did not spend.
  - A play becomes a **valid-stream candidate** when `listened_ms ≥ 30,000` and there are at least 3 heartbeats.
- **Validation** happens in the database when the 30 s threshold is reached:
  - the listener is logged in with a confirmed email;
  - the listener is not a credited artist on the song and not an admin;
  - the listener has fewer than 5 valid streams on this song today;
  - the song's artist has an active plan (if not: counted with status `unpaid_plan`).
- **Anti-fraud flags** (status `under_review`, no money until an admin clears them):
  - more than 40 valid streams per listener per day across all songs;
  - more than 3 accounts streaming from the same IP hash on the same song in 1 hour;
  - more than 10 streams from one device or IP in 10 minutes;
  - heartbeats with machine-regular timing;
  - a song whose valid streams today exceed 10× its 7-day average with at least 200 streams.
- **Rate limits** inside the tracking functions: per user or IP hash per minute, with a `tracking_limits` counter table.
- **Tables:**
  - `song_plays` gets new columns: `listened_ms`, `heartbeats`, `last_heartbeat_at`.
  - `valid_streams` (id, play_id unique, song_id, artist_id, listener_id, day, rate_micro, status `valid | under_review | rejected | unpaid_plan`, flags, validated_at).
  - `stream_daily` (song_id, day, plays, valid_streams, under_review, unique_listeners, plays_30s). It is filled by an idempotent job, since upserts recompute from the raw rows.
- **Player changes** in `PlayerProvider.tsx`: send heartbeats only while audio is playing (not paused, tab audible), and stop on track change.
- **Tests:** 29 s vs 30 s, the 6th stream of the day, the artist playing their own track, a featured artist playing the track, a visitor, an unconfirmed email, a forged long heartbeat, and the IP flag rules.

### Phase 2: ledger
Branch `payouts/phase-2-ledger`.

- `ledger_entries` is append-only, double-entry. The columns are id, `entry_group`, account, `amount_micro` (signed), kind, `ref_type`/`ref_id`, `idempotency_key` (unique), `created_by` and `created_at`.
  - Accounts: `artist:<uuid>`, `collaborator:<split id>`, `platform:revenue`, `platform:stream_pool`, `platform:payouts_clearing`, `platform:opening`.
  - Kinds: `stream_earning`, `tip`, `gift`, `sale`, `pool_adjustment`, `withdrawal_hold`, `withdrawal_release`, `payout`, `adjustment`, `opening_balance`.
  - Every group sums to 0, checked by a constraint trigger.
- `UPDATE` and `DELETE` on the ledger are blocked by a trigger, including for admins. A correction is always a reversing group.
- Balances are derived from the ledger by functions; nothing stores a balance.
  - `artist_balance_usd(uuid)` returns available, on hold, earned this month and lifetime.
- **Posting:**
  - Streams post daily per (artist, song, day) from `valid_streams` with status `valid`, with idempotency key `stream:<song>:<day>:<rate>`.
  - Donations, gifts and sales post when they are verified.
- **Migration of old money:** the finance admin confirms an HTG/USD rate. One `opening_balance` group per artist then holds their current available HTG balance converted to µUSD. The old `earnings` tables stay read-only for history.
- **Tests:** a group always sums to 0, the ledger cannot be updated or deleted, rounding on 1 stream, split remainders, a duplicate posting (same idempotency key), and the opening conversion.

### Phase 3: artist dashboard
Branch `payouts/phase-3-dashboard`. This phase has high priority.

- **Per track:** plays, valid streams, unique listeners, % of plays that reached 30 s, earnings this month (estimate) and all time, and a 30-day daily chart.
- **Global:**
  - totals, and earnings this month that update live (the page re-reads every 60 s while visible);
  - available balance and a progress bar to USD 20;
  - "under review" streams shown separately;
  - monthly history: streams, earnings, pool factor, payouts with date and HTG rate;
  - a "Request withdrawal" button that is enabled at USD 20 when all rules pass.
- This replaces the money parts of `/dashboard/finans` and `/dashboard/revni`. Kreyòl and French texts are added the same way as the rest of the site.

### Phase 4: monthly close
Branch `payouts/phase-4-close`.

- On the 1st, a job creates a **draft** close for the previous month: valid streams, owed at full rate, budget, factor, per-artist amounts and tips.
- The finance admin reviews it and **confirms** it by the 5th. Confirming posts the pool adjustments and locks the month. The job is idempotent: one close per month (unique), and confirming twice does nothing.
- Under-review streams that are still not cleared at close roll into the next month's close once cleared, at their original rate.

### Phase 5: admin panel and approvals
Branch `payouts/phase-5-admin`.

- **Roles:** an `admin_roles` table with the value `finance_admin`. `is_finance_admin()` requires `is_admin()`, AAL2 and that role. Plain admins are read-only on money pages.
- **Pages:**
  - daily and monthly summary (plays, valid streams, owed vs budget with an alert, revenue, top artists);
  - flagged streams (clear or reject, in bulk);
  - the withdrawal queue: approve, or reject with a reason; on payout day the finance admin enters the HTG rate and the HTG amount is stored;
  - settings (rate, 30 s, 5/day, 85/15, USD 20 minimum, monthly budget), with every change written to `audit_log` with before and after values;
  - audit log;
  - CSV export;
  - a global "pause all payouts" switch.
- **Withdrawal states:** `pending → approved → paid | failed`, or `pending → rejected`. Rejected or failed withdrawals release the hold with a reversing ledger group.

### Phase 6: payouts (MonCash / NatCash)
Branch `payouts/phase-6-payouts`.

- **Manual mode:** this is the default now. On the 15th, approved withdrawals appear in a "to pay" list. The finance admin pays them in the MonCash or NatCash app and enters the transaction reference. That posts the `payout` group with idempotency key `payout:<withdrawal id>`.
- **MonCash API:** added when the business account exists. It uses sandbox first, with credentials only in Coolify environment variables, and idempotency keys on every call. It is never switched to live without the owner.
- **NatCash:** stays manual unless Natcom provides a business API.

## 4. Jobs

| Job | When | Idempotent because |
|---|---|---|
| Aggregate `stream_daily` and post stream earnings | Every 15 min, plus a nightly full pass | Upserts recompute from raw rows, and ledger keys are unique |
| Auto-clear or expire old flags | Nightly | Status transitions only move forward |
| Draft month close | 1st, 06:00 Haiti time | One close row per month (unique) |
| Payout list ready | 15th | Only approved, unpaid withdrawals, each keyed by id |

The jobs use pg_cron if the Supabase project has it enabled. Otherwise they use a Coolify scheduled task that calls a protected route with a secret. This is checked at phase 1.

## 5. Risks

- **Supabase plan limits.** Heartbeats add writes, about 3 per play, all updates on one row. Raw `song_plays` older than 13 months can be pruned after the aggregates exist.
- **Cash.** Even with the pool, the budget has to be money UpMizik really has. The budget is set by the finance admin each month.
- **Fraud on new accounts.** The 3-month wait, email confirmation and flags reduce it, but there is no perfect protection. Admin review of flags matters.

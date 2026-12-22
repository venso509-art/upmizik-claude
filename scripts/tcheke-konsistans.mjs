// Tcheke konsistans sit la an dirèk (chif ekout, non, aksan, tèks ki pa ranpli).
// Li konpare sa paj yo afiche ak sa baz done a genyen (kle piblik la sèlman, anon).
//
// Itilizasyon:  node scripts/tcheke-konsistans.mjs
//               SITE_URL=http://localhost:3123 node scripts/tcheke-konsistans.mjs
// Bezwen: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (li .env.local si yo pa la).
// Kòd sòti: 0 = tout bon, 1 = gen pwoblèm.
import { existsSync, readFileSync } from "node:fs";

// ---- Konfigirasyon ----
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const SITE = (process.env.SITE_URL || "https://upmizik.com").replace(/\/$/, "");
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SONGS_TO_CHECK = Number(process.env.SONGS_TO_CHECK || 6);
if (!SB_URL || !SB_KEY) {
  console.error("Manke NEXT_PUBLIC_SUPABASE_URL oswa NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  process.exit(2);
}

const problems = new Set();
const fail = (where, msg) => problems.add(`${where}: ${msg}`);
let checks = 0;

// ---- Zouti ----
async function rest(path) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { headers: { apikey: SB_KEY } });
  if (!r.ok) throw new Error(`Supabase ${r.status} pou ${path}: ${await r.text()}`);
  return r.json();
}

async function page(path, lang = "ht") {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(SITE + path, { headers: { "accept-language": lang, "user-agent": "UpMizik-konsistans" } });
      const html = await r.text();
      return { status: r.status, html };
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((res) => setTimeout(res, 2000 * attempt));
    }
  }
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

// Tèks vizib la sèlman (san script, san style, san tag)
function visibleText(html) {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ");
  return decode(body).replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ");
}

// "1 234" → 1234 ; "1,2K" → null (awondi, nou pa konpare l egzakteman)
function parseCount(s) {
  if (/K$/i.test(s.trim())) return null;
  const n = Number(s.replace(/[\s.,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

// Chif la ka monte pandan tès la (moun ap koute): nou aksepte [anvan, apre]
const inRange = (n, lo, hi) => n >= lo && n <= hi;

// ---- 1. Aksan kraze ak tèks ki pa ranpli ----
const MOJIBAKE = /Ã[\u0080-\u00bf]|Ã[²¨©]|Â[\u0080-\u00bf]|\ufffd|â€[\u0080-\u00bf™œ]/;
const PLACEHOLDER = /\{(?:n|plays|title|artist|name|count|amount|date)\}/;
function checkText(where, html) {
  const text = visibleText(html);
  const bad = text.match(MOJIBAKE);
  if (bad) fail(where, `aksan kraze: "…${text.slice(Math.max(0, bad.index - 30), bad.index + 30)}…"`);
  const ph = text.match(PLACEHOLDER);
  if (ph) fail(where, `tèks pa ranpli: "…${text.slice(Math.max(0, ph.index - 30), ph.index + 30)}…"`);
  if (/\bundefined\b|\bNaN\b|\[object Object\]/.test(text)) fail(where, "gen 'undefined' / 'NaN' / '[object Object]' sou paj la");
  checks++;
  return text;
}

async function main() {
  console.log(`Sit: ${SITE}`);

  // Chante ki pi koute yo (+ atis yo)
  const sel = "id,title,listen_count,artist_id,release_id,profiles!songs_artist_id_fkey(display_name)";
  const before = await rest(`songs?select=${sel}&archived_at=is.null&order=listen_count.desc&limit=${SONGS_TO_CHECK}`);
  if (!before.length) throw new Error("Pa jwenn okenn chante.");
  const ids = before.map((s) => s.id);

  const fetched = {};
  for (const s of before) fetched[`/chante/${s.id}`] = await page(`/chante/${s.id}`);
  const artistIds = [...new Set(before.map((s) => s.artist_id))];
  for (const a of artistIds) fetched[`/atis/${a}`] = await page(`/atis/${a}`);
  const releaseIds = [...new Set(before.map((s) => s.release_id).filter(Boolean))];
  for (const r of releaseIds) fetched[`/albom/${r}`] = await page(`/albom/${r}`);

  // Chif yo apre (pou tolerans)
  const after = await rest(`songs?select=id,listen_count&id=in.(${ids.join(",")})`);
  const afterById = Object.fromEntries(after.map((s) => [s.id, s.listen_count]));

  // ---- 2. Paj chante: chif ekout = listen_count, tit + non atis ----
  for (const s of before) {
    const where = `/chante/${s.id} (${s.title})`;
    const { status, html } = fetched[`/chante/${s.id}`];
    if (status !== 200) { fail(where, `HTTP ${status}`); continue; }
    const text = checkText(where, html);
    const m = text.match(/(\d[\d ]*) ekout(?! total)/);
    const shown = m ? parseCount(m[1]) : null;
    const hi = afterById[s.id] ?? s.listen_count;
    if (shown === null) fail(where, "pa jwenn chif ekout la");
    else if (!inRange(shown, s.listen_count, hi)) fail(where, `montre ${shown} ekout, baz done a di ${s.listen_count}`);
    if (!text.includes(s.title)) fail(where, `tit la "${s.title}" pa parèt jan li ekri a`);
    const artistName = s.profiles?.display_name;
    if (artistName && !text.includes(artistName)) fail(where, `non atis la "${artistName}" pa parèt jan li ekri a`);
    checks += 3;
  }

  // ---- 3. Paj atis: total = sòm listen_count, chak chif = yon chante ----
  for (const a of artistIds) {
    const songs = await rest(`songs?select=id,title,listen_count&artist_id=eq.${a}&archived_at=is.null`);
    const [prof] = await rest(`profiles?select=display_name&id=eq.${a}`);
    const where = `/atis/${a} (${prof?.display_name ?? "?"})`;
    const { status, html } = fetched[`/atis/${a}`];
    if (status !== 200) { fail(where, `HTTP ${status}`); continue; }
    const text = checkText(where, html);
    const total = songs.reduce((sum, s) => sum + Number(s.listen_count), 0);
    const slack = before.filter((s) => s.artist_id === a).reduce((sum, s) => sum + ((afterById[s.id] ?? s.listen_count) - s.listen_count), 0);
    const m = text.match(/(\d[\d ]*) ekout total/);
    const shown = m ? parseCount(m[1]) : null;
    if (shown === null) fail(where, "pa jwenn 'ekout total'");
    else if (!inRange(shown, total, total + slack + 5)) fail(where, `total montre ${shown}, sòm chante yo se ${total}`);
    // Chak "N ekout" dwe koresponn ak yon chante atis la (pa ak moun inik)
    const valid = new Set(songs.map((s) => Number(s.listen_count)));
    for (const mm of text.matchAll(/(?:^|[^\d])(\d[\d ]*) ekout(?! (?:total|sou))/g)) {
      const n = parseCount(mm[1]);
      if (n === null || valid.has(n)) continue;
      const close = [...valid].some((v) => n >= v && n <= v + 5);
      if (!close) fail(where, `yon chante montre ${n} ekout, men okenn chante atis la pa gen chif sa a`);
    }
    if (prof?.display_name && !text.includes(prof.display_name)) fail(where, `non atis la "${prof.display_name}" pa parèt jan li ekri a`);
    checks += 3;
  }

  // ---- 4. Paj albòm: total = sòm chante yo ----
  for (const r of releaseIds) {
    const songs = await rest(`songs?select=listen_count&release_id=eq.${r}&archived_at=is.null`);
    const where = `/albom/${r}`;
    const { status, html } = fetched[where];
    if (status !== 200) { fail(where, `HTTP ${status}`); continue; }
    const text = checkText(where, html);
    const total = songs.reduce((sum, s) => sum + Number(s.listen_count), 0);
    const m = text.match(/(\d[\d ]*) ekout/);
    const shown = m ? parseCount(m[1]) : null;
    if (shown === null) fail(where, "pa jwenn chif ekout la");
    else if (!inRange(shown, total, total + 10)) fail(where, `total montre ${shown}, sòm chante yo se ${total}`);
    checks++;
  }

  // ---- 5. Lòt paj piblik yo: aksan + tèks, an Kreyòl ak an Fransè ----
  const PUBLIC = ["/", "/chache", "/artist-contest", "/kredi", "/enskri", "/konekte", "/atis", "/kondisyon", "/konfidansyalite"];
  for (const lang of ["ht", "fr"]) {
    for (const p of PUBLIC) {
      const { status, html } = await page(p, lang);
      const where = `${p} [${lang}]`;
      if (status >= 400) { fail(where, `HTTP ${status}`); continue; }
      checkText(where, html);
    }
  }

  // ---- Rapò ----
  console.log(`${checks} tcheke fèt.`);
  if (problems.size) {
    console.log(`\n${problems.size} pwoblèm:`);
    for (const p of problems) console.log("  ✗ " + p);
    process.exitCode = 1;
  } else {
    console.log("Tout bon: chif, non ak aksan yo konsistan.");
  }
}

main().catch((e) => {
  console.error("Erè:", e.message);
  process.exitCode = 1;
});

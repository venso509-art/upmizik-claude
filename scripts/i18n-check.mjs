// Tcheke tradiksyon yo: tout t("...") nan src/ ki pa gen vèsyon franse nan src/lib/i18n/fr.ts
// Itilizasyon: node scripts/i18n-check.mjs        (lis sa ki manke)
//              node scripts/i18n-check.mjs --unused (kle nan fr.ts ke kòd la pa sèvi ankò)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = "src";
const FR_FILE = "src/lib/i18n/fr.ts";

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mjs)$/.test(f) && !p.replace(/\\/g, "/").endsWith(FR_FILE)) out.push(p);
  }
  return out;
}

// Li yon chèn JS ("..." oswa '...') kòmanse nan pozisyon i
function readString(s, i) {
  const q = s[i];
  let out = "";
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") {
      const n = s[j + 1];
      out += n === "n" ? "\n" : n;
      j++;
    } else if (c === q) return { value: out, end: j };
    else out += c;
  }
  return null;
}

// Kle diksyonè a
const frSrc = readFileSync(FR_FILE, "utf8");
const frKeys = new Set();
for (const m of frSrc.matchAll(/^\s*("(?:[^"\\]|\\.)*"|[\p{L}_$][\p{L}\p{N}_$]*)\s*:/gmu)) {
  const k = m[1];
  frKeys.add(k.startsWith('"') ? JSON.parse(k) : k);
}

// Tout t("...") nan kòd la
const used = new Map(); // tèks -> premye fichye
for (const file of walk(SRC)) {
  const s = readFileSync(file, "utf8");
  for (const m of s.matchAll(/\b(?:tk?|tr)\(\s*(["'])/g)) {
    const r = readString(s, m.index + m[0].length - 1);
    if (r && !used.has(r.value)) used.set(r.value, file);
  }
}

if (process.argv.includes("--unused")) {
  const unused = [...frKeys].filter((k) => !used.has(k));
  console.log(`${unused.length} kle pa sèvi:`);
  unused.forEach((k) => console.log("  " + JSON.stringify(k)));
} else {
  const missing = [...used].filter(([k]) => !frKeys.has(k));
  console.log(`${used.size} tèks nan t(), ${missing.length} poko tradui an fransè`);
  missing.forEach(([k, f]) => console.log(`  ${JSON.stringify(k)}  (${f})`));
  if (missing.length) process.exitCode = 1;
}

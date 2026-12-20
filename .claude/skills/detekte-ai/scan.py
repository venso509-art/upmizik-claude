"""
Detektè "siy AI" pou UpMizik.
Li chèche nan src/ tout bagay ki fè yon sit sanble AI fè l (tèks ak design).

Itilizasyon (depi rasin pwojè a):
    python -I .claude/skills/detekte-ai/scan.py            -> rezime pa kategori + pi move fichye yo
    python -I .claude/skills/detekte-ai/scan.py --file X   -> tout detay pou yon fichye (oswa yon katab)
    python -I .claude/skills/detekte-ai/scan.py --cat emoji -> tout liy pou yon kategori

Li pa chanje okenn fichye: li li sèlman.
"""
import os
import re
import sys
from collections import Counter, defaultdict

ROOT = "src"
EXT = (".tsx", ".ts", ".css")

# Fichye kote emoji/koulè yo se kontni itilizatè yo oswa done (pa UI): pa konte yo
SKIP = (
    "statuses.ts", "stickers", "gifts", "DailyQuoteStudio", "Medal", "trophies.ts", "levels.ts",
    "StatusEditor", "StatusOverlay", "fonts",
)

EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿⭐⬆↔-⇿✅❌✨]️?")

# Fraz piblisite / "chalè fo" an Kreyòl (ak kèk an fransè/anglè)
HYPE = [
    r"rete branche", r"pa rate", r"fè mond lan", r"byento", r"pral vini", r"ap prepare",
    r"premium", r"dekouvri pi bon", r"eksperyans", r"\bmagic\b", r"san limit", r"tou pre",
    r"ou merite", r"pi bon platfòm", r"nan yon sèl klik", r"kounye a menm", r"pa tann",
    r"\bboost\b ou", r"vin pi popilè", r"fè l eksploze",
]
HYPE_RE = re.compile("|".join(HYPE), re.I)

RULES = {
    # --- TÈKS ---
    "emoji": ("Emoji nan UI (tit, bouton, etikèt)", None),
    "arrow": ("Flèch → ↓ ↑ nan tèks bouton/lyen", re.compile(r"(?:[>\"'`}]\s*[^<\"'`{]*?\s(?:→|↓|↑|›)\s*[<\"'`{])|(?:[\s{](?:→|↓|↑)\s*<)")),
    "check": ("Lis ak ✓ devan chak liy", re.compile(r">\s*✓\s")),
    "bang": ("Fraz ki fini ak '!' (twòp antouzyas)", re.compile(r">[^<{}]{6,}!\s*<|\"[^\"{}]{6,}!\"")),
    "hype": ("Fraz piblisite / chalè fo", HYPE_RE),
    "dots": ("Meta ak pwen nan mitan 'A · B · C'", re.compile(r"\s·\s")),
    "caps": ("Ti tit MAJISKIL ak espas (eyebrow)", re.compile(r"uppercase[^\"`]*tracking|tracking-\[0\.\d+em\][^\"`]*uppercase")),
    "hl": ("Yon sèl mo an koulè/degrade nan yon tit", re.compile(r"<h[12][^>]*>[^<]*<span className=\"[^\"]*(?:text-citron|bg-clip-text|text-\[#)")),
    # --- DESIGN ---
    "gradient": ("Degrade dekoratif", re.compile(r"bg-gradient-to-|linear-gradient|radial-gradient")),
    "glow": ("Limyè / lonbraj ki klere (blur-3xl, shadow koulè)", re.compile(r"blur-3xl|blur-2xl|shadow-\[0_0_\d+px_rgba|shadow-(?:fuchsia|citron|violet|emerald|sky)-\d+")),
    "glass": ("Efè vè (backdrop-blur)", re.compile(r"backdrop-blur")),
    "pulse": ("Animasyon ki pa janm kanpe (pulse/ping/bounce)", re.compile(r"animate-(?:pulse|ping|bounce)")),
    "hoverscale": ("Kat/bouton ki grosi lè w pase sourit (hover:scale)", re.compile(r"(?:group-)?hover:scale-")),
    "reveal": ("Animasyon fade-up sou chak seksyon (<Reveal>)", re.compile(r"<Reveal[\s>]")),
    "pill": ("Bouton wonn nèt (rounded-full) sou bouton tèks", re.compile(r"rounded-full[^\"`]*\bpx-[3-8]\b[^\"`]*\bpy-|\bpx-[3-8]\b[^\"`]*\bpy-[^\"`]*rounded-full")),
}


def is_comment(line):
    s = line.strip()
    return s.startswith(("//", "/*", "*", "{/*"))


def scan_file(path):
    hits = defaultdict(list)
    try:
        lines = open(path, encoding="utf-8").read().splitlines()
    except Exception:
        return hits
    for n, line in enumerate(lines, 1):
        if is_comment(line):
            continue
        if EMOJI.search(line):
            hits["emoji"].append((n, line))
        for key, (_, rx) in RULES.items():
            if rx is not None and rx.search(line):
                hits[key].append((n, line))
    return hits


def walk(target):
    if os.path.isfile(target):
        yield target
        return
    for d, _, fs in os.walk(target):
        for f in fs:
            p = os.path.join(d, f)
            if f.endswith(EXT) and not any(s in p for s in SKIP):
                yield p


def main():
    args = sys.argv[1:]
    target = ROOT
    cat = None
    if "--file" in args:
        target = args[args.index("--file") + 1]
    if "--cat" in args:
        cat = args[args.index("--cat") + 1]

    total = Counter()
    per_file = {}
    for p in walk(target):
        h = scan_file(p)
        if h:
            per_file[p] = h
            for k, v in h.items():
                total[k] += len(v)

    out = sys.stdout
    if cat:
        for p, h in sorted(per_file.items()):
            for n, line in h.get(cat, []):
                out.write(f"{p}:{n}: {line.strip()[:160]}\n")
        return

    if target != ROOT:
        for p, h in sorted(per_file.items()):
            out.write(f"\n== {p}\n")
            for k in RULES:
                for n, line in h.get(k, []):
                    out.write(f"  [{k}] {n}: {line.strip()[:150]}\n")
        return

    out.write("SIY AI NAN SIT LA (kantite liy)\n")
    for k, (label, _) in RULES.items():
        out.write(f"  {k:<11} {total[k]:>5}  {label}\n")
    score = sum(total.values())
    out.write(f"\n  TOTAL {score}\n\nPI MOVE FICHYE YO:\n")
    ranked = sorted(per_file.items(), key=lambda kv: -sum(len(v) for v in kv[1].values()))
    for p, h in ranked[:25]:
        top = ", ".join(f"{k} {len(v)}" for k, v in sorted(h.items(), key=lambda kv: -len(kv[1]))[:4])
        out.write(f"  {sum(len(v) for v in h.values()):>4}  {p}  ({top})\n")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()

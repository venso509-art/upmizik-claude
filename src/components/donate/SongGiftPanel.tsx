"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { GiftType } from "@/lib/live";
import { FormMessage } from "@/components/auth/ui";
import { GiftArt, TIER_FRAME, giftPhoto } from "@/components/gifts/GiftArt";
import type { SentGift } from "@/components/gifts/GiftSentCelebration";
import { useT } from "@/components/LangProvider";
import { tk } from "@/lib/i18n/core";

type SongGift = GiftType & { tier: number };

// Nivo kado yo (migration 20270101000013_song_gift_catalog.sql)
const TIERS: { tier: number; name: string; icon: string }[] = [
  { tier: 0, name: tk("Ti kado"), icon: "🌹" },
  { tier: 1, name: tk("Ti Bourad"), icon: "🎤" },
  { tier: 2, name: tk("Bèl Jès"), icon: "🎸" },
  { tier: 3, name: tk("Gwo Lanmou"), icon: "🪘" },
  { tier: 4, name: tk("Prestij"), icon: "🎙️" },
  { tier: 5, name: tk("Lejann"), icon: "🏆" },
];

// 🎁 Voye yon kado ak kredi, sou yon chante (songId) oswa sou pwofil atis la. Sèlman pou moun ki konekte.
// Pataj la menm jan ak yon don: 85 % pou atis yo, 15 % pou UpMizik (migrations 20270101000012 ak 0014).
export function SongGiftPanel({
  songId,
  artistId,
  artistName,
  onSent,
}: {
  songId: string | null;
  artistId: string;
  artistName: string;
  onSent: (gift: SentGift) => void;
}) {
  const { t: tr } = useT();
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [gifts, setGifts] = useState<SongGift[]>([]);
  const [tier, setTier] = useState(0);
  const [balance, setBalance] = useState(0);
  const [pick, setPick] = useState<SongGift | null>(null);
  const [qty, setQty] = useState(1);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    void (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      setLoggedIn(!!user);
      if (user) {
        const [g, w] = await Promise.all([
          supabase.from("live_gift_types").select("id, name, emoji, credits, sort, tier").eq("active", true).in("scope", ["all", "song"]).order("sort").returns<SongGift[]>(),
          supabase.from("credit_wallets").select("balance").eq("user_id", user.id).maybeSingle(),
        ]);
        setGifts(g.data ?? []);
        setBalance(w.data?.balance ?? 0);
      }
      setLoading(false);
    })();
  }, []);

  const cost = pick ? pick.credits * qty : 0;
  const enough = cost > 0 && cost <= balance;

  async function send() {
    if (!pick) return;
    setBusy(true);
    setError(undefined);
    const common = { p_gift: pick.id, p_quantity: qty, p_message: message.trim() || null };
    const supabase = createClient();
    const { data, error: err } = songId
      ? await supabase.rpc("send_song_gift", { p_song: songId, ...common })
      : await supabase.rpc("send_artist_gift", { p_artist: artistId, ...common });
    setBusy(false);
    if (err) return setError(err.message.includes("ase kredi") ? "Ou pa gen ase kredi 🪙. Achte kredi sou paj Kredi a." : err.message);
    if (typeof data === "number") setBalance(data);
    onSent({ id: pick.id, emoji: pick.emoji, name: pick.name, tier: pick.tier, quantity: qty });
  }

  if (loading) return <p className="py-10 text-center text-sm text-zinc-500">{tr("Chajman…")}</p>;

  // Pa konekte: opsyon kado a pa disponib (don MonCash / NatCash la toujou la)
  if (!loggedIn) {
    return (
      <div className="space-y-4 py-4 text-center">
        <p className="text-5xl">🎁</p>
        <p className="font-semibold text-white">{tr("Kado yo se pou koutè ki enskri")}</p>
        <p className="text-sm text-zinc-400">
          {tr("Kreye yon kont koutè gratis, achte kredi, epi voye kado bay {name} pandan w ap koute mizik li.", { name: artistName })}
        </p>
        <div className="flex justify-center gap-3">
          <Link href="/konekte" className="rounded-xl btn-primary px-5 py-2.5 font-semibold">
            {tr("Konekte")}
          </Link>
          <Link href="/enskri" className="rounded-xl border border-zinc-700 px-5 py-2.5 font-semibold text-zinc-200 hover:border-zinc-500">
            {tr("Kreye yon kont")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl bg-zinc-950 px-4 py-3">
        <span className="text-sm text-zinc-400">{tr("Kredi ou")}</span>
        <span className="flex items-center gap-3">
          <span className="text-lg font-extrabold tabular-nums text-white">🪙 {balance.toLocaleString("fr-HT")}</span>
          <Link href="/kredi" className="rounded-full bg-sky-500/15 px-3 py-1 text-xs font-bold text-sky-300 hover:bg-sky-500/25">
            {tr("+ Achte")}
          </Link>
        </span>
      </div>

      {/* Nivo yo: Ti kado → Lejann */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TIERS.filter((t) => gifts.some((g) => g.tier === t.tier)).map((t) => (
          <button
            key={t.tier}
            type="button"
            onClick={() => setTier(t.tier)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              tier === t.tier ? "bg-fuchsia-500 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            }`}
          >
            {t.tier > 0 ? tr("Nivo {n} · ", { n: t.tier }) : ""}
            {tr(t.name)}
          </button>
        ))}
      </div>

      <div className={`grid gap-2 ${tier === 0 ? "grid-cols-4 sm:grid-cols-5" : "grid-cols-2"}`}>
        {gifts.filter((g) => g.tier === tier).map((g) => {
          const f = TIER_FRAME[g.tier] ?? TIER_FRAME[0];
          const selected = pick?.id === g.id;
          const photo = giftPhoto(g.id);
          // Kado prestij yo: kat ak vrè foto
          if (photo)
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setPick(g)}
                className={`group relative overflow-hidden rounded-2xl text-left ring-1 transition active:scale-95 ${f.card} ${
                  selected ? "!ring-2 !ring-citron-400" : g.credits > balance ? "opacity-45" : "hover:-translate-y-0.5"
                }`}
              >
                <span className="relative block aspect-square overflow-hidden bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.src} alt={g.name} loading="lazy" draggable={false} className={`h-full w-full transition duration-500 group-hover:scale-105 ${photo.contain ? "object-contain p-3 pb-7" : "object-cover"}`} />
                  <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" aria-hidden />
                  <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold text-sky-300 backdrop-blur">
                    🪙 {g.credits.toLocaleString("fr-HT")}
                  </span>
                  {selected && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-citron-400 text-xs font-black text-zinc-950">✓</span>}
                </span>
                <span className={`block truncate px-2.5 py-2 text-sm font-bold ${f.label}`}>{g.name}</span>
              </button>
            );
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setPick(g)}
              className={`group relative flex flex-col items-center overflow-hidden rounded-2xl ring-1 transition active:scale-95 ${tier === 0 ? "px-1 py-2" : "px-2 pb-3 pt-4"} ${f.card} ${
                selected ? "!ring-2 !ring-citron-400" : g.credits > balance ? "opacity-45" : "hover:-translate-y-0.5"
              }`}
            >
              {/* Limyè dèyè imaj la */}
              {f.glow && <span className={`pointer-events-none absolute left-1/2 top-3 h-16 w-16 -translate-x-1/2 rounded-full blur-2xl ${f.glow}`} aria-hidden />}
              <GiftArt id={g.id} emoji={g.emoji} className={`relative transition group-hover:scale-110 ${tier === 0 ? "h-10 w-10" : "h-20 w-20"}`} />
              <span className={`relative mt-1 w-full truncate text-center ${tier === 0 ? "text-[11px] text-zinc-300" : `text-sm font-bold ${f.label}`}`}>{g.name}</span>
              <span className={`relative ${tier === 0 ? "text-[10px]" : "mt-0.5 rounded-full bg-black/40 px-2 py-0.5 text-xs"} font-bold text-sky-300`}>
                🪙 {g.credits.toLocaleString("fr-HT")}
              </span>
            </button>
          );
        })}
      </div>
      {tier > 0 && (
        <p className="text-center text-[10px] text-zinc-600">
          Foto: Wikimedia Commons ·{" "}
          <Link href="/kredi-imaj" className="underline hover:text-zinc-400">
            {tr("kredi")}
          </Link>
        </p>
      )}

      {pick && (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-zinc-400">{tr("Kantite")}</span>
            <span className="flex items-center gap-2">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-8 w-8 rounded-full bg-zinc-800 text-white hover:bg-zinc-700" aria-label={tr("Mwens")}>
                −
              </button>
              <span className="w-8 text-center font-bold tabular-nums text-white">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(99, q + 1))} className="h-8 w-8 rounded-full bg-zinc-800 text-white hover:bg-zinc-700" aria-label={tr("Plis")}>
                +
              </button>
            </span>
          </div>
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={300}
            placeholder={`Yon ti mo pou ${artistName} (opsyonèl)`}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-fuchsia-500"
          />
        </>
      )}

      <FormMessage error={error} />

      {pick && !enough ? (
        <Link href="/kredi" className="block w-full rounded-xl btn-primary px-4 py-3 text-center font-semibold">
          {tr("Ou bezwen {n} kredi anplis: achte kredi", { n: (cost - balance).toLocaleString("fr-HT") })}
        </Link>
      ) : (
        <button
          type="button"
          disabled={!pick || busy}
          onClick={send}
          className="w-full rounded-xl btn-primary px-4 py-3 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? tr("Ap voye…") : pick ? tr("Voye {name} x{qty} · {cost} kredi", { name: pick.name, qty, cost: cost.toLocaleString("fr-HT") }) : tr("Chwazi yon kado")}
        </button>
      )}
    </div>
  );
}

"use client";

import { useEffect } from "react";
import { GiftArt, TIER_FRAME, giftPhoto } from "@/components/gifts/GiftArt";
import { playSongGiftSound } from "@/lib/liveFx";

export type SentGift = { id: string; emoji: string; name: string; tier: number; quantity: number };

const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 41) % 100,
  delay: (i % 6) * 0.22,
  color: ["#facc15", "#f43f5e", "#22c55e", "#38bdf8", "#e879f9"][i % 5],
  size: 5 + (i % 3) * 3,
}));

// Kado ki fèk voye sou yon chante oswa yon pwofil: kado a parèt (animasyon oswa foto), konfeti, epi son li
export function GiftSentCelebration({ gift }: { gift: SentGift }) {
  useEffect(() => {
    playSongGiftSound(gift.id, gift.tier);
  }, [gift.id, gift.tier]);

  const photo = gift.tier > 0 ? giftPhoto(gift.id) : undefined;
  const frame = TIER_FRAME[gift.tier] ?? TIER_FRAME[0];

  return (
    <div className="relative mx-auto h-48 w-full overflow-hidden" aria-hidden>
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className="absolute top-0 rounded-sm opacity-0 motion-safe:animate-confetti-fall"
          style={{ left: `${c.left}%`, width: c.size, height: c.size * 1.6, background: c.color, animationDelay: `${0.2 + c.delay}s` }}
        />
      ))}
      <div className="absolute inset-0 flex items-center justify-center motion-safe:animate-premium-gift">
        {photo ? (
          <span className={`relative block h-40 w-40 overflow-hidden rounded-3xl bg-white ring-4 ${frame.card}`}>
            {frame.glow && <span className={`absolute -inset-6 -z-10 rounded-full blur-2xl ${frame.glow}`} />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.src} alt="" draggable={false} className={`h-full w-full ${photo.contain ? "object-contain p-3" : "object-cover"}`} />
          </span>
        ) : (
          <GiftArt id={gift.id} emoji={gift.emoji} animated className="h-40 w-40" />
        )}
        {gift.quantity > 1 && <span className="absolute bottom-3 right-[22%] text-3xl font-black italic text-citron-300 drop-shadow">x{gift.quantity}</span>}
      </div>
    </div>
  );
}

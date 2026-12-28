"use client";

import { useState } from "react";
import { displayTitle } from "@/lib/displayTitle";

type Props = {
  coverUrl?: string | null;
  artistAvatarUrl?: string | null;
  title: string;
  alt?: string;
  className?: string;
};

// First letters of the first two words: "On Lòt Mwen" → "OL".
function initials(title: string) {
  const words = displayTitle(title).split(" ").filter((w) => /\p{L}|\p{N}/u.test(w));
  return words.slice(0, 2).map((w) => [...w.replace(/[^\p{L}\p{N}]/gu, "")][0] ?? "").join("").toUpperCase() || "U";
}

// A song or album cover that never shows an empty grey square:
// the cover, else the artist's photo, else an UpMizik-styled card with the title's initials.
// A broken image moves on to the next option.
export function CoverImage({ coverUrl, artistAvatarUrl, title, alt = "", className = "" }: Props) {
  const sources = [coverUrl, artistAvatarUrl].filter((s): s is string => !!s);
  const [broken, setBroken] = useState<string[]>([]);
  const src = sources.find((s) => !broken.includes(s));

  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={src}
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setBroken((b) => [...b, src])}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <span
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={`flex h-full w-full items-center justify-center bg-zinc-900 ring-1 ring-inset ring-white/5 [container-type:size] ${className}`}
    >
      <span className="font-bold leading-none tracking-tight text-citron-400 text-[clamp(0.75rem,38cqmin,4rem)]">
        {initials(title)}
      </span>
    </span>
  );
}

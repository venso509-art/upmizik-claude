import Link from "next/link";
import { RANGES, type Range } from "@/lib/stats";
import { getT } from "@/lib/i18n/server";

// Bouton 7 / 30 / 90 jou (paramèt ?jou= nan adrès la)
export async function RangeFilter({ basePath, current }: { basePath: string; current: Range }) {
  const t = await getT();
  return (
    <div className="inline-flex rounded-full bg-zinc-800 p-1">
      {RANGES.map((r) => (
        <Link
          key={r}
          href={`${basePath}?jou=${r}`}
          className={`rounded-full px-4 py-1.5 text-sm transition ${current === r ? "bg-citron-400 font-semibold text-zinc-950" : "text-zinc-300 hover:text-white"}`}
        >
          {t("{n} jou", { n: r })}
        </Link>
      ))}
    </div>
  );
}

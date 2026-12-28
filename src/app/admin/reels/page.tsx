import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { reelUrls } from "@/lib/bunny";
import { deleteReel, setReelHidden } from "./actions";

export const metadata: Metadata = { title: "Admin: Reels siyale | UpMizik" };
export const dynamic = "force-dynamic";

type Row = {
  reel_id: string;
  title: string;
  artist_id: string;
  artist_name: string;
  bunny_video_id: string;
  cover_path: string | null;
  hidden_at: string | null;
  reports: number;
  last_report: string;
  reasons: string[] | null;
};

export default async function AdminReelsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");
  if (!(await isAdmin(supabase, user.id))) redirect("/");

  const { data, error } = await supabase.rpc("admin_reported_reels");
  const rows = (data ?? []) as Row[];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <AdminTabs />
      <h1 className="text-3xl font-extrabold tracking-tight text-white">Reels siyale</h1>
      <p className="mt-2 text-sm text-zinc-400">Reels moun siyale yo, dènye a anlè. Kache yon reel retire l nan fil la pou tout moun.</p>

      {error && <p className="mt-6 text-sm text-red-400">Nou pa rive chaje lis la: {error.message}</p>}
      {!error && rows.length === 0 && <p className="mt-8 text-zinc-400">Pa gen okenn reel siyale.</p>}

      <ul className="mt-6 space-y-3">
        {rows.map((r) => {
          const urls = reelUrls(r.bunny_video_id);
          // What fans see: the artist's chosen cover, else Bunny's frame
          const poster = r.cover_path ? supabase.storage.from("covers").getPublicUrl(r.cover_path).data.publicUrl : urls?.poster;
          return (
            <li key={r.reel_id} className="flex gap-4 rounded-xl bg-zinc-900 p-4">
              <a href={urls?.hls ?? "#"} target="_blank" rel="noreferrer" className="block h-28 w-16 shrink-0 overflow-hidden rounded-md bg-zinc-800">
                {poster && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={poster} alt="" className="h-full w-full object-cover" />
                )}
              </a>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white">{r.title}</p>
                <p className="text-sm text-zinc-400">
                  <Link href={`/atis/${r.artist_id}`} className="hover:underline">{r.artist_name}</Link>
                  {" "}· {r.reports} siyalman · {new Date(r.last_report).toLocaleString("fr-HT", { dateStyle: "medium", timeStyle: "short" })}
                </p>
                {r.reasons && r.reasons.length > 0 && <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{r.reasons.join(" / ")}</p>}
                <div className="mt-3 flex gap-2">
                  <Link href={`/reels?r=${r.reel_id}`} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-white hover:border-white">
                    Gade
                  </Link>
                  <form action={setReelHidden}>
                    <input type="hidden" name="reel" value={r.reel_id} />
                    <input type="hidden" name="hidden" value={r.hidden_at ? "0" : "1"} />
                    <button type="submit" className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${r.hidden_at ? "bg-zinc-800 text-white hover:bg-zinc-700" : "bg-red-600 text-white hover:bg-red-500"}`}>
                      {r.hidden_at ? "Montre l ankò" : "Kache l"}
                    </button>
                  </form>
                  <form action={deleteReel}>
                    <input type="hidden" name="reel" value={r.reel_id} />
                    <button type="submit" className="rounded-lg border border-red-600/60 px-3 py-1.5 text-sm font-semibold text-red-400 hover:bg-red-600/10">
                      Efase l nèt
                    </button>
                  </form>
                </div>
                {r.hidden_at && <p className="mt-2 text-xs text-zinc-500">Kache depi {new Date(r.hidden_at).toLocaleString("fr-HT", { dateStyle: "medium", timeStyle: "short" })}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
